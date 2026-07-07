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

  "prod-backups": {
    subject: ({ client }) => `[${client}] Production Backups`,
    description: ({ selectedModules }) =>
      `Please provide Production Backups of ${selectedModules.join(", ")} with the same Timestamps and put them on their respective Stage Servers. Let me know if there are any questions. Thank you!`,
    supportType: "Server Maintenance/Configuration/Issue",
    clientPriority: "1",
  },
};

// ── Field visibility ─────────────────────────────────────────────────────────

function updateFieldVisibility() {
  const ticketType = document.getElementById("template").value;
  const isBackups = ticketType === "prod-backups";
  document.getElementById("fields-standard").style.display  = isBackups ? "none" : "";
  document.getElementById("fields-prod-backups").style.display = isBackups ? "" : "none";
}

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
  const selectedModules = Array.from(
    document.querySelectorAll("#moduleChecks input:checked")
  ).map((cb) => cb.value);

  return {
    template:        document.getElementById("template").value,
    contactName:     document.getElementById("contactName").value.trim(),
    client:          document.getElementById("client").value.trim(),
    module:          document.getElementById("module").value.trim(),
    environment:     document.getElementById("environment").value.trim(),
    version:         document.getElementById("version").value.trim(),
    updateWindow:    document.getElementById("updateWindow").value.trim(),
    owner:           document.getElementById("owner").value.trim(),
    notes:           document.getElementById("notes").value.trim(),
    clientBackups:   document.getElementById("clientBackups").value.trim(),
    selectedModules,
  };
}

// ── Restore last-used values from storage so the user doesn't retype them ──

function restoreForm() {
  chrome.storage.local.get("lastFormValues", ({ lastFormValues }) => {
    if (!lastFormValues) return;

    const textFields = ["template", "contactName", "client", "module", "environment", "version", "updateWindow", "owner", "notes", "clientBackups"];
    textFields.forEach((id) => {
      const el = document.getElementById(id);
      if (el && lastFormValues[id] !== undefined) {
        el.value = lastFormValues[id];
      }
    });

    // Restore checkbox state
    if (Array.isArray(lastFormValues.selectedModules)) {
      document.querySelectorAll("#moduleChecks input[type='checkbox']").forEach((cb) => {
        cb.checked = lastFormValues.selectedModules.includes(cb.value);
      });
    }

    // Apply field visibility after restoring the ticket type
    updateFieldVisibility();
  });
}

// ── Main submit handler ─────────────────────────────────────────────────────

document.getElementById("ticketForm").addEventListener("submit", (e) => {
  e.preventDefault();

  const values = getFormValues();
  const tpl = TEMPLATES[values.template];

  if (!tpl) {
    showStatus("Unknown ticket type selected.", "error");
    return;
  }

  if (values.template === "prod-backups") {
    if (!values.clientBackups) {
      showStatus("Please enter a client name.", "error");
      return;
    }
    if (values.selectedModules.length === 0) {
      showStatus("Please select at least one module.", "error");
      return;
    }
    // Use clientBackups as the client for prod-backups
    values.client = values.clientBackups;
  } else {
    if (!values.client || !values.module || !values.environment || !values.version || !values.updateWindow) {
      showStatus("Please fill in all required fields.", "error");
      return;
    }
  }

  const subject     = tpl.subject(values);
  const description = tpl.description(values);

  const pendingTicket = {
    subject,
    description,
    timestamp: Date.now(),
    ...(tpl.supportType    && { supportType: tpl.supportType }),
    ...(tpl.clientPriority && { clientPriority: tpl.clientPriority }),
    ...(values.contactName && { contactName: values.contactName }),
  };

  chrome.storage.local.set(
    { pendingTicket, lastFormValues: values },
    () => {
      if (chrome.runtime.lastError) {
        showStatus("Storage error: " + chrome.runtime.lastError.message, "error");
        return;
      }
      chrome.tabs.create({ url: SALESFORCE_NEW_CASE_URL });
      showStatus("Tab opened — review and save the ticket in Salesforce.");
    }
  );
});

// Wire up ticket type change listener and restore form on open
document.getElementById("template").addEventListener("change", updateFieldVisibility);
restoreForm();
