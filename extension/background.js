/**
 * Coretax Bulk Downloader v2.0.0 - Background Service Worker
 * Klik ikon ekstensi di toolbar Chrome langsung membuka Native Side Panel.
 * Create By Miko Yakob Pontoh
 */
async function enableSidePanelOnActionClick() {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    try {
      await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    } catch (err) {
      console.error('[Coretax Bulk] Gagal mengatur Side Panel:', err);
    }
  }
}

chrome.runtime.onInstalled.addListener(enableSidePanelOnActionClick);
chrome.runtime.onStartup.addListener(enableSidePanelOnActionClick);
enableSidePanelOnActionClick();
