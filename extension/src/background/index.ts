let previousTabId: number | null = null;

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id || !tab.url) return;

  // Don't attempt injection on restricted chrome://, edge://, or about: pages
  if (
    tab.url.startsWith('chrome://') ||
    tab.url.startsWith('edge://') ||
    tab.url.startsWith('about:') ||
    tab.url.startsWith('chrome-extension://')
  ) {
    return;
  }

  try {
    // 1. Attempt sending toggle message to existing content script
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE_DRAWER' });
    if (res && res.success) return;
  } catch (_err) {
    // 2. If content script was not yet loaded on this tab, dynamically inject it
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js'],
      });
      // 3. Immediately trigger toggle to open on first click
      setTimeout(() => {
        if (tab.id) {
          chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE_DRAWER' }).catch(() => {});
        }
      }, 60);
    } catch {
    }
  }
});

// ─── Tab switch: close drawer on the previously active tab ──────────────
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  // Close drawer on the tab we just left (if different from the new one)
  if (previousTabId !== null && previousTabId !== activeInfo.tabId) {
    try {
      await chrome.tabs.sendMessage(previousTabId, { type: 'CLOSE_DRAWER' });
    } catch {
      // Content script not loaded on that tab — ignore
    }
  }
  previousTabId = activeInfo.tabId;
});

// ─── Tab removed: clean up tracking ─────────────────────────────────────
chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId === previousTabId) {
    previousTabId = null;
  }
});

chrome.runtime.onInstalled.addListener(() => {
  // No-op; extension is activated on-demand from the toolbar action.
});
