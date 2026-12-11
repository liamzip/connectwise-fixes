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
