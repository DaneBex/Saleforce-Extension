# Salesforce Ticket Helper — Chrome Extension

A Manifest V3 Chrome extension that pre-fills Salesforce "New Case" forms from reusable templates. It does **not** auto-submit anything — you review and click Save yourself.

---

## Files

| File | Purpose |
|---|---|
| `manifest.json` | Extension config (MV3, permissions, content script) |
| `popup.html` | The popup form UI |
| `popup.js` | Reads the form, builds subject/description, stores data, opens Salesforce |
| `content.js` | Runs on Salesforce pages, reads stored data, fills the form fields |

---

## Step 1 — Set your Salesforce URL

Open `popup.js` and replace the placeholder on line 2:

```js
const SALESFORCE_NEW_CASE_URL = "https://YOUR_DOMAIN.lightning.force.com/lightning/o/Case/new";
```

Replace `YOUR_DOMAIN` with your actual Salesforce subdomain, e.g.:

```js
const SALESFORCE_NEW_CASE_URL = "https://mycompany.lightning.force.com/lightning/o/Case/new";
```

You can get this URL by navigating to any "New Case" page in your Salesforce org and copying the address bar.

---

## Step 2 — Load the extension in Chrome

1. Open Chrome and go to `chrome://extensions`
2. Enable **Developer mode** (toggle in the top-right corner)
3. Click **Load unpacked**
4. Select this folder (`Saleforce-Extension/`)
5. The extension icon will appear in the Chrome toolbar

---

## How to use

1. Click the extension icon in the toolbar
2. Fill in the form fields:
   - Choose a template (Update Start, UAT Issue, or Production Prep)
   - Enter client name, module, environment, version, update window, etc.
3. Click **Open Ticket Draft in Salesforce**
4. A new tab opens on the Salesforce New Case page
5. The Subject and Description fields are pre-filled from your template
6. **Review everything**, make any edits, then click **Save** in Salesforce

The popup also remembers your last-used values so you don't have to retype them every time.

---

## Adjusting field selectors

If `content.js` doesn't fill your fields, it's because your Salesforce org uses different label text. Open `content.js` and find these two arrays near the top of the `waitAndFill` block:

```js
const subjectLabels     = ["Subject", "subject", "Case Subject", "Title"];
const descriptionLabels = ["Description", "description", "Case Description", "Internal Comments"];
```

To find the correct label text for your org:
1. Open the Salesforce New Case page
2. Right-click on the Subject field label → **Inspect**
3. Look for the `<label>` element and copy its exact text content
4. Add that string to the appropriate array

You can also check the browser console (F12) for `[SF Ticket Helper]` log messages after clicking the button.

---

## Adding more templates

Open `popup.js` and add a new entry to the `TEMPLATES` object following the existing pattern:

```js
"my-template": {
  subject: ({ client, module, version, environment }) =>
    `[${client}] ${module} ${version} - Custom Label`,
  description: ({ client, module, environment, version, updateWindow, owner, notes }) =>
    `Client: ${client}\n...`,
},
```

Then add the option to the `<select>` in `popup.html`:

```html
<option value="my-template">My Custom Template</option>
```

---

## What this extension does NOT do

- Does not auto-submit any Salesforce form
- Does not call the Salesforce API
- Does not use OAuth or access tokens
- Does not send your data anywhere — everything stays in `chrome.storage.local`
