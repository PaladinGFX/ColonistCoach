(function () {
  "use strict";

  const COLOR_MAP = Object.freeze({
    1: "#e04f4f",
    2: "#3b82f6",
    3: "#f59e0b",
    4: "#22c55e",
    5: "#64748b",
    6: "#92400e",
    7: "#cbd5e1",
    8: "#eab308",
    9: "#f8fafc",
    10: "#a855f7",
    11: "#06b6d4",
    12: "#ec4899"
  });

  const DEV_DECK_TOTALS = Object.freeze({
    knight: 14,
    road_building: 2,
    year_of_plenty: 2,
    monopoly: 2,
    victory_point: 5
  });

  const DEV_CARD_LIST = Object.freeze([
    { key: "knight", label: "Knight", short: "Knight", deckTotal: 14 },
    { key: "road_building", label: "Road Building", short: "Road", deckTotal: 2 },
    { key: "year_of_plenty", label: "Year of Plenty", short: "YoP", deckTotal: 2 },
    { key: "monopoly", label: "Monopoly", short: "Mono", deckTotal: 2 },
    { key: "victory_point", label: "Victory Point", short: "VP", deckTotal: 5 }
  ]);

  const RANK_DIVISIONS = Object.freeze({
    0: { name: "Grandmaster", short: "GM" },
    1: { name: "Master", short: "Master" },
    2: { name: "Diamond", short: "Diamond" },
    3: { name: "Platinum", short: "Plat" },
    4: { name: "Gold", short: "Gold" },
    5: { name: "Silver", short: "Silver" },
    6: { name: "Bronze", short: "Bronze" },
    7: { name: "Unranked", short: "Unranked" }
  });

  const RANK_SUBDIVISIONS = Object.freeze({
    0: "",
    1: "I",
    2: "II",
    3: "III"
  });

  function normalizeColor(raw) {
    if (!raw) return null;
    if (typeof raw === "number" && COLOR_MAP[raw]) return COLOR_MAP[raw];
    const s = String(raw).trim();
    if (/^\d+$/.test(s) && COLOR_MAP[Number(s)]) return COLOR_MAP[Number(s)];
    const m = s.match(/playerColor(\d+)/i);
    if (m && COLOR_MAP[Number(m[1])]) return COLOR_MAP[Number(m[1])];
    return s;
  }

  function parsePositiveInt(val) {
    if (typeof val === "number" && Number.isFinite(val)) return Math.round(val);
    if (typeof val === "string") {
      const cleaned = val.trim().replace(/^#/, "");
      if (!cleaned || cleaned === "-") return null;
      const n = Number.parseInt(cleaned, 10);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  function parseRanked4PResponse(payload) {
    if (!Array.isArray(payload) || payload.length === 0) return null;
    const entry = payload.find((m) => m && m.modeType === 0)
      || payload.find((m) => m && typeof m.modeName === "string" && m.modeName.toLowerCase() === "base game");
    if (!entry) return null;

    const division = typeof entry.division === "number" && Number.isFinite(entry.division)
      ? entry.division
      : 7;
    const subdivision = typeof entry.subdivision === "number" && Number.isFinite(entry.subdivision)
      ? entry.subdivision
      : 0;

    const divMeta = RANK_DIVISIONS[division] || RANK_DIVISIONS[7];
    const subLabel = RANK_SUBDIVISIONS[subdivision] || "";

    const state = entry.currentRankedState && typeof entry.currentRankedState === "object"
      ? entry.currentRankedState
      : {};

    let mmr = null;
    if (typeof state.currentMMR === "number" && Number.isFinite(state.currentMMR)) {
      mmr = Math.round(state.currentMMR);
    } else {
      mmr = parsePositiveInt(entry.skillRating);
    }

    const gamesPlayed = parsePositiveInt(entry.gamesPlayed);
    let winRate = null;
    if (typeof entry.winRate === "number" && Number.isFinite(entry.winRate)) {
      winRate = entry.winRate;
    } else if (typeof entry.winRate === "string" && entry.winRate.trim() && entry.winRate.trim() !== "-") {
      const parsed = Number.parseFloat(entry.winRate);
      if (Number.isFinite(parsed)) winRate = parsed;
    }

    let globalRank = null;
    if (Array.isArray(entry.rankedStanding)) {
      const globalEntry = entry.rankedStanding.find((s) => (
        s && (
          s.name === "Global"
          || (s.name && typeof s.name === "object" && s.name.key === "strings:leaderboardPage.tabs.global")
        )
      ));
      if (globalEntry) {
        globalRank = parsePositiveInt(globalEntry.rank);
      }
    }

    const placementsDone = typeof state.numberOfPlacementGamesFinished === "number"
      ? state.numberOfPlacementGamesFinished
      : null;
    const placementsTotal = typeof state.numberOfPlacementGamesRequired === "number"
      ? state.numberOfPlacementGamesRequired
      : null;

    const isRanked = division !== 7 && mmr !== null;
    const rankLabel = isRanked
      ? (subLabel ? `${divMeta.name} ${subLabel}` : divMeta.name)
      : (placementsDone !== null && placementsTotal !== null
        ? `Unranked (${placementsDone}/${placementsTotal})`
        : "Unranked");
    const shortLabel = isRanked
      ? (subLabel ? `${divMeta.short} ${subLabel}` : divMeta.short)
      : (placementsDone !== null && placementsTotal !== null
        ? `${placementsDone}/${placementsTotal}G`
        : "Unranked");

    return {
      division,
      subdivision,
      divisionName: divMeta.name,
      shortName: divMeta.short,
      rankLabel,
      shortLabel,
      mmr,
      gamesPlayed,
      winRate,
      globalRank,
      placementsDone,
      placementsTotal,
      isRanked
    };
  }

  function serializeDevImgToken(img) {
    const src = (img.getAttribute("src") || "").toLowerCase();
    const alt = (img.getAttribute("alt") || "").toLowerCase();
    if (src.includes("card_knight") || alt === "knight") return " [knight] ";
    if (src.includes("card_roadbuilding") || alt.includes("road building")) return " [road_building] ";
    if (src.includes("card_yearofplenty") || alt.includes("year of plenty")) return " [year_of_plenty] ";
    if (src.includes("card_monopoly") || alt === "monopoly") return " [monopoly] ";
    if (src.includes("card_vp") || src.includes("victory_point") || alt.includes("victory point")) {
      return " [victory_point] ";
    }
    return " ";
  }

  function serializeLogElement(rootEl) {
    if (!rootEl) return "";
    const parts = [];
    function walk(node) {
      if (!node) return;
      if (node.nodeType === 3) {
        parts.push(node.nodeValue || "");
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = node.tagName;
      if (tag === "IMG") {
        const cls = (node.getAttribute("class") || "").toLowerCase();
        if (cls.includes("avatar")) return;
        parts.push(serializeDevImgToken(node));
        return;
      }
      for (const child of node.childNodes || []) {
        walk(child);
      }
    }
    walk(rootEl);
    return parts.join("").replace(/\s+/g, " ").trim();
  }

  function emptyDevCounts() {
    return {
      knight: 0,
      road_building: 0,
      year_of_plenty: 0,
      monopoly: 0,
      victory_point: 0
    };
  }

  function detectPlayedDevKey(text) {
    if (!text) return null;
    if (text.includes("[knight]") || /\b(?:used|played)\s+(?:a\s+)?knight\b/i.test(text)) {
      return "knight";
    }
    if (text.includes("[road_building]") || /\b(?:used|played)\s+(?:a\s+)?road building\b/i.test(text)) {
      return "road_building";
    }
    if (text.includes("[year_of_plenty]") || /\b(?:used|played)\s+(?:a\s+)?year of plenty\b/i.test(text)) {
      return "year_of_plenty";
    }
    if (text.includes("[monopoly]") || /\b(?:used|played)\s+(?:a\s+)?monopoly\b/i.test(text)) {
      return "monopoly";
    }
    if (
      text.includes("[victory_point]") ||
      /\b(?:used|played|revealed)\s+(?:a\s+)?victory point\b/i.test(text)
    ) {
      return "victory_point";
    }
    return null;
  }

  function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  class DevCardTracker {
    constructor() {
      this.reset();
    }

    reset() {
      this.players = new Map();
      this.seenDomIndices = new Set();
      this.seenWsKeys = new Set();
      this.domTotal = emptyDevCounts();
      this.wsTotal = emptyDevCounts();
      this.domByPlayer = new Map();
      this.wsByPlayer = new Map();
    }

    ensurePlayer(name, color = null, isLocal = false, isBot = false) {
      if (!name) return null;
      const clean = String(name).trim();
      if (!clean) return null;
      let p = this.players.get(clean);
      if (!p) {
        p = {
          name: clean,
          color: normalizeColor(color) || "#94a3b8",
          isLocal: Boolean(isLocal),
          isBot: Boolean(isBot),
          order: this.players.size
        };
        this.players.set(clean, p);
      } else {
        if (color) p.color = normalizeColor(color) || p.color;
        if (isLocal) p.isLocal = true;
        if (typeof isBot === "boolean") p.isBot = isBot;
      }
      return p;
    }

    updateFromRoster(roster) {
      if (!Array.isArray(roster)) return;
      for (const entry of roster) {
        if (!entry || !entry.name) continue;
        this.ensurePlayer(
          entry.name,
          entry.color,
          Boolean(entry.isLocal),
          Boolean(entry.isBot)
        );
      }
    }

    matchPlayerPrefix(text) {
      const trimmed = String(text || "").trim();
      const sortedNames = [...this.players.keys()].sort((a, b) => b.length - a.length);
      for (const name of sortedNames) {
        if (new RegExp(`^${escapeRegExp(name)}\\b`, "i").test(trimmed)) {
          return name;
        }
      }
      const fallback = trimmed.match(/^(.+?)\s+(?:used|played|revealed)\b/i);
      return fallback ? fallback[1].trim() : null;
    }

    processDomLogEntry({ index, text }) {
      if (!text) return false;
      const idxKey = index !== undefined && index !== null ? String(index) : null;
      if (idxKey !== null) {
        if (this.seenDomIndices.has(idxKey)) return false;
        this.seenDomIndices.add(idxKey);
      }

      const devKey = detectPlayedDevKey(text);
      if (!devKey) return false;

      this.domTotal[devKey] += 1;
      const playerName = this.matchPlayerPrefix(text);
      if (playerName) {
        if (!this.domByPlayer.has(playerName)) {
          this.domByPlayer.set(playerName, emptyDevCounts());
        }
        this.domByPlayer.get(playerName)[devKey] += 1;
      }
      return true;
    }

    recordWsDevPlay(playerName, devKey, eventKey) {
      if (!Object.prototype.hasOwnProperty.call(DEV_DECK_TOTALS, devKey)) return false;
      if (eventKey !== undefined && eventKey !== null) {
        const k = String(eventKey);
        if (this.seenWsKeys.has(k)) return false;
        this.seenWsKeys.add(k);
      }
      this.wsTotal[devKey] += 1;
      if (playerName) {
        const clean = String(playerName).trim();
        if (!this.wsByPlayer.has(clean)) {
          this.wsByPlayer.set(clean, emptyDevCounts());
        }
        this.wsByPlayer.get(clean)[devKey] += 1;
      }
      return true;
    }

    getSnapshot() {
      const playerKeys = new Set([
        ...this.players.keys(),
        ...this.domByPlayer.keys(),
        ...this.wsByPlayer.keys()
      ]);

      const sumByPlayer = emptyDevCounts();
      let sumDomByPlayer = emptyDevCounts();
      let sumWsByPlayer = emptyDevCounts();

      const perPlayerPlayed = new Map();
      for (const name of playerKeys) {
        const domP = this.domByPlayer.get(name) || emptyDevCounts();
        const wsP = this.wsByPlayer.get(name) || emptyDevCounts();
        const combined = emptyDevCounts();
        for (const meta of DEV_CARD_LIST) {
          const dVal = domP[meta.key] || 0;
          const wVal = wsP[meta.key] || 0;
          combined[meta.key] = Math.max(dVal, wVal);
          sumByPlayer[meta.key] += combined[meta.key];
          sumDomByPlayer[meta.key] += dVal;
          sumWsByPlayer[meta.key] += wVal;
        }
        perPlayerPlayed.set(name, combined);
      }

      const playedDev = emptyDevCounts();
      const remainingDev = emptyDevCounts();
      let totalPlayed = 0;
      let totalRemaining = 0;
      let totalDeck = 0;

      for (const meta of DEV_CARD_LIST) {
        const unattrDom = Math.max(0, (this.domTotal[meta.key] || 0) - sumDomByPlayer[meta.key]);
        const unattrWs = Math.max(0, (this.wsTotal[meta.key] || 0) - sumWsByPlayer[meta.key]);
        const rawCombined = sumByPlayer[meta.key] + Math.max(unattrDom, unattrWs);
        const combined = Math.max(
          rawCombined,
          this.domTotal[meta.key] || 0,
          this.wsTotal[meta.key] || 0
        );
        const clampedPlayed = Math.min(meta.deckTotal, Math.max(0, combined));
        const rem = Math.max(0, meta.deckTotal - clampedPlayed);
        playedDev[meta.key] = clampedPlayed;
        remainingDev[meta.key] = rem;
        totalPlayed += clampedPlayed;
        totalRemaining += rem;
        totalDeck += meta.deckTotal;
      }

      const players = [...this.players.values()]
        .sort((a, b) => a.order - b.order)
        .map((p) => ({
          name: p.name,
          color: p.color,
          isLocal: p.isLocal,
          isBot: p.isBot,
          playedDev: perPlayerPlayed.get(p.name) || emptyDevCounts()
        }));

      return {
        players,
        playedDev,
        remainingDev,
        totalPlayed,
        totalRemaining,
        totalDeck
      };
    }
  }

  const exported = {
    COLOR_MAP,
    DEV_DECK_TOTALS,
    DEV_CARD_LIST,
    RANK_DIVISIONS,
    RANK_SUBDIVISIONS,
    parseRanked4PResponse,
    serializeLogElement,
    DevCardTracker
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  } else {
    globalThis.ColonistMatchTracker = exported;
  }
})();
