import React from 'react';
import ReactDOM from 'react-dom/client';
import { Drawer } from '../drawer/Drawer';
import themeStyles from '../styles/theme.css?inline';

const CONTAINER_ID = 'mailflow-extension-root';

function initContentScript() {
  // If extension root already exists on this tab, trigger a toggle and avoid re-mounting
  if (document.getElementById(CONTAINER_ID)) {
    window.dispatchEvent(new CustomEvent('mailflow_toggle_event'));
    return;
  }

  // 1. Host Container
  const hostDiv = document.createElement('div');
  hostDiv.id = CONTAINER_ID;
  document.body.appendChild(hostDiv);

  // 2. Shadow DOM for full CSS isolation
  const shadowRoot = hostDiv.attachShadow({ mode: 'open' });

  // 3. Inject CSS into Shadow DOM
  const styleEl = document.createElement('style');
  styleEl.textContent = themeStyles;
  shadowRoot.appendChild(styleEl);

  // 4. React Root Container inside Shadow DOM
  const reactRootDiv = document.createElement('div');
  reactRootDiv.id = 'mailflow-app';
  shadowRoot.appendChild(reactRootDiv);

  // 5. Mount React App
  const root = ReactDOM.createRoot(reactRootDiv);

  let drawerOpen = false; // Closed by default, only opens on user click

  const closeDrawer = () => {
    if (!drawerOpen) return;
    drawerOpen = false;
    renderApp();
  };

  const renderApp = () => {
    root.render(
      <React.StrictMode>
        <Drawer isOpen={drawerOpen} onClose={() => { drawerOpen = false; renderApp(); }} />
      </React.StrictMode>
    );
  };

  renderApp();

  // 6. Listen for background service worker messages
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'TOGGLE_DRAWER') {
      drawerOpen = !drawerOpen;
      renderApp();
      sendResponse({ success: true, isOpen: drawerOpen });
    }
    // Background tells us to close (tab switch, etc.)
    if (message?.type === 'CLOSE_DRAWER') {
      closeDrawer();
      sendResponse({ success: true });
    }
    return true;
  });

  // 7. Listen for local custom event toggle
  window.addEventListener('mailflow_toggle_event', () => {
    drawerOpen = !drawerOpen;
    renderApp();
  });

  // 8. Close drawer when tab becomes hidden (user switched tabs, minimized, etc.)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      closeDrawer();
    }
  });

  // 9. Close drawer when user navigates away
  window.addEventListener('beforeunload', () => {
    closeDrawer();
  });
}

// Initialize when DOM ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initContentScript);
} else {
  initContentScript();
}
