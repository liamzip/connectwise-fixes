// Runs in the page's MAIN world so it can see ConnectWise's own window.open calls.
// When content.js arms it (via the "cwf:arm" event), the next window.open is
// swallowed and its URL is reported back instead of opening a new tab.
(function () {
  const originalOpen = window.open;
  let armedUntil = 0;
  let blockUntil = 0;

  function report(url) {
    if (!url || url === "about:blank") return;
    let absolute = url;
    try {
      absolute = new URL(String(url), location.href).href;
    } catch (e) {
      // keep the raw value
    }
    window.dispatchEvent(new CustomEvent("cwf:captured", { detail: absolute }));
  }

  // Stand-in for the window object open() would return, in case ConnectWise
  // opens a blank window first and assigns its location afterwards.
  function fakeWindow() {
    const loc = { assign: report, replace: report, reload() {} };
    Object.defineProperty(loc, "href", { get: () => "about:blank", set: report });
    const win = {
      closed: false,
      opener: null,
      focus() {},
      blur() {},
      close() {
        win.closed = true;
      },
      document: { open() {}, write() {}, writeln() {}, close() {} },
    };
    Object.defineProperty(win, "location", { get: () => loc, set: report });
    return win;
  }

  window.addEventListener("cwf:arm", () => {
    armedUntil = Date.now() + 3000;
  });
  window.addEventListener("cwf:disarm", () => {
    armedUntil = 0;
  });

  window.open = function (url) {
    const now = Date.now();
    if (now < armedUntil) {
      armedUntil = 0;
      blockUntil = now + 1500; // swallow duplicate opens from the same simulated click
      report(url);
      return fakeWindow();
    }
    if (now < blockUntil) return fakeWindow();
    return originalOpen.apply(this, arguments);
  };
})();

// Calendar time scale. ConnectWise's calendars use the gwt-cal widget, configured with
// 4 intervals per hour at 10px each. Every layout, click and drag calculation reads that
// "pixels per interval" value, so changing it makes ConnectWise itself draw a taller or
// shorter grid. The value is copied into several objects (some as prototype defaults),
// so the owning prototypes get an accessor that swaps the native 10 for our value.
// content.js sends the desired value via the "cwf:calendar-px" event.
(function () {
  const NATIVE_PX = 10;
  const INTERVALS_PER_HOUR = 4;
  const HOOK_MARK = "__cwfCalendarHook";
  const VIEW_LABELS = ["Day", "Week", "Next 7", "Month", "90 Days"];
  let px = NATIVE_PX;
  let lastRoot = null;
  let rebuilding = false;
  let failedRoot = null;
  let hooksInstalled = false;
  const scannedRoots = new WeakSet();

  const isObj = (v) => v && typeof v === "object" && !(v instanceof Node) && v !== window;
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  function hookPixelProperty(obj, key) {
    let owner = obj;
    while (owner && !own(owner, key)) owner = Object.getPrototypeOf(owner);
    if (!owner) return;
    const target = owner === obj ? Object.getPrototypeOf(obj) : owner;
    if (!target || target === Object.prototype) return;
    const existing = Object.getOwnPropertyDescriptor(target, key);
    if (!(existing && existing.get && existing.get[HOOK_MARK])) {
      const base = existing && "value" in existing ? existing.value : undefined;
      const slot = "__cwf_" + key;
      const get = function () {
        const value = own(this, slot) ? this[slot] : base;
        return value === NATIVE_PX ? px : value;
      };
      get[HOOK_MARK] = true;
      Object.defineProperty(target, key, {
        configurable: true,
        enumerable: existing ? existing.enumerable : true,
        get,
        set(value) {
          Object.defineProperty(this, slot, { value, writable: true, configurable: true, enumerable: false });
        },
      });
    }
    if (owner === obj) {
      const value = Object.getOwnPropertyDescriptor(obj, key).value;
      delete obj[key];
      obj[key] = value; // goes through the new setter
    }
  }

  // Identify gwt-cal settings objects by value (field names are obfuscated per release):
  // exactly one numeric field equal to 4 (intervals/hour) and one equal to 10 (px/interval).
  function settingsPixelKey(o) {
    const fours = [];
    const tens = [];
    for (const k in o) {
      let v;
      try {
        v = o[k];
      } catch (e) {
        continue;
      }
      if (typeof v !== "number") continue;
      if (v === INTERVALS_PER_HOUR) fours.push(k);
      else if (v === NATIVE_PX || v === px) tens.push(k);
    }
    if (fours.length !== 1 || tens.length !== 1) return null;
    const ownerOf = (k) => {
      let p = o;
      while (p && !own(p, k)) p = Object.getPrototypeOf(p);
      return p;
    };
    return ownerOf(fours[0]) === ownerOf(tens[0]) ? tens[0] : null;
  }

  function installHooks(root) {
    const starts = [root.__listener];
    root.querySelectorAll("*").forEach((el) => el.__listener && starts.push(el.__listener));
    const seen = new Set();
    const queue = starts.filter(isObj).map((o) => [o, 0]);
    let hooked = 0;
    while (queue.length && seen.size < 40000) {
      const [o, depth] = queue.shift();
      if (seen.has(o)) continue;
      seen.add(o);
      let keys;
      try {
        keys = Object.keys(o);
      } catch (e) {
        continue;
      }
      const key = settingsPixelKey(o);
      if (key) {
        hookPixelProperty(o, key);
        hooked++;
      }
      if (depth >= 5) continue;
      for (const k of keys.slice(0, 300)) {
        let v;
        try {
          v = o[k];
        } catch (e) {
          continue;
        }
        if (isObj(v) && !seen.has(v)) queue.push([v, depth + 1]);
      }
    }
    return hooked;
  }

  function renderedPx(root) {
    const label = root.querySelector(".hour-label");
    return label ? Math.round(label.offsetHeight / INTERVALS_PER_HOUR) : null;
  }

  function findViewButton(label) {
    return Array.from(document.querySelectorAll("div, span, td, a, button")).find(
      (el) => el.childElementCount === 0 && el.offsetParent !== null && el.textContent.trim() === label
    );
  }

  function activeView() {
    const buttons = VIEW_LABELS.map((label) => [label, findViewButton(label)]).filter(([, el]) => el);
    const selected = buttons.find(([, el]) => {
      for (let n = el, i = 0; n && i < 3; n = n.parentElement, i++) {
        if (/select|active|down|pressed|current|checked/i.test(String(n.className))) return true;
      }
      return false;
    });
    if (selected) return selected[0];
    if (/daily/i.test(document.title)) return "Day";
    if (/weekly/i.test(document.title)) return "Week";
    return null;
  }

  function pressButton(el) {
    const init = { bubbles: true, cancelable: true, view: window, button: 0 };
    ["mouseover", "mousedown", "mouseup", "click"].forEach((type) => el.dispatchEvent(new MouseEvent(type, init)));
  }

  function waitFor(check, timeoutMs) {
    return new Promise((resolve) => {
      const started = Date.now();
      (function poll() {
        if (check() || Date.now() - started > timeoutMs) return resolve();
        setTimeout(poll, 50);
      })();
    });
  }

  // gwt-cal only reads the settings while building its grid, so switch view and back.
  async function rebuild(root) {
    const current = activeView();
    const other = current === "Day" ? "Week" : "Day";
    const otherButton = current && findViewButton(other);
    if (!otherButton) return false;
    rebuilding = true;
    const title = document.title;
    pressButton(otherButton);
    await waitFor(() => document.title !== title, 4000);
    const back = findViewButton(current);
    if (back) pressButton(back);
    await waitFor(() => {
      const r = document.querySelector(".gwt-cal");
      return r && r !== root && renderedPx(r) !== null;
    }, 4000);
    rebuilding = false;
    return true;
  }

  async function sync() {
    if (rebuilding) return;
    const root = document.querySelector(".gwt-cal");
    if (!root || !root.__listener) return;
    if (px === NATIVE_PX && !hooksInstalled) return;
    if (!scannedRoots.has(root)) {
      scannedRoots.add(root);
      if (installHooks(root)) hooksInstalled = true;
    }
    lastRoot = root;
    const shown = renderedPx(root);
    if (shown === null || shown === px || failedRoot === root) return;
    const ok = await rebuild(root);
    const after = document.querySelector(".gwt-cal");
    if (!ok || (after && renderedPx(after) !== null && renderedPx(after) !== px)) failedRoot = after;
  }

  let scheduled = false;
  function scheduleSync() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      const root = document.querySelector(".gwt-cal");
      if (!root || (px === NATIVE_PX && !hooksInstalled)) return;
      if (root !== lastRoot || renderedPx(root) !== px) sync();
    });
  }

  window.addEventListener("cwf:calendar-px", (event) => {
    const value = Number(event.detail);
    if (!(value > 0) || value === px) return;
    px = value;
    failedRoot = null;
    scheduleSync();
  });

  new MutationObserver(scheduleSync).observe(document.documentElement, { childList: true, subtree: true });
})();
