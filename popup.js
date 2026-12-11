const DEFAULT_SETTINGS = CWF.DEFAULT_SETTINGS;

const checkboxes = {
  enableTabRename: document.getElementById("enableTabRename"),
  enableMiddleClick: document.getElementById("enableMiddleClick"),
  enableAutoAllTab: document.getElementById("enableAutoAllTab"),
  enableQuickLinks: document.getElementById("enableQuickLinks"),
  enableCalendarIncrements: document.getElementById("enableCalendarIncrements"),
};

const statusEl = document.getElementById("status");
let statusTimeout = null;

function showSaved() {
  statusEl.textContent = "Saved";
  clearTimeout(statusTimeout);
  statusTimeout = setTimeout(() => {
    statusEl.textContent = "";
  }, 1200);
}

// Load current settings into the checkboxes
chrome.storage.sync.get(DEFAULT_SETTINGS, (items) => {
  for (const key in checkboxes) {
    checkboxes[key].checked = !!items[key];
  }
});

// Persist changes as soon as a checkbox is toggled
for (const key in checkboxes) {
  checkboxes[key].addEventListener("change", () => {
    chrome.storage.sync.set({ [key]: checkboxes[key].checked }, showSaved);
  });
}

// Per-calendar time increments (also changeable from the "Slots" dropdown on the calendar itself)
const incrementList = document.getElementById("calendarIncrementList");
const incrementSelects = {};
Object.entries(CWF.CALENDAR_PAGES).forEach(([page, name]) => {
  const label = document.createElement("label");
  const text = document.createElement("span");
  text.textContent = name;
  const select = document.createElement("select");
  Object.keys(CWF.CALENDAR_INCREMENTS).forEach((minutes) => {
    const option = document.createElement("option");
    option.value = minutes;
    option.textContent = minutes === "60" ? "1 hour" : `${minutes} min`;
    select.appendChild(option);
  });
  select.addEventListener("change", () => {
    chrome.storage.sync.get({ calendarIncrements: {} }, (items) => {
      const calendarIncrements = { ...items.calendarIncrements, [page]: Number(select.value) };
      chrome.storage.sync.set({ calendarIncrements }, showSaved);
    });
  });
  incrementSelects[page] = select;
  label.append(text, select);
  incrementList.appendChild(label);
});

function renderIncrements(calendarIncrements) {
  for (const page in incrementSelects) {
    incrementSelects[page].value = String((calendarIncrements || {})[page] || CWF.DEFAULT_CALENDAR_INCREMENT);
  }
}

chrome.storage.sync.get({ calendarIncrements: {} }, (items) => renderIncrements(items.calendarIncrements));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes.calendarIncrements) renderIncrements(changes.calendarIncrements.newValue);
});

// ---------------------------------------------------------------------------
// 1-Click Links + sidebar order
// ---------------------------------------------------------------------------

const SVG_NS = "http://www.w3.org/2000/svg";
const listEl = document.getElementById("linkList");
const nativeHint = document.getElementById("nativeHint");
const addEditorEl = document.getElementById("addEditor");

let quickLinks = [];
let sidebarOrder = [];
let nativeItems = [];
let editingId = null;
let dragKey = null;

function currentOrder() {
  return CWF.mergeOrder(sidebarOrder, nativeItems, quickLinks);
}

function saveLocal(values) {
  if (values.quickLinks) quickLinks = values.quickLinks;
  if (values.sidebarOrder) sidebarOrder = values.sidebarOrder;
  chrome.storage.local.set(values, showSaved);
  render();
}

function iconSvg(name) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", CWF.ICONS[name] || CWF.ICONS.link);
  svg.appendChild(path);
  return svg;
}

function button(text, title, onClick, className = "icon-btn") {
  const b = document.createElement("button");
  b.type = "button";
  b.className = className;
  b.textContent = text;
  b.title = title;
  b.addEventListener("click", onClick);
  return b;
}

function moveKey(key, delta) {
  const order = currentOrder();
  const index = order.indexOf(key);
  const target = index + delta;
  if (index === -1 || target < 0 || target >= order.length) return;
  order.splice(index, 1);
  order.splice(target, 0, key);
  saveLocal({ sidebarOrder: order });
}

function isValidUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch (e) {
    return false;
  }
}

// Inline form used for both editing and adding links
function buildEditor(link, onSave, onCancel) {
  const form = document.createElement("form");
  form.className = "editor";

  const name = document.createElement("input");
  name.placeholder = "Name (e.g. Dispatch Portal)";
  name.value = link.name || "";

  const url = document.createElement("input");
  url.placeholder = "https://na.myconnectwise.net/...";
  url.value = link.url || "";

  const icon = document.createElement("select");
  Object.keys(CWF.ICONS).forEach((key) => {
    const option = document.createElement("option");
    option.value = key;
    option.textContent = `Icon: ${key}`;
    icon.appendChild(option);
  });
  icon.value = link.icon || "link";

  const color = document.createElement("select");
  [["None", ""], ...Object.entries(CWF.HIGHLIGHT_COLORS)].forEach(([label, value]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = `Highlight: ${label}`;
    color.appendChild(option);
  });
  color.value = link.color || "";

  const save = document.createElement("button");
  save.type = "submit";
  save.className = "primary";
  save.textContent = "Save";

  const buttons = document.createElement("div");
  buttons.className = "buttons";
  buttons.append(button("Cancel", "Cancel", onCancel, "secondary"), save);

  form.append(name, url, icon, color, buttons);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = { name: name.value.trim(), url: url.value.trim(), icon: icon.value, color: color.value || undefined };
    if (!values.name) {
      name.setCustomValidity("Enter a name");
      name.reportValidity();
      return;
    }
    if (!isValidUrl(values.url)) {
      url.setCustomValidity("Enter a full http(s) URL");
      url.reportValidity();
      return;
    }
    onSave(values);
  });
  name.addEventListener("input", () => name.setCustomValidity(""));
  url.addEventListener("input", () => url.setCustomValidity(""));
  setTimeout(() => (link.name ? url : name).focus(), 0);
  return form;
}

function render() {
  const order = currentOrder();
  const linksByKey = new Map(quickLinks.map((l) => [CWF.linkKey(l), l]));
  listEl.replaceChildren();
  nativeHint.hidden = nativeItems.length > 0;

  if (!order.length) {
    const empty = document.createElement("li");
    const row = document.createElement("div");
    row.className = "item-row";
    row.textContent = 'No links yet. Right-click a ConnectWise menu item and choose "Add 1-Click Link".';
    empty.appendChild(row);
    listEl.appendChild(empty);
    return;
  }

  order.forEach((key, index) => {
    const link = linksByKey.get(key);
    const li = document.createElement("li");
    li.dataset.key = key;
    li.draggable = !(link && editingId === link.id);
    if (!link) li.classList.add("native");

    const row = document.createElement("div");
    row.className = "item-row";

    const handle = document.createElement("span");
    handle.className = "handle";
    handle.textContent = "\u2630";
    handle.title = "Drag to reorder";
    row.appendChild(handle);

    if (link) {
      const svg = iconSvg(link.icon);
      if (link.color) svg.style.fill = link.color;
      row.appendChild(svg);
    }

    const name = document.createElement("span");
    name.className = "item-name";
    name.textContent = link ? link.name : key.replace(/^cw:/, "");
    name.title = link ? link.url : "Built-in ConnectWise section";
    row.appendChild(name);

    if (!link) {
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = "ConnectWise";
      row.appendChild(tag);
    }

    const up = button("\u25B2", "Move up", () => moveKey(key, -1));
    up.disabled = index === 0;
    const down = button("\u25BC", "Move down", () => moveKey(key, 1));
    down.disabled = index === order.length - 1;
    row.append(up, down);

    if (link) {
      row.appendChild(
        button("\u270E", "Edit", () => {
          editingId = editingId === link.id ? null : link.id;
          render();
        })
      );
      const del = button("\u2715", "Delete", () => {
        if (!confirm(`Delete "${link.name}" from the sidebar?`)) return;
        saveLocal({
          quickLinks: quickLinks.filter((l) => l.id !== link.id),
          sidebarOrder: currentOrder().filter((k) => k !== key),
        });
      });
      del.classList.add("danger");
      row.appendChild(del);
    }

    li.appendChild(row);

    if (link && editingId === link.id) {
      li.appendChild(
        buildEditor(
          link,
          (values) => {
            editingId = null;
            saveLocal({ quickLinks: quickLinks.map((l) => (l.id === link.id ? { ...l, ...values } : l)) });
          },
          () => {
            editingId = null;
            render();
          }
        )
      );
    }

    listEl.appendChild(li);
  });
}

// Drag-and-drop reordering within the popup list
function clearDropIndicators() {
  listEl.querySelectorAll(".drop-before, .drop-after").forEach((n) => n.classList.remove("drop-before", "drop-after"));
}

function dropPosition(event, li) {
  const rect = li.getBoundingClientRect();
  return event.clientY < rect.top + rect.height / 2 ? "before" : "after";
}

listEl.addEventListener("dragstart", (event) => {
  const li = event.target.closest && event.target.closest("li[data-key]");
  if (!li) return;
  dragKey = li.dataset.key;
  li.classList.add("dragging");
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", dragKey);
});

listEl.addEventListener("dragover", (event) => {
  const li = event.target.closest && event.target.closest("li[data-key]");
  if (!dragKey || !li) return;
  event.preventDefault();
  clearDropIndicators();
  if (li.dataset.key !== dragKey) li.classList.add(`drop-${dropPosition(event, li)}`);
});

listEl.addEventListener("drop", (event) => {
  const li = event.target.closest && event.target.closest("li[data-key]");
  event.preventDefault();
  clearDropIndicators();
  if (!dragKey || !li || li.dataset.key === dragKey) return;
  const order = currentOrder().filter((k) => k !== dragKey);
  let index = order.indexOf(li.dataset.key);
  if (dropPosition(event, li) === "after") index += 1;
  order.splice(index, 0, dragKey);
  saveLocal({ sidebarOrder: order });
});

listEl.addEventListener("dragend", () => {
  dragKey = null;
  clearDropIndicators();
  listEl.querySelectorAll(".dragging").forEach((n) => n.classList.remove("dragging"));
});

// Adding links manually
function closeAddEditor() {
  addEditorEl.hidden = true;
  addEditorEl.replaceChildren();
}

function openAddEditor(prefill) {
  addEditorEl.hidden = false;
  addEditorEl.replaceChildren(
    buildEditor(
      prefill,
      (values) => {
        closeAddEditor();
        saveLocal({ quickLinks: [...quickLinks, { id: CWF.newId(), ...values }] });
      },
      closeAddEditor
    )
  );
}

document.getElementById("addLink").addEventListener("click", () => openAddEditor({ icon: "link" }));

document.getElementById("addCurrent").addEventListener("click", () => {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs[0] || {};
    const name = (tab.title || "").trim();
    openAddEditor({ name, url: tab.url || "", icon: CWF.guessIcon(name) });
  });
});

document.getElementById("resetOrder").addEventListener("click", () => {
  saveLocal({ sidebarOrder: [] });
});

chrome.storage.local.get(CWF.LOCAL_DEFAULTS, (items) => {
  quickLinks = items.quickLinks || [];
  sidebarOrder = items.sidebarOrder || [];
  nativeItems = items.sidebarNativeItems || [];
  render();
});

// Reflect changes made from the page (right-click menu, sidebar drag) while the popup is open
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.quickLinks) quickLinks = changes.quickLinks.newValue || [];
  if (changes.sidebarOrder) sidebarOrder = changes.sidebarOrder.newValue || [];
  if (changes.sidebarNativeItems) nativeItems = changes.sidebarNativeItems.newValue || [];
  if (editingId === null) render();
});
