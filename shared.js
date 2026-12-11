// Shared constants/helpers used by content.js and popup.js.
(function (root) {
  const DEFAULT_SETTINGS = {
    enableTabRename: true,
    enableMiddleClick: true,
    enableAutoAllTab: false,
    enableQuickLinks: true,
    enableCalendarIncrements: true,
    calendarIncrements: {}, // { DispatchSchedule: 15, CalendarSchedule: 60, ... } minutes per slot
  };

  // Calendar slot sizes offered in the dropdown, mapped to gwt-cal pixels per 15-minute
  // interval. 30 is ConnectWise's native layout (10px).
  const CALENDAR_INCREMENTS = { 15: 20, 30: 10, 60: 5 };
  const DEFAULT_CALENDAR_INCREMENT = 30;
  // Calendar pages, keyed by the screen name ConnectWise appends to the URL hash ("...??DispatchSchedule")
  const CALENDAR_PAGES = { DispatchSchedule: "Dispatch Portal", CalendarSchedule: "My Calendar" };

  function calendarPageKey(href) {
    const match = /\?\?([A-Za-z]+)$/.exec(String(href).split("#")[1] || "");
    return match ? match[1] : null;
  }

  // Stored in chrome.storage.local (hash URLs are long and would hit sync quotas)
  const LOCAL_DEFAULTS = {
    quickLinks: [], // [{ id, name, url, icon }]
    sidebarOrder: [], // ["cw:Companies", "link:abc123", ...]
    sidebarNativeItems: [], // native section labels last seen on the page
  };

  // Native sidebar sections that must stay where ConnectWise puts them
  const PINNED_NATIVE = ["System"];
  const INSERT_AFTER_NATIVE = "Finance";

  // Material Design icon paths (24x24 viewBox)
  const ICONS = {
    link: "M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z",
    dispatch: "M12 1c-4.97 0-9 4.03-9 9v7c0 1.66 1.34 3 3 3h3v-8H5v-2c0-3.87 3.13-7 7-7s7 3.13 7 7v2h-4v8h4v1h-7v2h6c1.66 0 3-1.34 3-3V10c0-4.97-4.03-9-9-9z",
    calendar: "M17 12h-5v5h5v-5zM16 1v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-1V1h-2zm3 18H5V8h14v11z",
    board: "M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z",
    ticket: "M22 10V6c0-1.11-.9-2-2-2H4c-1.1 0-1.99.89-1.99 2v4c1.1 0 1.99.9 1.99 2s-.89 2-2 2v4c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2v-4c-1.1 0-2-.9-2-2s.9-2 2-2zm-9 7.5h-2v-2h2v2zm0-4.5h-2v-2h2v2zm0-4.5h-2v-2h2v2z",
    people: "M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z",
    star: "M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z",
    bolt: "M7 2v11h3v9l7-12h-4l4-8z",
    home: "M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z",
  };

  // Highlight colors for sidebar links, chosen to stay readable on the dark sidebar
  const HIGHLIGHT_COLORS = {
    Red: "#ff6b6b",
    Orange: "#ffa94d",
    Yellow: "#ffd43b",
    Green: "#69db7c",
    Teal: "#38d9a9",
    Blue: "#4dabf7",
    Purple: "#b197fc",
    Pink: "#f783ac",
  };

  function linkKey(link) {
    return "link:" + link.id;
  }

  function nativeKey(label) {
    return "cw:" + label;
  }

  function guessIcon(name) {
    const n = (name || "").toLowerCase();
    if (/dispatch/.test(n)) return "dispatch";
    if (/calendar|schedule/.test(n)) return "calendar";
    if (/board/.test(n)) return "board";
    if (/ticket/.test(n)) return "ticket";
    if (/compan|contact/.test(n)) return "people";
    return "link";
  }

  // Natural order: native sections as ConnectWise renders them, with custom
  // links inserted directly after Finance (or at the end if Finance is missing).
  function defaultOrder(nativeLabels, links) {
    const natives = nativeLabels.filter((l) => !PINNED_NATIVE.includes(l)).map(nativeKey);
    const linkKeys = links.map(linkKey);
    const idx = natives.indexOf(nativeKey(INSERT_AFTER_NATIVE));
    const at = idx === -1 ? natives.length : idx + 1;
    return [...natives.slice(0, at), ...linkKeys, ...natives.slice(at)];
  }

  // Apply the user's saved order, dropping keys that no longer exist and
  // slotting new items in next to their natural predecessor.
  function mergeOrder(savedOrder, nativeLabels, links) {
    const def = defaultOrder(nativeLabels, links);
    const available = new Set(def);
    const result = (savedOrder || []).filter((k, i, arr) => available.has(k) && arr.indexOf(k) === i);
    def.forEach((key, i) => {
      if (result.includes(key)) return;
      let insertAt = 0;
      for (let j = i - 1; j >= 0; j--) {
        const pos = result.indexOf(def[j]);
        if (pos !== -1) {
          insertAt = pos + 1;
          break;
        }
      }
      result.splice(insertAt, 0, key);
    });
    return result;
  }

  // Rebase a stored ConnectWise URL onto the current host/release so links
  // keep working after ConnectWise upgrades (e.g. /v2025_1/ -> /v2025_2/).
  function resolveLinkUrl(storedUrl, currentHref) {
    let target;
    let current;
    try {
      target = new URL(storedUrl, currentHref);
      current = new URL(currentHref);
    } catch (e) {
      return storedUrl;
    }
    const isCw = (u) => /(^|\.)myconnectwise\.net$/i.test(u.hostname);
    if (!isCw(target) || !isCw(current)) return target.href;
    const versionRe = /^\/v\d+_\d+\//i;
    const currentVersion = current.pathname.match(versionRe);
    if (target.hostname === current.hostname && currentVersion && versionRe.test(target.pathname)) {
      target.pathname = target.pathname.replace(versionRe, currentVersion[0]);
    }
    return target.href;
  }

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  const api = {
    DEFAULT_SETTINGS,
    LOCAL_DEFAULTS,
    PINNED_NATIVE,
    ICONS,
    HIGHLIGHT_COLORS,
    CALENDAR_INCREMENTS,
    DEFAULT_CALENDAR_INCREMENT,
    CALENDAR_PAGES,
    calendarPageKey,
    linkKey,
    nativeKey,
    guessIcon,
    defaultOrder,
    mergeOrder,
    resolveLinkUrl,
    newId,
  };

  root.CWF = api;
})(globalThis);
