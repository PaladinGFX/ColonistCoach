"use strict";

const extApi = globalThis.browser || globalThis.chrome;

function isColonistUrl(url) {
  return typeof url === "string" && /^https?:\/\/([^/]+\.)?colonist\.io(\/|$)/i.test(url);
}

extApi.commands.onCommand.addListener(async (command) => {
  const [tab] = await extApi.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id || !isColonistUrl(tab.url)) return;

  if (command === "toggle-fullscreen") {
    try {
      await extApi.tabs.sendMessage(tab.id, { type: "TOGGLE_FULLSCREEN" });
    } catch (_err) {
      const win = await extApi.windows.get(tab.windowId);
      const nextState = win.state === "fullscreen" ? "normal" : "fullscreen";
      await extApi.windows.update(win.id, { state: nextState });
    }
  } else if (command === "toggle-counter") {
    try {
      await extApi.tabs.sendMessage(tab.id, { type: "TOGGLE_COUNTER" });
    } catch (_err) {
      // Content script not ready yet
    }
  }
});

const dbApi = globalThis.ColonistReplayDB;

async function openReplayViewerTab(gameId) {
  const baseUrl = extApi.runtime.getURL("replay.html");
  const targetUrl = gameId ? `${baseUrl}?gameId=${encodeURIComponent(gameId)}` : baseUrl;

  try {
    const existingTabs = await extApi.tabs.query({ url: `${baseUrl}*` });
    if (existingTabs && existingTabs.length > 0) {
      const tab = existingTabs[0];
      await extApi.tabs.update(tab.id, { active: true, url: targetUrl });
      if (tab.windowId !== undefined) {
        await extApi.windows.update(tab.windowId, { focused: true }).catch(() => {});
      }
      return { ok: true, tabId: tab.id };
    }
  } catch (_err) {
    // Fallback to creating a fresh tab
  }

  const created = await extApi.tabs.create({ url: targetUrl });
  return { ok: true, tabId: created ? created.id : null };
}

extApi.runtime.onMessage.addListener((message) => {
  if (!message || !message.type) return undefined;

  switch (message.type) {
    case "TOGGLE_WINDOW_FULLSCREEN":
      return (async () => {
        const win = await extApi.windows.getCurrent();
        const nextState = win.state === "fullscreen" ? "normal" : "fullscreen";
        await extApi.windows.update(win.id, { state: nextState });
        return { isFullscreen: nextState === "fullscreen" };
      })();

    case "SAVE_REPLAY":
      return (async () => {
        if (!dbApi) return { ok: false, error: "Replay DB unavailable" };
        try {
          const gameId = await dbApi.saveReplay(message.replay);
          return { ok: true, gameId };
        } catch (err) {
          return { ok: false, error: err ? String(err) : "Failed to save replay" };
        }
      })();

    case "LIST_REPLAYS":
      return (async () => {
        if (!dbApi) return { ok: false, replays: [] };
        try {
          const replays = await dbApi.listReplays();
          return { ok: true, replays };
        } catch (err) {
          return { ok: false, replays: [], error: err ? String(err) : "Failed to list replays" };
        }
      })();

    case "GET_REPLAY":
      return (async () => {
        if (!dbApi) return { ok: false, replay: null };
        try {
          const replay = await dbApi.getReplay(message.gameId);
          return { ok: true, replay };
        } catch (err) {
          return { ok: false, replay: null, error: err ? String(err) : "Failed to load replay" };
        }
      })();

    case "DELETE_REPLAY":
      return (async () => {
        if (!dbApi) return { ok: false };
        try {
          await dbApi.deleteReplay(message.gameId);
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err ? String(err) : "Failed to delete replay" };
        }
      })();

    case "OPEN_REPLAY_VIEWER":
      return openReplayViewerTab(message.gameId || null);

    default:
      return undefined;
  }
});
