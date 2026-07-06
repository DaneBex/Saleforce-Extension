// ─── Replace this with your actual Salesforce domain ───────────────────────
// Example: "https://mycompany.lightning.force.com/lightning/o/Case/new"
const SALESFORCE_NEW_CASE_URL = "https://huron2.lightning.force.com/lightning/o/Case/new";
// ────────────────────────────────────────────────────────────────────────────

const TEMPLATES = {
  "update-start": {
    subject: ({ client, module, version, environment }) =>
      `[${client}] ${module} ${version} - ${environment} Update Start`,
    description: ({ client, module, environment, version, updateWindow, owner, notes }) =>
      [
        `Client:         ${client}`,
        `Module:         ${module}`,
        `Environment:    ${environment}`,
        `Version:        ${version}`,
        `Update Window:  ${updateWindow}`,
        owner ? `Owner:          ${owner}` : null,
        ``,
        `Notes:`,
        notes || "(none)",
      ]
        .filter((line) => line !== null)
        .join("\n"),
  },

  "uat-issue": {
    subject: ({ client, module, version, environment }) =>
      `[${client}] ${module} ${version} - ${environment} UAT Issue`,
    description: ({ client, module, environment, version, updateWindow, owner, notes }) =>
      [
        `Client:         ${client}`,
        `Module:         ${module}`,
        `Environment:    ${environment}`,
        `Version:        ${version}`,
        `UAT Window:     ${updateWindow}`,
        owner ? `Owner:          ${owner}` : null,
        ``,
        `Issue Description:`,
        notes || "(none)",
      ]
        .filter((line) => line !== null)
        .join("\n"),
  },

  "prod-prep": {
    subject: ({ client, module, version, environment }) =>
      `[${client}] ${module} ${version} - ${environment} Production Prep`,
    description: ({ client, module, environment, version, updateWindow, owner, notes }) =>
      [
        `Client:         ${client}`,
        `Module:         ${module}`,
        `Environment:    ${environment}`,
        `Version:        ${version}`,
        `Prep Window:    ${updateWindow}`,
        owner ? `Owner:          ${owner}` : null,
        ``,
        `Notes:`,
        notes || "(none)",
      ]
        .filter((line) => line !== null)
        .join("\n"),
  },
};

// ── UI helpers ──────────────────────────────────────────────────────────────

function showStatus(message, type = "success") {
  const el = document.getElementById("status");
  el.textContent = message;
  el.className = `status ${type}`;
  el.style.display = "block";
  setTimeout(() => {
    el.style.display = "none";
  }, 4000);
}

function getFormValues() {
  return {
    template:     document.getElementById("template").value,
    client:       document.getElementById("client").value.trim(),
    module:       document.getElementById("module").value.trim(),
    environment:  document.getElementById("environment").value.trim(),
    version:      document.getElementById("version").value.trim(),
    updateWindow: document.getElementById("updateWindow").value.trim(),
    owner:        document.getElementById("owner").value.trim(),
    notes:        document.getElementById("notes").value.trim(),
  };
}

// ── Restore last-used values from storage so the user doesn't retype them ──

function restoreForm() {
  chrome.storage.local.get("lastFormValues", ({ lastFormValues }) => {
    if (!lastFormValues) return;
    const fields = ["template", "client", "module", "environment", "version", "updateWindow", "owner", "notes"];
    fields.forEach((id) => {
      const el = document.getElementById(id);
      if (el && lastFormValues[id] !== undefined) {
        el.value = lastFormValues[id];
      }
    });
  });
}

// ── Main submit handler ─────────────────────────────────────────────────────

document.getElementById("ticketForm").addEventListener("submit", (e) => {
  e.preventDefault();

  const values = getFormValues();

  if (!values.client || !values.module || !values.environment || !values.version || !values.updateWindow) {
    showStatus("Please fill in all required fields.", "error");
    return;
  }

  const tpl = TEMPLATES[values.template];
  if (!tpl) {
    showStatus("Unknown template selected.", "error");
    return;
  }

  const subject     = tpl.subject(values);
  const description = tpl.description(values);

  const pendingTicket = { subject, description, timestamp: Date.now() };

  // Save the pending ticket so content.js can read it, and also save
  // the raw form values so we can restore them next time the popup opens.
  chrome.storage.local.set(
    { pendingTicket, lastFormValues: values },
    () => {
      if (chrome.runtime.lastError) {
        showStatus("Storage error: " + chrome.runtime.lastError.message, "error");
        return;
      }
      // Open Salesforce new-case page in a new tab
      chrome.tabs.create({ url: SALESFORCE_NEW_CASE_URL });
      showStatus("Tab opened — review and save the ticket in Salesforce.");
    }
  );
});

// Restore values when popup opens
restoreForm();
