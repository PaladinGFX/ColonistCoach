(function () {
  "use strict";

  const DB_NAME = "ColonistReplayDB";
  const DB_VERSION = 1;
  const STORE_NAME = "replays";

  function openDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("IndexedDB is unavailable in this environment"));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "gameId" });
          store.createIndex("byRecordedAt", "recordedAt", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("Failed to open ColonistReplayDB"));
    });
  }

  function buildSummaryRecord(replay) {
    const meta = (replay && replay.meta) || {};
    const players = Array.isArray(replay && replay.players) ? replay.players : [];
    return {
      gameId: replay.gameId,
      recordedAt: replay.recordedAt || new Date().toISOString(),
      mode: meta.mode || "unknown",
      isRanked: Boolean(meta.isRanked),
      completed: Boolean(meta.completed),
      localPlayer: meta.localPlayer || null,
      winner: meta.winner || null,
      localFinishRank: meta.localFinishRank || null,
      totalTurns: meta.totalTurns || 0,
      totalSteps: meta.totalSteps || 0,
      durationSec: meta.durationSec || 0,
      playersSummary: players.map((p) => ({
        username: p.username,
        colorHex: p.colorHex,
        isLocal: Boolean(p.isLocal),
        isBot: Boolean(p.isBot),
        finalVP: p.finalVP || 0,
        rank4p: p.rank4p
          ? `${p.rank4p.rankLabel}${p.rank4p.mmr !== null ? ` (${p.rank4p.mmr})` : ""}`
          : null
      })),
      replay
    };
  }

  async function saveReplay(replay) {
    if (!replay || !replay.gameId) {
      throw new Error("Invalid replay payload: missing gameId");
    }
    const db = await openDb();
    try {
      const record = buildSummaryRecord(replay);
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = () => resolve(record.gameId);
        tx.onerror = () => reject(tx.error || new Error("Failed to save replay"));
      });
    } finally {
      db.close();
    }
  }

  async function listReplays() {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => {
          const items = (req.result || []).map((rec) => {
            const { replay: _omit, ...summary } = rec;
            return summary;
          });
          items.sort((a, b) => String(b.recordedAt || "").localeCompare(String(a.recordedAt || "")));
          resolve(items);
        };
        req.onerror = () => reject(req.error || new Error("Failed to list replays"));
      });
    } finally {
      db.close();
    }
  }

  async function getReplay(gameId) {
    if (!gameId) return null;
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(String(gameId));
        req.onsuccess = () => {
          const rec = req.result;
          resolve(rec ? rec.replay || null : null);
        };
        req.onerror = () => reject(req.error || new Error("Failed to load replay"));
      });
    } finally {
      db.close();
    }
  }

  async function deleteReplay(gameId) {
    if (!gameId) return false;
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(String(gameId));
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error || new Error("Failed to delete replay"));
      });
    } finally {
      db.close();
    }
  }

  async function clearAllReplays() {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error || new Error("Failed to clear replays"));
      });
    } finally {
      db.close();
    }
  }

  const exported = {
    saveReplay,
    listReplays,
    getReplay,
    deleteReplay,
    clearAllReplays
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  } else {
    globalThis.ColonistReplayDB = exported;
  }
})();
