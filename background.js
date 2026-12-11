let previousTabId = null;

// Fallback for "Add 1-Click Link": if ConnectWise opens the tab without going
// through window.open, catch the new tab, grab its URL and close it.
let pendingCapture = null; // { openerTabId, expires, sendResponse, done }

function finishCapture(url) {
  if (!pendingCapture || pendingCapture.done) return;
  pendingCapture.done = true;
  const { sendResponse, openerTabId } = pendingCapture;
  // Keep swallowing duplicate tabs from the same click for a moment
  pendingCapture.expires = Date.now() + 1500;
  chrome.tabs.update(openerTabId, { active: true });
  sendResponse(url ? { ok: true, url } : { ok: false });
}

function isUsableUrl(url) {
  return (
    !!url &&
    url !== "about:blank" &&
    !url.startsWith("chrome://newtab") &&
    url !== "about:newtab" &&
    url !== "about:home"
  );
}

chrome.tabs.onCreated.addListener((tab) => {
  if (!pendingCapture || Date.now() > pendingCapture.expires) return;
  if (tab.openerTabId !== pendingCapture.openerTabId) return;

  const capture = pendingCapture;
  // pendingUrl is Chrome-only; Firefox reports the real URL later via onUpdated
  const initialUrl = tab.pendingUrl || tab.url;
  if (capture.done) {
    chrome.tabs.remove(tab.id);
    return;
  }
  if (isUsableUrl(initialUrl)) {
    chrome.tabs.remove(tab.id);
    finishCapture(initialUrl);
    return;
  }
  // URL not known yet (blank window that navigates afterwards)
  chrome.tabs.onUpdated.addListener(function listener(tabId, info) {
    if (tabId !== tab.id || !isUsableUrl(info.url)) return;
    chrome.tabs.onUpdated.removeListener(listener);
    chrome.tabs.remove(tab.id);
    if (pendingCapture === capture) finishCapture(info.url);
  });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log("Message received:", message); // Debugging log

  if (message.action === "armNewTabCapture") {
    if (!sender.tab) return;
    if (pendingCapture && !pendingCapture.done) pendingCapture.sendResponse({ ok: false });
    const capture = {
      openerTabId: sender.tab.id,
      expires: Date.now() + 4000,
      sendResponse,
      done: false,
    };
    pendingCapture = capture;
    setTimeout(() => {
      if (pendingCapture === capture && !capture.done) {
        capture.done = true;
        sendResponse({ ok: false });
      }
    }, 4000);
    return true; // respond asynchronously
  }

  if (message.action === "disarmNewTabCapture") {
    if (pendingCapture && !pendingCapture.done) {
      pendingCapture.done = true;
      pendingCapture.expires = Date.now() + 1500;
      pendingCapture.sendResponse({ ok: false, cancelled: true });
    }
    return;
  }

  if (message.action === "openInBackgroundTab") {
    chrome.tabs.create({
      url: message.url,
      active: false,
      openerTabId: sender.tab ? sender.tab.id : undefined,
      index: sender.tab ? sender.tab.index + 1 : undefined,
    });
    return;
  }

  if (message.action === "saveCurrentTab") {
    // Save the current active tab ID
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      previousTabId = tabs[0].id;
      console.log("Saved current tab ID:", previousTabId); // Debugging log
    });
  } else if (message.action === "openTicket") {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      previousTabId = tabs[0].id; // Save the current tab ID
      console.log("Previous tab ID:", previousTabId); // Debugging log
      chrome.tabs.create({ url: message.url }, (newTab) => {
        console.log("New tab created:", newTab); // Debugging log
        chrome.tabs.onUpdated.addListener(function listener(tabId, info) {
          if (tabId === newTab.id && info.status === "complete") {
            chrome.tabs.onUpdated.removeListener(listener);
            console.log("New tab loaded, switching back to previous tab"); // Debugging log
          }
        });
      });
    });
  } else if (message.action === "focusOriginalTab" && previousTabId !== null) {
    // Switch back to the original tab
    chrome.tabs.update(previousTabId, { active: true }, () => {
      console.log("Switched back to the original tab:", previousTabId); // Debugging log
    });
  }
});
