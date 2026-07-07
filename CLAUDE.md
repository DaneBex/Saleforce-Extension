# Salesforce Ticket Helper — Chrome Extension

A Manifest V3 Chrome extension that helps technical consultants create Salesforce cases (tickets) faster by pre-filling the Subject and Description fields from reusable templates. **It never auto-submits** — the user always reviews and clicks Save themselves.

---

## What this project is

Technical consultants (e.g. at a company using Huron's Salesforce org) repeatedly create the same types of tickets: Update Starts, UAT Issues, Production Prep. The extension eliminates retyping by letting them fill a popup form once, then opening a pre-populated Salesforce New Case page in a new tab.

---

## Architecture in 4 files

```
manifest.json   — MV3 config, permissions, content script registration
popup.html      — The 360px popup form UI (no external dependencies, inline styles)
popup.js        — Template definitions, form logic, chrome.storage, tab creation
content.js      — Injected into Salesforce pages; reads storage and fills fields
```

There is no build step, no package.json, no bundler. Every file is plain vanilla JS/HTML. Load directly with Chrome's "Load unpacked."

---

## Data flow (critical to understand)

```
User fills popup form
    → popup.js builds subject + description strings from TEMPLATES
    → Writes { subject, description, timestamp } to chrome.storage.local as "pendingTicket"
    → Also writes raw form values as "lastFormValues" (for form restoration next open)
    → Opens SALESFORCE_NEW_CASE_URL in a new tab

New tab loads (*.lightning.force.com)
    → content.js runs at document_idle
    → Reads "pendingTicket" from chrome.storage.local
    → Validates it exists and is < 5 minutes old
    → Validates the URL looks like a new-case page (regex check)
    → Calls waitAndFill() which sets up a MutationObserver
    → When Subject/Description fields appear in the DOM, fills them
    → Fires input/change/blur events so Salesforce's LWC registers the value
    → Removes "pendingTicket" from storage so it doesn't re-fill on next navigation
```

---

## The two hardest parts to understand

### 1. Salesforce Lightning dynamic field filling

Salesforce Lightning uses dynamic IDs that change every page load. `content.js` uses 5 fallback strategies to find fields:

1. `<label>` text → `for` attribute → `getElementById`
2. `<label>` text → closest `.slds-form-element` container → `querySelector("input, textarea")`
3. `aria-label` attribute (with and without trailing ` *` for required fields)
4. `placeholder` attribute
5. `name` attribute (lowercase and original)

Label text arrays live at the top of `attemptFill()` in `content.js`:
```js
const subjectLabels     = ["Subject", "subject", "Case Subject", "Title"];
const descriptionLabels = ["Description", "description", "Case Description", "Internal Comments"];
```
**If fields aren't filling in a specific Salesforce org**, the label text probably doesn't match. The user should inspect the `<label>` element and add the exact string.

### 2. LWC/Aura value interception

Salesforce's Lightning Web Components intercept the native `input.value =` setter via a React-style override. Simply doing `el.value = "foo"` leaves the framework blind to the change. The fix is the native prototype descriptor trick:

```js
const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
  el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,
  "value"
)?.set;
nativeInputValueSetter.call(el, value);
```

After setting the value, three events must be dispatched with `bubbles: true`: `input`, `change`, `blur`. All three are required — some versions of Aura only react to `change`, others only to `input`.

---

## Salesforce URL (hardcoded)

```js
// popup.js line 3
const SALESFORCE_NEW_CASE_URL = "https://huron2.lightning.force.com/lightning/o/Case/new";
```

This is the only org-specific value in the codebase. Anyone using a different Salesforce org must change this. The URL follows the pattern: `https://<subdomain>.lightning.force.com/lightning/o/Case/new`.

---

## Templates

Templates live in the `TEMPLATES` object in `popup.js`. Each template has:
- `subject(values)` — returns the one-line ticket subject
- `description(values)` — returns the multi-line description body

The three current templates and their subject formats:
| Template key | Subject format |
|---|---|
| `update-start` | `[Client] Module Version - Environment Update Start` |
| `uat-issue` | `[Client] Module Version - Environment UAT Issue` |
| `prod-prep` | `[Client] Module Version - Environment Production Prep` |

The `owner` field is optional — it's omitted from the description if empty (filtered with `.filter(line => line !== null)`).

**To add a template:** add an entry to `TEMPLATES` in `popup.js` and a matching `<option>` to the `<select id="template">` in `popup.html`.

---

## Storage keys

| Key | Written by | Read by | Cleared by |
|---|---|---|---|
| `pendingTicket` | `popup.js` on submit | `content.js` on page load | `content.js` after fill, or on 5-min expiry |
| `lastFormValues` | `popup.js` on submit | `popup.js` on open (restoreForm) | Never (always overwritten) |

---

## Debugging

All console output is prefixed `[SF Ticket Helper]`. Open Chrome DevTools (F12) on the Salesforce tab to see fill success/failure messages. Common failures:
- `Timed out waiting for form fields` — label text mismatch; check `subjectLabels`/`descriptionLabels`
- Fields appear briefly then reset — Salesforce re-renders the form; the observer may need to retry on subsequent mutations

---

## What this extension intentionally does NOT do

- No auto-submit
- No Salesforce API calls
- No OAuth or access tokens
- No network requests of any kind
- No data leaves the browser (`chrome.storage.local` only)

---

## Manifest V3 notes

- Uses `"action"` (not `"browser_action"`)
- Content scripts declared statically in `manifest.json` (not injected programmatically)
- Host permissions cover both `*.lightning.force.com` and `*.salesforce.com` for org flexibility
- `"tabs"` permission is needed to call `chrome.tabs.create()`
- `"storage"` permission is needed for `chrome.storage.local`
