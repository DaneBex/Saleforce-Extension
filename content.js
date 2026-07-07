// content.js — runs on Salesforce pages, reads pending ticket data,
// and pre-fills the Subject and Description fields.
// It does NOT submit the form. The user must click Save themselves.

const FILL_TIMEOUT_MS = 15000; // Give up trying to fill after 15 seconds

// ── Field finders ───────────────────────────────────────────────────────────
// Salesforce Lightning uses dynamic IDs, so we find fields by label text
// or by common name/placeholder attributes.

function findInputByLabel(labelText) {
  // Strategy 1: <label> whose visible text matches, linked via `for` attribute
  const labels = document.querySelectorAll("label");
  for (const label of labels) {
    if (label.textContent.trim().toLowerCase() === labelText.toLowerCase()) {
      const forId = label.getAttribute("for");
      if (forId) {
        const el = document.getElementById(forId);
        if (el) return el;
      }
      // Strategy 2: input/textarea directly inside the label's parent container
      const parent = label.closest(".slds-form-element, .forcePageBlockItem, [data-field-label]");
      if (parent) {
        const el = parent.querySelector("input, textarea");
        if (el) return el;
      }
    }
  }

  // Strategy 3: aria-label attribute
  const byAria = document.querySelector(`[aria-label="${labelText}"], [aria-label="${labelText} *"]`);
  if (byAria) return byAria;

  // Strategy 4: placeholder text
  const byPlaceholder = document.querySelector(`[placeholder="${labelText}"]`);
  if (byPlaceholder) return byPlaceholder;

  // Strategy 5: name attribute (Salesforce sometimes uses lowercase names)
  const byName = document.querySelector(`[name="${labelText.toLowerCase()}"], [name="${labelText}"]`);
  if (byName) return byName;

  return null;
}

// Find a <select> element by its associated label text
function findSelectByLabel(labelText) {
  const labels = document.querySelectorAll("label");
  for (const label of labels) {
    if (label.textContent.trim().toLowerCase() === labelText.toLowerCase()) {
      const forId = label.getAttribute("for");
      if (forId) {
        const el = document.getElementById(forId);
        if (el && el.tagName === "SELECT") return el;
      }
      const parent = label.closest(".slds-form-element, .forcePageBlockItem, [data-field-label]");
      if (parent) {
        const el = parent.querySelector("select");
        if (el) return el;
      }
    }
  }

  // Aria/name fallbacks for selects
  const byAria = document.querySelector(`select[aria-label="${labelText}"], select[aria-label="${labelText} *"]`);
  if (byAria) return byAria;

  return null;
}

// Fill a single text/textarea field and dispatch the events Salesforce needs
function fillField(el, value) {
  if (!el) return false;

  // React / LWC intercepts native value assignment, so use the descriptor trick
  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    el.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype,
    "value"
  )?.set;

  if (nativeInputValueSetter) {
    nativeInputValueSetter.call(el, value);
  } else {
    el.value = value;
  }

  // Fire the events Salesforce's LWC/Aura components listen to
  el.dispatchEvent(new Event("input",  { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  el.dispatchEvent(new Event("blur",   { bubbles: true }));
  return true;
}

// Fill a <select> dropdown by matching option text (case-insensitive, partial)
function fillSelectDropdown(labelVariants, optionText) {
  for (const label of labelVariants) {
    const el = findSelectByLabel(label);
    if (!el) continue;

    const lowerTarget = optionText.toLowerCase();
    for (const option of el.options) {
      if (option.text.toLowerCase().includes(lowerTarget) || lowerTarget.includes(option.text.toLowerCase())) {
        el.value = option.value;
        el.dispatchEvent(new Event("change", { bubbles: true }));
        el.dispatchEvent(new Event("blur",   { bubbles: true }));
        return true;
      }
    }
    console.warn(`[SF Ticket Helper] Select found for "${label}" but no option matched "${optionText}"`);
    return false;
  }
  return false;
}

// Fill a Salesforce lookup field (e.g. Contact Name) by typing and clicking the first match
function fillLookupField(labelVariants, searchText) {
  let searchInput = null;

  // Find the lookup container by label, then get the text input inside it
  for (const labelText of labelVariants) {
    const labels = document.querySelectorAll("label");
    for (const label of labels) {
      if (label.textContent.trim().toLowerCase() === labelText.toLowerCase()) {
        const parent = label.closest(".slds-form-element, .forcePageBlockItem, [data-field-label]");
        if (parent) {
          // Lookup inputs are inside a lightning-lookup or similar component
          searchInput = parent.querySelector("input[type='text'], input:not([type])");
          if (searchInput) break;
        }
      }
    }
    if (searchInput) break;

    // Fallback: find by placeholder "Search <labelText>..."
    searchInput = document.querySelector(`input[placeholder*="${labelText}"]`);
    if (searchInput) break;
  }

  if (!searchInput) {
    console.warn(`[SF Ticket Helper] Could not find lookup field for: ${labelVariants.join(", ")}`);
    return false;
  }

  // Type the name to trigger the Salesforce search
  fillField(searchInput, searchText);

  // Watch for suggestion dropdown to appear, then click first matching result
  const deadline = Date.now() + 5000;
  const observer = new MutationObserver(() => {
    if (Date.now() > deadline) {
      observer.disconnect();
      console.warn(`[SF Ticket Helper] Lookup suggestion dropdown did not appear for "${searchText}"`);
      return;
    }

    // Salesforce renders lookup results in a listbox or dropdown list
    const options = document.querySelectorAll(
      "lightning-base-combobox-item, .slds-listbox__option, [role='option']"
    );
    for (const option of options) {
      if (option.textContent.toLowerCase().includes(searchText.toLowerCase())) {
        observer.disconnect();
        option.click();
        console.info(`[SF Ticket Helper] Lookup selected: ${option.textContent.trim()}`);
        return;
      }
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });
  return true;
}

// ── Main fill logic ─────────────────────────────────────────────────────────

function attemptFill(ticket) {
  // Common label variations across Salesforce orgs — add more if yours differs
  const subjectLabels     = ["Subject", "subject", "Case Subject", "Title"];
  const descriptionLabels = ["Description", "description", "Case Description", "Internal Comments"];

  let anyFilled = false;

  for (const label of subjectLabels) {
    const el = findInputByLabel(label);
    if (el && fillField(el, ticket.subject)) { anyFilled = true; break; }
  }

  for (const label of descriptionLabels) {
    const el = findInputByLabel(label);
    if (el && fillField(el, ticket.description)) { anyFilled = true; break; }
  }

  // Extra fields present only for certain ticket types (e.g. prod-backups)
  if (ticket.supportType) {
    const filled = fillSelectDropdown(
      ["Support Type", "SupportType"],
      ticket.supportType
    );
    if (filled) anyFilled = true;
  }

  if (ticket.clientPriority) {
    const el = findInputByLabel("Client Priority") || findInputByLabel("ClientPriority");
    if (el && fillField(el, ticket.clientPriority)) anyFilled = true;
  }

  if (ticket.contactName) {
    const filled = fillLookupField(["Contact Name", "Contact"], ticket.contactName);
    if (filled) anyFilled = true;
  }

  return anyFilled;
}

// ── Poll until the form fields appear (Salesforce is a SPA) ─────────────────

function waitAndFill(ticket) {
  const startTime = Date.now();

  const observer = new MutationObserver(() => {
    if (Date.now() - startTime > FILL_TIMEOUT_MS) {
      observer.disconnect();
      console.warn("[SF Ticket Helper] Timed out waiting for form fields.");
      return;
    }

    const filled = attemptFill(ticket);
    if (filled) {
      observer.disconnect();
      // Clear the pending ticket so it doesn't re-fill on the next Salesforce navigation
      chrome.storage.local.remove("pendingTicket");
      console.info("[SF Ticket Helper] Fields pre-filled. Please review and click Save.");
    }
  });

  // Watch the whole document for DOM changes (Salesforce renders fields asynchronously)
  observer.observe(document.body, { childList: true, subtree: true });

  // Also try immediately in case the form is already rendered
  const filled = attemptFill(ticket);
  if (filled) {
    observer.disconnect();
    chrome.storage.local.remove("pendingTicket");
    console.info("[SF Ticket Helper] Fields pre-filled. Please review and click Save.");
  }
}

// ── Entry point ─────────────────────────────────────────────────────────────

chrome.storage.local.get("pendingTicket", ({ pendingTicket }) => {
  if (!pendingTicket) return; // Nothing to fill

  // Only act on tickets that were created recently (within 5 minutes)
  const AGE_LIMIT_MS = 5 * 60 * 1000;
  if (Date.now() - pendingTicket.timestamp > AGE_LIMIT_MS) {
    chrome.storage.local.remove("pendingTicket");
    return;
  }

  // Wait for the URL to look like a new-case or new-record form
  const isNewCasePage = /\/lightning\/o\/Case\/new|\/lightning\/n\/|\/new(\?|$)/i.test(location.href);
  if (!isNewCasePage) return;

  waitAndFill(pendingTicket);
});
