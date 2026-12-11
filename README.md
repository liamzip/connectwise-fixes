# ConnectWise Fixes

A Chrome/Edge/Firefox extension that adds quality-of-life fixes to the ConnectWise PSA portal (`na.myconnectwise.net`).

## Features

- **Ticket number in tab title** – renames the browser tab to the ticket number.
- **Middle-click to open tickets** – middle-click opens a ticket in a new tab and returns focus to your current tab.
- **Auto-open "All" notes tab** – automatically selects the ticket's All notes tab when it loads.
- **1-Click sidebar links** – add your own shortcuts (e.g. Dispatch Portal) to the ConnectWise sidebar, below Finance.
- **Calendar time increments** – a "Slots" dropdown on day/week calendars (Dispatch Portal, My Calendar) switches the grid between 15-minute, 30-minute, and 1-hour rows.

Each feature can be toggled independently from the settings popup, which also links back to this repo.

## 1-Click Links

- **Add from ConnectWise:** right-click any item in a sidebar flyout (e.g. *Service Desk → Dispatch Portal*) and choose **Add 1-Click Link** at the bottom of the menu. Name it, and it appears in the sidebar under Finance. The option shows up on any ConnectWise menu that has **Open in New Tab**.
- **Add manually:** in the popup, use **+ Add link** (name + URL) or **+ Add current page**.
- **Open:** click a link to go there. Middle-click or Ctrl-click opens it in a background tab.
- **Right-click a sidebar link** for **Open in New Tab**, **Rename…**, **Remove 1-Click Link**, and a **Highlight color** picker. Links are uncolored by default; a color tints the icon and label and adds a bar on the left edge.
- **Popup editor (✎):** change a link's name, URL, icon, and highlight color. Remove it with ✕.
- **Reorder:** drag sidebar items (yours and ConnectWise's own) directly in the sidebar, or drag/use ▲▼ in the popup. **Reset order** restores ConnectWise's order with your links after Finance. *System* always stays at the bottom.
- Links added from a sidebar flyout switch screens instantly by replaying that menu click. Other links open their saved URL, which reloads the page. Re-adding an older link from its flyout upgrades it to the instant behaviour.
- Links are stored locally in the browser (`storage.local`) and keep working across ConnectWise version upgrades (e.g. `/v2025_1/` → `/v2025_2/`).

## Calendar Time Increments

- On any calendar with a time grid (Dispatch Portal **Day**, My Calendar **Day / Week / Next 7**), a **Slots** dropdown appears next to the Day/Week buttons.
- **15 min** makes the grid twice as tall, with a line for every quarter hour, so short appointments are readable. **30 min** is ConnectWise's normal layout. **1 hour** halves the height to fit a whole day on screen.
- ConnectWise redraws the calendar itself at the new scale, so clicking, dragging and resizing appointments still land on the right time. Drags snap to 15 minutes, as they always have.
- Each calendar page remembers its own setting. You can also change them in the popup.
- When you pick a new size, or first open a calendar with a non-default size, the calendar briefly flips to another view and back so ConnectWise can redraw it.

## Installation

The same folder works in Chrome, Edge, and Firefox. No build step is needed.

### Chrome / Edge

Requires Chrome or Edge 121 or newer.

1. Download or clone this repository.
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the `connectwise-fixes` folder.
4. Confirm the extension shows as enabled.

Chrome may show a warning about `browser_specific_settings` or `background.scripts`. These keys are for Firefox and are safely ignored.

**Updating:** after pulling changes, click **Reload** on the extension in `chrome://extensions` / `edge://extensions`, then refresh any open ConnectWise tabs.

### Firefox

Requires Firefox 128 or newer.

**Temporary install (for testing):**

1. Download or clone this repository.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and select the `manifest.json` file in the `connectwise-fixes` folder.
4. Open ConnectWise and confirm the extension works. If Firefox shows a permissions prompt or a badge on the extension icon, allow access to `na.myconnectwise.net`.

Temporary add-ons are removed when Firefox restarts. To update, click **Reload** on the extension in `about:debugging`, then refresh any open ConnectWise tabs.

**Permanent install:** regular Firefox only installs signed add-ons. You can:

- Sign it yourself (unlisted) through [addons.mozilla.org](https://addons.mozilla.org/developers/). Zip the folder contents with `manifest.json` at the root, or run `npx web-ext sign --channel=unlisted`. Then install the signed `.xpi` from `about:addons` → ⚙ → **Install Add-on From File…**.
- Or use Firefox Developer Edition/Nightly. Set `xpinstall.signatures.required` to `false` in `about:config` and install an unsigned `.xpi` (for example, from `npx web-ext build`).

**Development tip:** `npx web-ext run` launches Firefox with the extension loaded and reloads it on file changes. `npx web-ext lint` checks the manifest.

## Usage

- Click the extension icon in the toolbar to turn each feature on or off and manage your 1-Click Links and sidebar order.
- Open a ConnectWise ticket to see the tab title update and (if enabled) the All notes tab auto-select.
- Middle-click any ticket link to open it in a new tab without losing your place.
- Right-click a sidebar flyout item → **Add 1-Click Link** to pin it to the sidebar.

## Project Structure

```
connectwise-fixes/
├── manifest.json      # Extension configuration
├── background.js      # Background script (service worker in Chrome, event page in Firefox)
├── shared.js          # Settings defaults, icons, highlight colors, link ordering helpers
├── content.js         # Runs on ConnectWise pages
├── page-hook.js       # Page-world hook: captures "Open in New Tab" URLs, rescales calendars
├── popup.html/popup.js # Settings popup + 1-Click Link manager
├── icons/             # Toolbar icon
└── README.md
```

## Support

This is an unofficial tool, not affiliated with ConnectWise. Open an issue on [GitHub](https://github.com/liamzip/connectwise-fixes) for bugs or suggestions.

## Contributing

Feel free to fork this repository and submit pull requests for improvements or bug fixes.

## License

This project is provided as-is for use with ConnectWise service portals.

---

**Note**: This extension is an unofficial tool and is not affiliated with ConnectWise. Use at your own discretion in accordance with your organization's policies.
