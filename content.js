try {
  const DEFAULT_SETTINGS = CWF.DEFAULT_SETTINGS;

  let settings = { ...DEFAULT_SETTINGS };
  let lastTicketTitle = null;
  let allTabAutoClicked = false;

  let quickLinks = [];
  let sidebarOrder = [];
  let lastSavedNativeItems = "";
  let lastContext = null; // { name, time } of the most recent right-click

  // Load saved settings, then re-run checks in case the page already rendered
  chrome.storage.sync.get(DEFAULT_SETTINGS, (items) => {
    settings = { ...DEFAULT_SETTINGS, ...items };
    runPageChecks();
  });

  chrome.storage.local.get(CWF.LOCAL_DEFAULTS, (items) => {
    quickLinks = items.quickLinks || [];
    sidebarOrder = items.sidebarOrder || [];
    lastSavedNativeItems = JSON.stringify(items.sidebarNativeItems || []);
    runPageChecks();
  });

  // Keep settings in sync if the user changes them from the popup
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync") {
      for (const key in changes) {
        settings[key] = changes[key].newValue;
      }
    } else if (area === "local") {
      if (changes.quickLinks) quickLinks = changes.quickLinks.newValue || [];
      if (changes.sidebarOrder) sidebarOrder = changes.sidebarOrder.newValue || [];
    }
    runPageChecks();
  });

  // Function to rename the tab based on the specified element
  function renameTabIfElementExists() {
    if (!settings.enableTabRename) return;
    const element = document.querySelector(".gwt-Label.mm_label.GMDB3DUBDDL.detailLabel.cw_CwLabel"); // Adjust selector as needed
    if (element && element.textContent) {
      let title = element.textContent.trim();
      title = title.replace(/^Service Ticket\s*/, ""); // Remove "Service Ticket" prefix
      console.log("Element found for renaming tab:", title); // Debugging log
      document.title = title; // Update the <title> tag
    } else {
      console.log("No element found for renaming tab"); // Debugging log
    }
  }

  // Detects when a different ticket is displayed so the "All" tab can be
  // re-triggered for the newly loaded ticket
  function detectTicketChange() {
    const element = document.querySelector(".gwt-Label.mm_label.GMDB3DUBDDL.detailLabel.cw_CwLabel");
    const currentTitle = element && element.textContent ? element.textContent.trim() : null;
    if (currentTitle && currentTitle !== lastTicketTitle) {
      lastTicketTitle = currentTitle;
      allTabAutoClicked = false;
    }
  }

  // Automatically selects the "All" notes tab on a ticket, once per ticket load
  function clickAllNotesTabIfNeeded() {
    if (!settings.enableAutoAllTab || allTabAutoClicked) return;
    const allTab = document.querySelector('td[data-id="all"]');
    if (!allTab) return;
    if (allTab.className.includes("Selected")) {
      allTabAutoClicked = true; // already showing the All tab
      return;
    }
    console.log("Auto-clicking All notes tab"); // Debugging log
    allTab.click();
    allTabAutoClicked = true;
  }

  // ---------------------------------------------------------------------------
  // 1-Click Links: custom sidebar entries + "Add 1-Click Link" context menu item
  // ---------------------------------------------------------------------------

  const QUICK_LINK_CLASS = "cwf-quick-link";
  const MENU_ITEM_CLASS = "cwf-menu-item";
  const SVG_NS = "http://www.w3.org/2000/svg";
  let dragKey = null;
  const originalNativeOrder = new WeakMap(); // sidebar container -> native labels in ConnectWise's order

  function injectStyles() {
    if (document.getElementById("cwf-styles")) return;
    const style = document.createElement("style");
    style.id = "cwf-styles";
    style.textContent = `
      .${QUICK_LINK_CLASS} { cursor: pointer; align-self: stretch; justify-self: stretch; box-sizing: border-box; }
      .${QUICK_LINK_CLASS} .gwt-Label {
        overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2;
        -webkit-box-orient: vertical; word-break: break-word;
      }
      .cwf-dragging { opacity: 0.4; }
      .cwf-drop-before { box-shadow: inset 0 3px 0 #4da3ff !important; }
      .cwf-drop-after { box-shadow: inset 0 -3px 0 #4da3ff !important; }
      .${QUICK_LINK_CLASS}.cwf-colored { box-shadow: inset 3px 0 0 var(--cwf-color); }
      .${QUICK_LINK_CLASS}.cwf-colored .gwt-Label { color: var(--cwf-color); }
      .${QUICK_LINK_CLASS}.cwf-colored svg { fill: var(--cwf-color); }
      .${MENU_ITEM_CLASS} { cursor: pointer; }
      .${MENU_ITEM_CLASS}:hover > div { background-color: #1976d2; color: #fff; }
      .cwf-toast {
        position: fixed; left: 100px; bottom: 24px; z-index: 100000;
        background: #323232; color: #fff; padding: 10px 14px; border-radius: 4px;
        font: 13px "Segoe UI", Arial, sans-serif; box-shadow: 0 2px 8px rgba(0,0,0,.3);
        transition: opacity .3s;
      }
      #cwf-link-menu {
        position: fixed; z-index: 100001; background: #fff; border: 1px solid #ccc;
        box-shadow: 0 2px 6px rgba(0,0,0,.25); padding: 2px 0; min-width: 150px;
        font: 13px roboto, "Segoe UI", Arial, sans-serif; color: #212121;
      }
      .cwf-link-menu-item { padding: 5px 10px; cursor: pointer; white-space: nowrap; }
      .cwf-link-menu-item:hover { background: #1976d2; color: #fff; }
      .cwf-link-menu-sep { border-top: 1px solid #e0e0e0; margin: 2px 0; }
      .cwf-link-menu-label { padding: 4px 10px 2px; font-size: 11px; color: #757575; }
      .cwf-swatches { display: flex; flex-wrap: wrap; gap: 4px; padding: 2px 10px 6px; max-width: 150px; }
      .cwf-swatch {
        width: 16px; height: 16px; border-radius: 3px; cursor: pointer;
        border: 1px solid rgba(0,0,0,.25); box-sizing: border-box;
      }
      .cwf-swatch:hover { outline: 2px solid #1976d2; outline-offset: 1px; }
      .cwf-swatch.cwf-selected { outline: 2px solid #212121; outline-offset: 1px; }
      .cwf-swatch-none {
        background: linear-gradient(to top right, #fff 45%, #d32f2f 45%, #d32f2f 55%, #fff 55%);
      }
      .cwf-cal-increment {
        display: inline-flex; align-items: center; gap: 4px; margin-right: 10px;
        font: 12px roboto, "Segoe UI", Arial, sans-serif; color: #424242; white-space: nowrap; vertical-align: middle;
      }
      .cwf-cal-increment select { font: inherit; padding: 0 2px; height: 20px; cursor: pointer; }
      html.cwf-cal-15 .gwt-cal .time-interval-1,
      html.cwf-cal-15 .gwt-cal .time-interval-3 { border-top: 1px dotted #e0e0e0; box-sizing: border-box; }
      html.cwf-cal-60 .gwt-cal .time-interval-2 { border-top-color: transparent !important; }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function showToast(text) {
    injectStyles();
    const toast = document.createElement("div");
    toast.className = "cwf-toast";
    toast.textContent = text;
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = "0";
      setTimeout(() => toast.remove(), 400);
    }, 2500);
  }

  function findSidebar() {
    const first = document.querySelector(`.cw-lcm-section:not(.${QUICK_LINK_CLASS})`);
    return first ? first.parentElement : null;
  }

  function nativeSections(container) {
    return Array.from(container.children).filter(
      (el) => el.classList.contains("cw-lcm-section") && !el.classList.contains(QUICK_LINK_CLASS)
    );
  }

  function sectionLabel(el) {
    const label = el.querySelector(".gwt-Label");
    return label ? label.textContent.trim() : "";
  }

  function buildIcon(iconName) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("focusable", "false");
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", CWF.ICONS[iconName] || CWF.ICONS.link);
    svg.appendChild(path);
    return svg;
  }

  function linkSignature(link) {
    return JSON.stringify([link.name, link.url, link.icon, link.color || ""]);
  }

  // Clone a native (unselected) section so the link inherits ConnectWise styling
  function buildLinkElement(link, template) {
    const el = template.cloneNode(true);
    el.classList.add(QUICK_LINK_CLASS);
    el.removeAttribute("id");
    el.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
    el.querySelectorAll("[onload]").forEach((n) => n.removeAttribute("onload"));
    el.dataset.cwfKey = CWF.linkKey(link);
    el.dataset.cwfSig = linkSignature(link);
    el.title = `${link.name}\nClick to open \u00b7 Middle/Ctrl-click for a new tab \u00b7 Drag to reorder \u00b7 Right-click for options`;

    const label = el.querySelector(".gwt-Label");
    if (label) label.textContent = link.name;
    const svgHost = el.querySelector(".cwsvg") || el.querySelector("svg")?.parentElement;
    if (svgHost) svgHost.replaceChildren(buildIcon(link.icon));
    if (link.color) {
      el.classList.add("cwf-colored");
      el.style.setProperty("--cwf-color", link.color);
    }

    const latest = () => quickLinks.find((l) => l.id === link.id) || link;
    el.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.ctrlKey || event.metaKey || event.shiftKey) openLinkInNewTab(latest());
      else navigateToLink(latest());
    });
    el.addEventListener("mousedown", (event) => {
      if (event.button === 1) event.preventDefault(); // suppress autoscroll
      event.stopPropagation();
    });
    el.addEventListener("auxclick", (event) => {
      if (event.button !== 1) return;
      event.preventDefault();
      event.stopPropagation();
      openLinkInNewTab(latest());
    });
    el.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      showLinkMenu(latest(), event.clientX, event.clientY);
    });
    return el;
  }

  function hideLinkMenu() {
    const menu = document.getElementById("cwf-link-menu");
    if (menu) menu.remove();
  }

  // Small ConnectWise-style context menu for our own sidebar links
  function showLinkMenu(link, x, y) {
    hideLinkMenu();
    injectStyles();
    const menu = document.createElement("div");
    menu.id = "cwf-link-menu";
    const items = [
      ["Open in New Tab", () => openLinkInNewTab(link)],
      ["Rename\u2026", () => renameQuickLink(link)],
      ["Remove 1-Click Link", () => removeQuickLink(link)],
    ];
    items.forEach(([label, action]) => {
      const item = document.createElement("div");
      item.className = "cwf-link-menu-item";
      item.textContent = label;
      item.addEventListener("mousedown", (event) => event.stopPropagation());
      item.addEventListener("click", (event) => {
        event.stopPropagation();
        hideLinkMenu();
        action();
      });
      menu.appendChild(item);
    });

    const sep = document.createElement("div");
    sep.className = "cwf-link-menu-sep";
    const label = document.createElement("div");
    label.className = "cwf-link-menu-label";
    label.textContent = "Highlight color";
    const swatches = document.createElement("div");
    swatches.className = "cwf-swatches";
    [["None", ""], ...Object.entries(CWF.HIGHLIGHT_COLORS)].forEach(([name, color]) => {
      const swatch = document.createElement("div");
      swatch.className = "cwf-swatch" + (color ? "" : " cwf-swatch-none");
      if ((link.color || "") === color) swatch.classList.add("cwf-selected");
      if (color) swatch.style.background = color;
      swatch.title = name;
      swatch.addEventListener("click", (event) => {
        event.stopPropagation();
        hideLinkMenu();
        updateQuickLink(link.id, { color: color || undefined });
      });
      swatches.appendChild(swatch);
    });
    menu.append(sep, label, swatches);

    document.body.appendChild(menu);
    const rect = menu.getBoundingClientRect();
    menu.style.left = `${Math.min(x, window.innerWidth - rect.width - 4)}px`;
    menu.style.top = `${Math.min(y, window.innerHeight - rect.height - 4)}px`;
  }

  document.addEventListener("mousedown", (event) => {
    if (!(event.target instanceof Element) || !event.target.closest("#cwf-link-menu")) hideLinkMenu();
  }, true);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hideLinkMenu();
  }, true);
  window.addEventListener("blur", hideLinkMenu);

  function updateQuickLink(id, changes) {
    quickLinks = quickLinks.map((l) => {
      if (l.id !== id) return l;
      const updated = { ...l, ...changes };
      Object.keys(updated).forEach((key) => updated[key] === undefined && delete updated[key]);
      return updated;
    });
    chrome.storage.local.set({ quickLinks });
    renderSidebar();
  }

  function renameQuickLink(link) {
    const input = window.prompt("Rename 1-Click Link:", link.name);
    if (input === null || !input.trim()) return;
    updateQuickLink(link.id, { name: input.trim() });
  }

  function removeQuickLink(link) {
    quickLinks = quickLinks.filter((l) => l.id !== link.id);
    sidebarOrder = sidebarOrder.filter((k) => k !== CWF.linkKey(link));
    chrome.storage.local.set({ quickLinks, sidebarOrder }, () => showToast(`Removed "${link.name}"`));
    renderSidebar();
  }

  function navigateToLink(link) {
    if (link.menuPath) {
      navigateViaMenu(link.menuPath).then((ok) => {
        if (!ok) navigateViaUrl(link);
      });
      return;
    }
    navigateViaUrl(link);
  }

  function fireMouse(el, types) {
    const init = { bubbles: true, cancelable: true, view: window, button: 0 };
    types.forEach((type) => el.dispatchEvent(new MouseEvent(type, init)));
  }

  function waitFor(check, timeoutMs) {
    return new Promise((resolve) => {
      const started = Date.now();
      (function poll() {
        const result = check();
        if (result || Date.now() - started > timeoutMs) return resolve(result || null);
        setTimeout(poll, 50);
      })();
    });
  }

  function findFlyoutItem(itemLabel) {
    return Array.from(document.querySelectorAll(".gwt-PopupPanel .gwt-Label")).find(
      (el) => el.textContent.trim() === itemLabel && el.offsetParent !== null
    );
  }

  // Replay the original sidebar flyout click so ConnectWise navigates in-app (no reload)
  async function navigateViaMenu(menuPath) {
    let item = findFlyoutItem(menuPath.item);
    if (!item) {
      const container = findSidebar();
      const section = container && nativeSections(container).find((el) => sectionLabel(el) === menuPath.section);
      if (!section) return false;
      fireMouse(section, ["mouseover"]);
      item = await waitFor(() => findFlyoutItem(menuPath.item), 400);
      if (!item) {
        fireMouse(section, ["mousedown", "mouseup", "click"]);
        item = await waitFor(() => findFlyoutItem(menuPath.item), 800);
      }
    }
    if (!item) return false;
    fireMouse(item, ["mouseover", "mousedown", "mouseup", "click"]);
    return true;
  }

  function navigateViaUrl(link) {
    const url = CWF.resolveLinkUrl(link.url, location.href);
    let target;
    try {
      target = new URL(url);
    } catch (e) {
      showToast(`Invalid link URL for "${link.name}"`);
      return;
    }
    if (target.origin !== location.origin) {
      window.open(url, "_blank", "noopener");
      return;
    }
    const stripHash = (href) => href.split("#")[0];
    if (stripHash(target.href) === stripHash(location.href)) {
      // ConnectWise only reads "#startscreen=..." on page load, so a hash change alone isn't enough
      location.hash = target.hash;
      location.reload();
    } else {
      location.href = target.href;
    }
  }

  function openLinkInNewTab(link) {
    const url = CWF.resolveLinkUrl(link.url, location.href);
    chrome.runtime.sendMessage({ action: "openInBackgroundTab", url });
  }

  function saveSidebarOrder(order) {
    sidebarOrder = order;
    chrome.storage.local.set({ sidebarOrder: order });
  }

  function attachDragHandlers(container) {
    if (container.dataset.cwfDnd) return;
    container.dataset.cwfDnd = "1";

    const clearIndicators = () =>
      container
        .querySelectorAll(".cwf-drop-before, .cwf-drop-after")
        .forEach((n) => n.classList.remove("cwf-drop-before", "cwf-drop-after"));

    const dropPosition = (event, el) => {
      const rect = el.getBoundingClientRect();
      return event.clientY < rect.top + rect.height / 2 ? "before" : "after";
    };

    container.addEventListener("dragstart", (event) => {
      const el = event.target.closest && event.target.closest("[data-cwf-key]");
      if (!el || el.parentElement !== container) return;
      dragKey = el.dataset.cwfKey;
      el.classList.add("cwf-dragging");
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", dragKey);
    });

    container.addEventListener("dragover", (event) => {
      if (!dragKey) return;
      const el = event.target.closest && event.target.closest("[data-cwf-key]");
      if (!el || el.parentElement !== container) return;
      event.preventDefault();
      clearIndicators();
      if (el.dataset.cwfKey !== dragKey) el.classList.add(`cwf-drop-${dropPosition(event, el)}`);
    });

    container.addEventListener("drop", (event) => {
      if (!dragKey) return;
      const el = event.target.closest && event.target.closest("[data-cwf-key]");
      event.preventDefault();
      clearIndicators();
      if (!el || el.dataset.cwfKey === dragKey) return;
      const labels = originalNativeOrder.get(container) || nativeSections(container).map(sectionLabel).filter(Boolean);
      const order = CWF.mergeOrder(sidebarOrder, labels, quickLinks).filter((k) => k !== dragKey);
      let index = order.indexOf(el.dataset.cwfKey);
      if (index === -1) return;
      if (dropPosition(event, el) === "after") index += 1;
      order.splice(index, 0, dragKey);
      saveSidebarOrder(order);
      renderSidebar();
    });

    container.addEventListener("dragend", () => {
      dragKey = null;
      clearIndicators();
      container.querySelectorAll(".cwf-dragging").forEach((n) => n.classList.remove("cwf-dragging"));
    });
  }

  function removeQuickLinkElements() {
    document.querySelectorAll(`.${QUICK_LINK_CLASS}`).forEach((el) => el.remove());
  }

  function renderSidebar() {
    if (!settings.enableQuickLinks) {
      removeQuickLinkElements();
      return;
    }
    const container = findSidebar();
    if (!container) return;
    injectStyles();

    const natives = nativeSections(container);
    const domLabels = natives.map(sectionLabel).filter(Boolean);
    if (!domLabels.length) return;

    // Remember ConnectWise's own order before we move anything, so "Reset order" can restore it
    let labels = originalNativeOrder.get(container);
    const sameSet = labels && labels.length === domLabels.length && domLabels.every((l) => labels.includes(l));
    if (!sameSet) {
      labels = domLabels;
      originalNativeOrder.set(container, labels);
    }

    // Let the popup list native sections for reordering
    const labelsJson = JSON.stringify(labels);
    if (labelsJson !== lastSavedNativeItems) {
      lastSavedNativeItems = labelsJson;
      chrome.storage.local.set({ sidebarNativeItems: labels });
    }

    // Use the plainest native section (fewest classes = not selected) as a template
    const template = natives.reduce((a, b) => (b.classList.length < a.classList.length ? b : a));

    const elByKey = new Map();
    natives.forEach((el) => {
      const label = sectionLabel(el);
      if (!label || CWF.PINNED_NATIVE.includes(label)) return;
      const key = CWF.nativeKey(label);
      if (el.dataset.cwfKey !== key) el.dataset.cwfKey = key;
      if (!el.draggable) el.draggable = true;
      elByKey.set(key, el);
    });

    const existing = new Map();
    container.querySelectorAll(`:scope > .${QUICK_LINK_CLASS}`).forEach((el) => existing.set(el.dataset.cwfKey, el));
    quickLinks.forEach((link) => {
      const key = CWF.linkKey(link);
      let el = existing.get(key);
      existing.delete(key);
      if (!el || el.dataset.cwfSig !== linkSignature(link)) {
        const fresh = buildLinkElement(link, template);
        fresh.draggable = true;
        if (el) el.replaceWith(fresh);
        el = fresh;
      }
      elByKey.set(key, el);
    });
    existing.forEach((el) => el.remove()); // links deleted from the popup

    const desired = CWF.mergeOrder(sidebarOrder, labels, quickLinks)
      .map((key) => elByKey.get(key))
      .filter(Boolean);
    const current = Array.from(container.children).filter((el) => desired.includes(el));
    const inOrder = current.length === desired.length && current.every((el, i) => el === desired[i]);
    if (!inOrder) {
      const pinned = natives.find((el) => CWF.PINNED_NATIVE.includes(sectionLabel(el)));
      desired.forEach((el) => container.insertBefore(el, pinned || null));
    }

    attachDragHandlers(container);

    // Make links span the full sidebar width so the highlight bar sits at the edge
    container.querySelectorAll(`:scope > .${QUICK_LINK_CLASS}`).forEach((el) => {
      const display = getComputedStyle(el).display;
      if (display === "inline-block") el.style.display = "block";
      else if (display === "inline-flex") el.style.display = "flex";
    });
  }

  // Remember what was right-clicked so the captured link gets a sensible name
  document.addEventListener(
    "contextmenu",
    (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest(`.${QUICK_LINK_CLASS}`)) {
        lastContext = null;
        return;
      }
      const source = target.closest(".gwt-Label") || target;
      const name = (source.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60);
      lastContext = { name, time: Date.now(), menuPath: flyoutMenuPath(target, name) };
      setTimeout(injectMenuItems, 0);
    },
    true
  );

  // If the right-click was on a sidebar flyout item, work out which section owns the flyout
  function flyoutMenuPath(target, itemLabel) {
    if (!itemLabel || !target.closest(".gwt-PopupPanel") || !target.closest(".gwt-Label")) return null;
    if (lastActiveSection) return { section: lastActiveSection, item: itemLabel };
    const container = findSidebar();
    if (!container) return null;
    const natives = nativeSections(container);
    // Otherwise: the section whose flyout is open carries a state class no other section has
    const counts = {};
    natives.forEach((el) => el.classList.forEach((c) => (counts[c] = (counts[c] || 0) + 1)));
    const open = natives.filter((el) => Array.from(el.classList).some((c) => counts[c] === 1 && c !== "cwf-dragging"));
    if (open.length !== 1) return null;
    const section = sectionLabel(open[0]);
    return section ? { section, item: itemLabel } : null;
  }

  // Remember which native section the user last pointed at; its flyout is the open one
  let lastActiveSection = null;
  ["mouseover", "mousedown"].forEach((type) =>
    document.addEventListener(
      type,
      (event) => {
        if (!event.isTrusted || !(event.target instanceof Element)) return;
        const section = event.target.closest(`.cw-lcm-section:not(.${QUICK_LINK_CLASS})`);
        if (section) lastActiveSection = sectionLabel(section) || lastActiveSection;
      },
      true
    )
  );

  function menuLabels(menu) {
    return Array.from(menu.querySelectorAll(".mm_label"));
  }

  function findMenuLabel(menu, text) {
    return menuLabels(menu).find((el) => el.textContent.trim() === text);
  }

  // Grow the menu's fixed-height inner wrapper so our extra row isn't clipped
  function fitMenuHeight(menu) {
    const inner = menu.firstElementChild;
    if (!inner || !inner.style.height) return;
    const needed = Array.from(inner.children).reduce((sum, row) => sum + row.offsetHeight, 0);
    if (needed > parseFloat(inner.style.height)) inner.style.height = `${needed}px`;
    if (menu.style.height && needed > parseFloat(menu.style.height)) menu.style.height = `${needed}px`;
  }

  function injectMenuItems() {
    document.querySelectorAll(".cw-psa-menu").forEach((menu) => {
      const existing = menu.querySelector(`.${MENU_ITEM_CLASS}`);
      const openInNewTab = findMenuLabel(menu, "Open in New Tab");
      if (!settings.enableQuickLinks || !openInNewTab) {
        if (existing) existing.remove();
        return;
      }
      if (existing) {
        fitMenuHeight(menu);
        return;
      }

      const inner = menu.firstElementChild;
      const rows = inner ? Array.from(inner.children) : [];
      const referenceLabel = findMenuLabel(menu, "Add to Favorites") || openInNewTab;
      const referenceRow = rows.find((row) => row.contains(referenceLabel));
      if (!inner || !referenceRow) return;

      const row = referenceRow.cloneNode(true);
      row.className = MENU_ITEM_CLASS;
      const label = row.querySelector(".mm_label");
      // Only keep classes shared by every item, dropping hover/disabled state classes
      const baseClasses = menuLabels(menu)
        .map((el) => Array.from(el.classList))
        .reduce((a, b) => a.filter((c) => b.includes(c)));
      label.className = baseClasses.join(" ");
      const text = label.querySelector("span") || label;
      text.textContent = "Add 1-Click Link";

      const stop = (event) => {
        event.preventDefault();
        event.stopPropagation();
      };
      row.addEventListener("mousedown", stop);
      row.addEventListener("mouseup", stop);
      row.addEventListener("click", (event) => {
        stop(event);
        const context = lastContext && Date.now() - lastContext.time < 60000 ? lastContext : null;
        captureLinkFromMenu(menu, context ? context.name : "", context ? context.menuPath : null);
      });

      inner.appendChild(row);
      fitMenuHeight(menu);
    });
  }

  // Trigger ConnectWise's own "Open in New Tab" and intercept the URL it opens.
  // page-hook.js catches window.open; background.js catches any tab that still opens.
  function captureLinkFromMenu(menu, suggestedName, menuPath) {
    const openInNewTab = findMenuLabel(menu, "Open in New Tab");
    if (!openInNewTab) return;

    let finished = false;
    const finish = (url) => {
      if (finished) return;
      finished = true;
      window.removeEventListener("cwf:captured", onCaptured);
      window.dispatchEvent(new CustomEvent("cwf:disarm"));
      chrome.runtime.sendMessage({ action: "disarmNewTabCapture" });
      if (!url) {
        showToast("Couldn't capture that link. Try again, or add it from the extension popup.");
        return;
      }
      // Defer so the ConnectWise menu can finish closing before the prompt blocks the page
      setTimeout(() => addQuickLink(suggestedName, url, menuPath), 50);
    };
    const onCaptured = (event) => finish(typeof event.detail === "string" ? event.detail : null);

    window.addEventListener("cwf:captured", onCaptured);
    window.dispatchEvent(new CustomEvent("cwf:arm"));
    chrome.runtime.sendMessage({ action: "armNewTabCapture" }, (response) => {
      if (chrome.runtime.lastError) return finish(null);
      finish(response && response.ok ? response.url : null);
    });

    const init = { bubbles: true, cancelable: true, view: window, button: 0 };
    ["mouseover", "mousedown", "mouseup", "click"].forEach((type) =>
      openInNewTab.dispatchEvent(new MouseEvent(type, init))
    );
  }

  function addQuickLink(suggestedName, url, menuPath) {
    const existing = quickLinks.find((l) => CWF.resolveLinkUrl(l.url, location.href) === CWF.resolveLinkUrl(url, location.href));
    if (existing) {
      if (menuPath && !existing.menuPath) {
        quickLinks = quickLinks.map((l) => (l.id === existing.id ? { ...l, menuPath } : l));
        chrome.storage.local.set({ quickLinks }, () => showToast(`"${existing.name}" will now open without reloading`));
      } else {
        showToast(`"${existing.name}" is already in the sidebar`);
      }
      return;
    }
    const input = window.prompt("Name for this 1-Click Link:", suggestedName || "New link");
    if (input === null) return;
    const name = input.trim() || suggestedName || "New link";
    const link = { id: CWF.newId(), name, url, icon: CWF.guessIcon(name) };
    if (menuPath) link.menuPath = menuPath;
    quickLinks = [...quickLinks, link];
    chrome.storage.local.set({ quickLinks }, () => showToast(`Added "${name}" to the sidebar`));
    renderSidebar();
  }

  let quickLinkWorkScheduled = false;
  function scheduleQuickLinkWork() {
    if (quickLinkWorkScheduled) return;
    quickLinkWorkScheduled = true;
    requestAnimationFrame(() => {
      quickLinkWorkScheduled = false;
      renderSidebar();
      injectMenuItems();
    });
  }

  // ---------------------------------------------------------------------------
  // Calendar increments: per-page dropdown that rescales ConnectWise's day/week time grid.
  // page-hook.js does the actual rescaling inside the page; this side owns the UI and settings.
  // ---------------------------------------------------------------------------

  const CAL_CONTROL_CLASS = "cwf-cal-increment";
  let lastSentCalendarPx = null;

  function calendarPage() {
    return CWF.calendarPageKey(location.href) || "default";
  }

  function calendarIncrement() {
    if (!settings.enableCalendarIncrements) return CWF.DEFAULT_CALENDAR_INCREMENT;
    const value = Number((settings.calendarIncrements || {})[calendarPage()]);
    return CWF.CALENDAR_INCREMENTS[value] ? value : CWF.DEFAULT_CALENDAR_INCREMENT;
  }

  function findCalendarViewButton(label) {
    return Array.from(document.querySelectorAll("div, span, td, a, button")).find(
      (el) => el.childElementCount === 0 && el.offsetParent !== null && el.textContent.trim() === label
    );
  }

  function buildCalendarControl(tagName) {
    const wrap = document.createElement(tagName);
    wrap.className = CAL_CONTROL_CLASS;
    wrap.title = "ConnectWise Fixes: calendar time increment";
    const label = document.createElement("span");
    label.textContent = "Slots:";
    const select = document.createElement("select");
    Object.keys(CWF.CALENDAR_INCREMENTS).forEach((minutes) => {
      const option = document.createElement("option");
      option.value = minutes;
      option.textContent = minutes === "60" ? "1 hour" : `${minutes} min`;
      select.appendChild(option);
    });
    ["mousedown", "mouseup", "click", "keydown"].forEach((type) =>
      select.addEventListener(type, (event) => event.stopPropagation())
    );
    select.addEventListener("change", () => {
      const calendarIncrements = { ...(settings.calendarIncrements || {}), [calendarPage()]: Number(select.value) };
      settings.calendarIncrements = calendarIncrements;
      chrome.storage.sync.set({ calendarIncrements });
      applyCalendarIncrement();
    });
    wrap.append(label, select);
    return wrap;
  }

  function renderCalendarControl(increment) {
    const existing = document.querySelector(`.${CAL_CONTROL_CLASS}`);
    const hasTimeGrid = !!document.querySelector(".gwt-cal .hour-label");
    if (existing && hasTimeGrid && settings.enableCalendarIncrements && existing.nextElementSibling) {
      const select = existing.querySelector("select");
      if (select.value !== String(increment)) select.value = String(increment);
      return;
    }
    const dayButton = settings.enableCalendarIncrements && hasTimeGrid && findCalendarViewButton("Day");
    if (!dayButton) {
      if (existing) existing.remove();
      return;
    }
    let anchor = dayButton;
    while (anchor.parentElement && anchor.parentElement.childElementCount === 1 && anchor.parentElement !== document.body) {
      anchor = anchor.parentElement;
    }
    let control = existing;
    if (!control || control.nextElementSibling !== anchor) {
      if (control) control.remove();
      injectStyles();
      control = buildCalendarControl(anchor.tagName === "TD" ? "td" : "span");
      anchor.parentElement.insertBefore(control, anchor);
    }
    const select = control.querySelector("select");
    if (select.value !== String(increment)) select.value = String(increment);
  }

  function applyCalendarIncrement() {
    const increment = calendarIncrement();
    const root = document.documentElement;
    root.classList.toggle("cwf-cal-15", increment === 15);
    root.classList.toggle("cwf-cal-60", increment === 60);
    const px = CWF.CALENDAR_INCREMENTS[increment];
    if (px !== lastSentCalendarPx) {
      lastSentCalendarPx = px;
      window.dispatchEvent(new CustomEvent("cwf:calendar-px", { detail: px }));
    }
    if (document.querySelector(".gwt-cal") || document.querySelector(`.${CAL_CONTROL_CLASS}`)) {
      renderCalendarControl(increment);
    }
  }

  let calendarWorkScheduled = false;
  function scheduleCalendarWork() {
    if (calendarWorkScheduled) return;
    calendarWorkScheduled = true;
    requestAnimationFrame(() => {
      calendarWorkScheduled = false;
      applyCalendarIncrement();
    });
  }

  function runPageChecks() {
    detectTicketChange();
    renameTabIfElementExists();
    clickAllNotesTabIfNeeded();
    scheduleQuickLinkWork();
    scheduleCalendarWork();
  }

  // Run the checks when the page loads
  document.addEventListener("DOMContentLoaded", runPageChecks);
  runPageChecks(); // Run immediately in case the DOM is already loaded

  // Observe DOM changes to handle dynamic content loading or navigation
  const observer = new MutationObserver(() => {
    runPageChecks();
  });
  observer.observe(document.body, { childList: true, subtree: true });

  // Middle-click functionality
  document.addEventListener("mousedown", (event) => {
    if (event.button === 1) { // Middle mouse button
      if (!settings.enableMiddleClick) return;
      if (event.target instanceof Element && event.target.closest(`.${QUICK_LINK_CLASS}, .${MENU_ITEM_CLASS}`)) return;

      console.log("Middle click detected"); // Debugging log
      const targetElement = event.target;
      if (targetElement) {
        console.log("Target element found:", targetElement); // Debugging log
        event.preventDefault();

        // Check if chrome.runtime is available
        if (chrome.runtime && chrome.runtime.sendMessage) {
          // Notify background script to save the current tab ID
          chrome.runtime.sendMessage({ action: "saveCurrentTab" });

          // Simulate a right-click
          const rightClickEvent = new MouseEvent("contextmenu", {
            bubbles: true,
            cancelable: true,
            view: window,
            clientX: event.clientX,
            clientY: event.clientY,
          });
          targetElement.dispatchEvent(rightClickEvent);

          // Simulate moving down and to the right
          setTimeout(() => {
            const leftClickEvent = new MouseEvent("click", {
              bubbles: true,
              cancelable: true,
              view: window,
              clientX: event.clientX + 50, // Adjust offset as needed
              clientY: event.clientY + 20, // Adjust offset as needed
            });
            document.elementFromPoint(event.clientX + 50, event.clientY + 20)?.dispatchEvent(leftClickEvent);
            console.log("Left click simulated at offset position"); // Debugging log

            // Notify background script to switch back to the original tab
            chrome.runtime.sendMessage({ action: "focusOriginalTab" });
          }, 100); // Delay to simulate movement
        } else {
          console.error("chrome.runtime.sendMessage is not available in this context.");
        }
      } else {
        console.log("No target element found for middle click"); // Debugging log
      }
    }
  });
} catch (error) {
  console.error("Error in content script:", error);
}
