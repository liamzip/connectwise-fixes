# ConnectWise Fixes

A Chrome/Edge extension that adds quality-of-life fixes to the ConnectWise PSA portal (`na.myconnectwise.net`).

## Features

- **Ticket number in tab title** – renames the browser tab to the ticket number.
- **Middle-click to open tickets** – middle-click opens a ticket in a new tab and returns focus to your current tab.
- **Auto-open "All" notes tab** – automatically selects the ticket's All notes tab when it loads.
- **1-Click sidebar links** – add your own shortcuts (e.g. Dispatch Portal) to the ConnectWise sidebar, below Finance.

Each feature can be toggled independently from the settings popup, which also links back to this repo.

## 1-Click Links

- **Add from ConnectWise:** right-click any item in a sidebar flyout (e.g. *Service Desk → Dispatch Portal*) and choose **Add 1-Click Link** at the bottom of the menu. Name it, and it appears in the sidebar under Finance. The option shows up on any ConnectWise menu that has **Open in New Tab**.
- **Add manually:** in the popup, use **+ Add link** (name + URL) or **+ Add current page**.
- **Open:** click a link to go there. Middle-click or Ctrl-click opens it in a background tab.
- **Right-click a sidebar link** for **Open in New Tab**, **Rename…**, **Remove 1-Click Link**, and a **Highlight color** picker. Links are uncolored by default; a color tints the icon and label and adds a bar on the left edge.
- **Popup editor (✎):** change a link's name, URL, icon, and highlight color. Remove it with ✕.
- **Reorder:** drag sidebar items (yours and ConnectWise's own) directly in the sidebar, or drag/use ▲▼ in the popup. **Reset order** restores ConnectWise's order with your links after Finance. *System* always stays at the bottom.
- Links added from a sidebar flyout switch screens instantly by replaying that menu click. Other links open their saved URL, which reloads the page. Re-adding an older link from its flyout upgrades it to the instant behaviour.
- Links are stored locally in the browser (`chrome.storage.local`) and keep working across ConnectWise version upgrades (e.g. `/v2025_1/` → `/v2025_2/`).

## Installation

Requires Chrome or Edge 111 or newer.

1. Download or clone this repository.
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the `connectwise-fixes` folder.
4. Confirm the extension shows as enabled.

**Updating:** after pulling changes, click **Reload** on the extension in `chrome://extensions` / `edge://extensions`, then refresh any open ConnectWise tabs.

## Usage

- Click the extension icon in the toolbar to turn each feature on or off and manage your 1-Click Links and sidebar order.
- Open a ConnectWise ticket to see the tab title update and (if enabled) the All notes tab auto-select.
- Middle-click any ticket link to open it in a new tab without losing your place.
- Right-click a sidebar flyout item → **Add 1-Click Link** to pin it to the sidebar.

## Project Structure

```
connectwise-fixes/
├── manifest.json      # Extension configuration
├── background.js      # Background service worker
├── shared.js          # Settings defaults, icons, highlight colors, link ordering helpers
├── content.js         # Runs on ConnectWise pages
├── page-hook.js       # Page-world hook that captures "Open in New Tab" URLs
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
