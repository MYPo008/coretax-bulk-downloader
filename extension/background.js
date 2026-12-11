/**
 * Coretax Bulk Downloader v2.2.0 - Background Service Worker
 */
const GITHUB_VERSION_URL = "https://raw.githubusercontent.com/MYPo008/coretax-bulk-downloader/main/version.json";
const GITHUB_FALLBACK_RAW = "https://raw.githubusercontent.com/MYPo008/coretax-bulk-downloader/main/extension/";
const GITHUB_FALLBACK_ZIP = "https://github.com/MYPo008/coretax-bulk-downloader/releases/latest/download/coretax-bulk-downloader-v2.2.0.zip";

async function enableSidePanel() {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    try { await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }); } catch (e) {}
  }
}

function compareSemver(a, b) {
  const pa = String(a || "0").replace(/^v/i, "").split(".").map(n => parseInt(n, 10) || 0);
  const pb = String(b || "0").replace(/^v/i, "").split(".").map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

async function checkForUpdates(force = false) {
  const localVersion = chrome.runtime.getManifest().version;
  try {
    if (!force) {
      const cached = await chrome.storage.local.get(["lastUpdateCheck", "updateInfo"]);
      if (cached.lastUpdateCheck && (Date.now() - cached.lastUpdateCheck) < 1800000 && cached.updateInfo) {
        setBadge(cached.updateInfo.hasUpdate);
        return cached.updateInfo;
      }
    }
    const res = await fetch(GITHUB_VERSION_URL + "?t=" + Date.now(), { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const remote = await res.json();
    const remoteVersion = String(remote.version || localVersion);
    const hasUpdate = compareSemver(remoteVersion, localVersion) > 0;
    const info = {
      ok: true, hasUpdate, localVersion, remoteVersion,
      releaseDate: remote.release_date || "",
      changelog: Array.isArray(remote.changelog) ? remote.changelog : [],
      rawBaseUrl: remote.raw_base_url || GITHUB_FALLBACK_RAW,
      zipDownloadUrl: remote.zip_download_url || GITHUB_FALLBACK_ZIP,
      files: Array.isArray(remote.files) ? remote.files : []
    };
    await chrome.storage.local.set({ lastUpdateCheck: Date.now(), updateInfo: info });
    setBadge(hasUpdate);
    return info;
  } catch (err) {
    return { ok: false, hasUpdate: false, localVersion, error: err.message };
  }
}

function setBadge(hasUpdate) {
  if (!chrome.action) return;
  chrome.action.setBadgeText({ text: hasUpdate ? "NEW" : "" });
  if (hasUpdate) chrome.action.setBadgeBackgroundColor({ color: "#dc2626" });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "CHECK_UPDATE") {
    checkForUpdates(!!msg.force).then(sendResponse);
    return true;
  }
  if (msg.type === "ENABLE_ZIP_HOOK") {
    if (sender && sender.tab && sender.tab.id && chrome.scripting) {
      chrome.scripting.executeScript({ target: { tabId: sender.tab.id }, world: "MAIN", files: ["main-hook.js"] })
        .then(() => sendResponse({ ok: true }))
        .catch(e => sendResponse({ ok: false, error: e.message }));
      return true;
    }
    sendResponse({ ok: false });
    return true;
  }
  if (msg.type === "RELOAD_EXTENSION") {
    chrome.runtime.reload();
    sendResponse({ ok: true });
    return true;
  }
});

chrome.runtime.onInstalled.addListener(() => { enableSidePanel(); checkForUpdates(true); });
chrome.runtime.onStartup.addListener(() => { enableSidePanel(); checkForUpdates(false); });
enableSidePanel();