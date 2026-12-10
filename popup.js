"use strict";

const extApi = globalThis.browser || globalThis.chrome;

const DEFAULT_SETTINGS = {
  showButton: true,
  hideAds: true,
  autoTheater: false,
  showPanel: true,
  dockRanks: false,
  autoRecordReplays: true
};

const statusText = document.getElementById("status-text");
const gameControls = document.getElementById("game-controls");
const nonGameControls = document.getElementById("non-game-controls");
const btnFullscreen = document.getElementById("btn-fullscreen");
const btnTheater = document.getElementById("btn-theater");
const btnPanel = document.getElementById("btn-panel");
const btnOpenColonist = document.getElementById("btn-open-colonist");
const btnOpenReplays = document.getElementById("btn-open-replays");
const replayCountText = document.getElementById("replay-count-text");
const optShowPanel = document.getElementById("opt-show-panel");
const optDockRanks = document.getElementById("opt-dock-ranks");
const optAutoRecord = document.getElementById("opt-auto-record");
const optShowButton = document.getElementById("opt-show-button");
const optHideAds = document.getElementById("opt-hide-ads");
const optAutoTheater = document.getElementById("opt-auto-theater");

let activeTabId = null;

function isColonistUrl(url) {
  return typeof url === "string" && /^https?:\/\/([^/]+\.)?colonist\.io(\/|$)/i.test(url);
}

function renderState(state) {
  const isFullscreen = Boolean(state && state.isFullscreen);
  const isTheater = Boolean(state && state.isTheater);
  const isPanelOpen = Boolean(state && (state.isPanelOpen ?? state.isCounterOpen));
  const showPanel = state && state.settings ? Boolean(state.settings.showPanel) : optShowPanel.checked;

  if (state && state.settings && typeof state.settings.showPanel === "boolean") {
    optShowPanel.checked = state.settings.showPanel;
  }

  btnFullscreen.textContent = isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen";
  btnTheater.textContent = isTheater ? "Exit Theater" : "Theater Mode";
  btnPanel.textContent = !showPanel
    ? "Panel: Off"
    : isPanelOpen
      ? "Hide Ranks & Devs"
      : "Show Ranks & Devs";

  if (isFullscreen) {
    statusText.textContent = "Fullscreen active";
  } else if (isTheater) {
    statusText.textContent = "Theater mode active";
  } else {
    statusText.textContent = "Ready on Colonist.io";
  }
}

async function loadOptions() {
  const stored = await extApi.storage.local.get(DEFAULT_SETTINGS);
  optShowPanel.checked = Boolean(stored.showPanel);
  optDockRanks.checked = Boolean(stored.dockRanks);
  optAutoRecord.checked = Boolean(stored.autoRecordReplays);
  optShowButton.checked = Boolean(stored.showButton);
  optHideAds.checked = Boolean(stored.hideAds);
  optAutoTheater.checked = Boolean(stored.autoTheater);
}

async function saveOptions() {
  const next = {
    showPanel: optShowPanel.checked,
    dockRanks: optDockRanks.checked,
    autoRecordReplays: optAutoRecord.checked,
    showButton: optShowButton.checked,
    hideAds: optHideAds.checked,
    autoTheater: optAutoTheater.checked
  };
  await extApi.storage.local.set(next);

  if (activeTabId !== null) {
    try {
      const state = await extApi.tabs.sendMessage(activeTabId, {
        type: "UPDATE_SETTINGS",
        settings: next
      });
      renderState(state);
    } catch (_err) {
      // Tab may not have content script loaded
    }
  }
}

async function refreshReplayCount() {
  if (!replayCountText) return;
  try {
    const res = await extApi.runtime.sendMessage({ type: "LIST_REPLAYS" });
    const count = res && Array.isArray(res.replays) ? res.replays.length : 0;
    const rankedCount = res && Array.isArray(res.replays)
      ? res.replays.filter((r) => r.isRanked || r.mode === "ranked").length
      : 0;
    replayCountText.textContent = count === 0
      ? "No recorded games yet"
      : `${count} saved (${rankedCount} ranked)`;
  } catch (_err) {
    replayCountText.textContent = "Ready to record games";
  }
}

async function init() {
  await loadOptions();
  refreshReplayCount();

  const [tab] = await extApi.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.id && isColonistUrl(tab.url)) {
    activeTabId = tab.id;
    gameControls.classList.remove("hidden");

    try {
      const state = await extApi.tabs.sendMessage(activeTabId, { type: "GET_STATE" });
      renderState(state);
    } catch (_err) {
      statusText.textContent = "Reload tab to activate";
    }
  } else {
    nonGameControls.classList.remove("hidden");
    statusText.textContent = "Not on Colonist.io";
  }
}

btnFullscreen.addEventListener("click", async () => {
  if (activeTabId === null) return;
  try {
    await extApi.tabs.sendMessage(activeTabId, { type: "TOGGLE_FULLSCREEN" });
    window.close();
  } catch (_err) {
    statusText.textContent = "Reload Colonist.io tab first";
  }
});

btnTheater.addEventListener("click", async () => {
  if (activeTabId === null) return;
  try {
    const res = await extApi.tabs.sendMessage(activeTabId, { type: "TOGGLE_THEATER" });
    const state = await extApi.tabs.sendMessage(activeTabId, { type: "GET_STATE" });
    renderState(state || res);
  } catch (_err) {
    statusText.textContent = "Reload Colonist.io tab first";
  }
});

btnPanel.addEventListener("click", async () => {
  if (activeTabId === null) return;
  try {
    const res = await extApi.tabs.sendMessage(activeTabId, { type: "TOGGLE_PANEL" });
    const state = await extApi.tabs.sendMessage(activeTabId, { type: "GET_STATE" });
    if (state && state.settings && typeof state.settings.showPanel === "boolean") {
      optShowPanel.checked = state.settings.showPanel;
    }
    renderState(state || res);
  } catch (_err) {
    statusText.textContent = "Reload Colonist.io tab first";
  }
});

btnOpenColonist.addEventListener("click", async () => {
  await extApi.tabs.create({ url: "https://colonist.io/" });
  window.close();
});

btnOpenReplays.addEventListener("click", async () => {
  await extApi.runtime.sendMessage({ type: "OPEN_REPLAY_VIEWER" });
  window.close();
});

optShowPanel.addEventListener("change", saveOptions);
optDockRanks.addEventListener("change", saveOptions);
optAutoRecord.addEventListener("change", saveOptions);
optShowButton.addEventListener("change", saveOptions);
optHideAds.addEventListener("change", saveOptions);
optAutoTheater.addEventListener("change", saveOptions);

init();
