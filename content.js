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

// Fill a single field and dispatch the events Salesforce needs to register the change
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

// ── Main fill logic ─────────────────────────────────────────────────────────

function attemptFill(ticket) {
  // Common label variations across Salesforce orgs — add more if yours differs
  const subjectLabels     = ["Subject", "subject", "Case Subject", "Title"];
  const descriptionLabels = ["Description", "description", "Case Description", "Internal Comments"];

  let subjectFilled     = false;
  let descriptionFilled = false;

  for (const label of subjectLabels) {
    const el = findInputByLabel(label);
    if (el) {
      subjectFilled = fillField(el, ticket.subject);
      if (subjectFilled) break;
    }
  }

  for (const label of descriptionLabels) {
    const el = findInputByLabel(label);
    if (el) {
      descriptionFilled = fillField(el, ticket.description);
      if (descriptionFilled) break;
    }
  }

  return subjectFilled || descriptionFilled;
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
