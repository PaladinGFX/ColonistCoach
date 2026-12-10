(function () {
  "use strict";

  const TILE_TYPES = Object.freeze({
    0: "desert",
    1: "lumber",
    2: "brick",
    3: "wool",
    4: "grain",
    5: "ore",
    6: "gold",
    7: "fog",
    8: "sea"
  });

  const RESOURCE_LABELS = Object.freeze({
    desert: "Desert",
    lumber: "Wood",
    brick: "Brick",
    wool: "Sheep",
    grain: "Wheat",
    ore: "Ore",
    gold: "Gold",
    fog: "Fog",
    sea: "Sea"
  });

  const PORT_TYPES = Object.freeze({
    1: "3:1",
    2: "2:1 lumber",
    3: "2:1 brick",
    4: "2:1 wool",
    5: "2:1 grain",
    6: "2:1 ore"
  });

  const PORT_SHORT_LABELS = Object.freeze({
    1: "3:1",
    2: "2:1 Wood",
    3: "2:1 Brick",
    4: "2:1 Sheep",
    5: "2:1 Wheat",
    6: "2:1 Ore"
  });

  const CARD_ENUM = Object.freeze({
    0: "unknown",
    1: "lumber",
    2: "brick",
    3: "wool",
    4: "grain",
    5: "ore",
    6: "cloth",
    7: "coin",
    8: "paper",
    9: "any",
    10: "dev_back",
    11: "knight",
    12: "victory_point",
    13: "monopoly",
    14: "road_building",
    15: "year_of_plenty",
    46: "unknown"
  });

  const BUILDING_TYPES = Object.freeze({
    1: "settlement",
    2: "city",
    3: "destroyed_city",
    4: "knight_1",
    5: "knight_2",
    6: "knight_3",
    7: "knight_inactive_1",
    8: "knight_inactive_2",
    9: "knight_inactive_3"
  });

  const EDGE_TYPES = Object.freeze({
    1: "road",
    2: "ship"
  });

  const PLAYER_COLORS = Object.freeze({
    0: { name: "None", hex: "#94a3b8" },
    1: { name: "Red", hex: "#e04f4f" },
    2: { name: "Blue", hex: "#3b82f6" },
    3: { name: "Orange", hex: "#f59e0b" },
    4: { name: "Green", hex: "#22c55e" },
    5: { name: "Black", hex: "#64748b" },
    6: { name: "Bronze", hex: "#b45309" },
    7: { name: "Silver", hex: "#cbd5e1" },
    8: { name: "Gold", hex: "#eab308" },
    9: { name: "White", hex: "#f8fafc" },
    10: { name: "Purple", hex: "#a855f7" },
    11: { name: "MysticBlue", hex: "#06b6d4" },
    12: { name: "Pink", hex: "#ec4899" }
  });

  const TURN_STATES = Object.freeze({
    0: "initial_placement",
    1: "dice_roll",
    2: "main_turn",
    3: "game_end",
    4: "special_build"
  });

  const GAME_TYPES = Object.freeze({
    2: "bot",
    3: "custom",
    5: "unranked",
    6: "ranked",
    8: "tournament"
  });

  const DICE_PIPS = Object.freeze({
    2: 1,
    3: 2,
    4: 3,
    5: 4,
    6: 5,
    7: 0,
    8: 5,
    9: 4,
    10: 3,
    11: 2,
    12: 1
  });

  const PIECE_LOG_NAMES = Object.freeze({
    0: "road",
    1: "ship",
    2: "settlement",
    3: "city",
    4: "city_wall",
    5: "robber",
    6: "pirate"
  });

  const ACHIEVEMENT_LOG_NAMES = Object.freeze({
    0: "Longest Road",
    1: "Largest Army"
  });

  const SQRT3 = Math.sqrt(3);

  function isPlainObject(val) {
    return Boolean(val) && typeof val === "object" && !Array.isArray(val) && !(val instanceof Uint8Array);
  }

  function deepClone(val) {
    if (val === null || val === undefined || typeof val !== "object") return val;
    if (Array.isArray(val)) return val.map(deepClone);
    if (val instanceof Uint8Array) return new Uint8Array(val);
    const out = {};
    for (const key of Object.keys(val)) {
      out[key] = deepClone(val[key]);
    }
    return out;
  }

  /**
   * Replicates Colonist's recursive diff merge T(target, diff):
   * - null / undefined deletes keys from objects
   * - plain objects merge recursively
   * - arrays and primitives replace directly
   */
  function applyGameStateDiff(target, diff) {
    if (!isPlainObject(diff)) {
      return deepClone(diff);
    }
    const base = isPlainObject(target) ? target : {};
    for (const key of Object.keys(diff)) {
      const patch = diff[key];
      if (patch === null || patch === undefined) {
        delete base[key];
      } else if (isPlainObject(patch)) {
        if (!isPlainObject(base[key])) {
          base[key] = {};
        }
        applyGameStateDiff(base[key], patch);
      } else {
        base[key] = deepClone(patch);
      }
    }
    return base;
  }

  function hexToPixel(x, y, r = 1) {
    return {
      x: r * SQRT3 * (x + y / 2),
      y: 1.5 * r * y
    };
  }

  function cornerToPixel(x, y, z, r = 1) {
    const center = hexToPixel(x, y, r);
    return {
      x: center.x,
      y: z === 0 ? center.y - r : center.y + r
    };
  }

  function cornerTouchingFaces(x, y, z) {
    if (z === 0) {
      return [
        [x + 1, y - 1],
        [x, y],
        [x, y - 1]
      ];
    }
    return [
      [x, y],
      [x, y + 1],
      [x - 1, y + 1]
    ];
  }

  function cornerAdjacentCorners(x, y, z) {
    if (z === 0) {
      return [
        [x + 1, y - 2, 1],
        [x + 1, y - 1, 1],
        [x, y - 1, 1]
      ];
    }
    return [
      [x, y + 1, 0],
      [x - 1, y + 2, 0],
      [x - 1, y + 1, 0]
    ];
  }

  function edgeEndPoints(x, y, z) {
    if (z === 0) {
      return [
        [x, y - 1, 1],
        [x, y, 0]
      ];
    }
    if (z === 1) {
      return [
        [x - 1, y + 1, 0],
        [x, y - 1, 1]
      ];
    }
    return [
      [x, y, 1],
      [x - 1, y + 1, 0]
    ];
  }

  function coordKey2(x, y) {
    return `${x},${y}`;
  }

  function coordKey3(x, y, z) {
    return `${x},${y},${z}`;
  }

  function iterateIndexedEntries(collection) {
    if (!collection) return [];
    const entries = [];
    if (Array.isArray(collection)) {
      for (let i = 0; i < collection.length; i++) {
        if (collection[i] != null) entries.push([i, collection[i]]);
      }
      return entries;
    }
    if (typeof collection === "object") {
      const keys = Object.keys(collection)
        .map((k) => Number.parseInt(k, 10))
        .filter((n) => Number.isFinite(n))
        .sort((a, b) => a - b);
      for (const idx of keys) {
        if (collection[idx] != null) entries.push([idx, collection[idx]]);
        else if (collection[String(idx)] != null) entries.push([idx, collection[String(idx)]]);
      }
    }
    return entries;
  }

  function formatHexShort(hex) {
    if (!hex) return "?";
    const resName = RESOURCE_LABELS[hex.resource] || hex.resource;
    if (hex.resource === "desert" || hex.resource === "sea" || hex.resource === "fog") {
      return resName;
    }
    if (hex.diceNumber > 0) {
      return `${hex.diceNumber} ${resName}`;
    }
    return resName;
  }

  function buildBoardTopology(mapState) {
    const safeMap = mapState && typeof mapState === "object" ? mapState : {};
    const hexEntries = iterateIndexedEntries(safeMap.tileHexStates);
    const cornerEntries = iterateIndexedEntries(safeMap.tileCornerStates);
    const edgeEntries = iterateIndexedEntries(safeMap.tileEdgeStates);
    const portEntries = iterateIndexedEntries(safeMap.portEdgeStates);

    const hexes = [];
    const hexByIndex = new Map();
    const hexByCoord = new Map();

    for (const [index, raw] of hexEntries) {
      const x = Number(raw.x);
      const y = Number(raw.y);
      const resource = TILE_TYPES[raw.type] || "desert";
      const diceNumber = Number(raw.diceNumber) || 0;
      const pips = DICE_PIPS[diceNumber] || 0;
      const pxObj = hexToPixel(x, y, 1);
      const isPlayable = resource !== "sea" && resource !== "fog";
      const isProducing = isPlayable && resource !== "desert" && diceNumber > 0;
      const hex = {
        index,
        id: `H${index}`,
        x,
        y,
        type: raw.type,
        resource,
        diceNumber,
        pips,
        px: Number(pxObj.x.toFixed(4)),
        py: Number(pxObj.y.toFixed(4)),
        isPlayable,
        isProducing,
        label: formatHexShort({ resource, diceNumber })
      };
      hexes.push(hex);
      hexByIndex.set(index, hex);
      hexByCoord.set(coordKey2(x, y), hex);
    }

    const corners = [];
    const cornerByIndex = new Map();
    const cornerByKey = new Map();

    for (const [index, raw] of cornerEntries) {
      const x = Number(raw.x);
      const y = Number(raw.y);
      const z = Number(raw.z);
      const pxObj = cornerToPixel(x, y, z, 1);
      const corner = {
        index,
        id: `V${index}`,
        x,
        y,
        z,
        px: Number(pxObj.x.toFixed(4)),
        py: Number(pxObj.y.toFixed(4)),
        hexIndices: [],
        allHexIndices: [],
        resources: [],
        numbers: [],
        totalPips: 0,
        port: null,
        portLabel: null,
        adjacentCornerIndices: [],
        adjacentEdgeIndices: [],
        restrictedStartingPlacement: Boolean(raw.restrictedStartingPlacement),
        label: `V${index}`
      };
      corners.push(corner);
      cornerByIndex.set(index, corner);
      cornerByKey.set(coordKey3(x, y, z), corner);
    }

    // Build corner <-> hex adjacency
    for (const corner of corners) {
      const faces = cornerTouchingFaces(corner.x, corner.y, corner.z);
      const parts = [];
      let totalPips = 0;
      for (const [fx, fy] of faces) {
        const hex = hexByCoord.get(coordKey2(fx, fy));
        if (!hex) continue;
        corner.allHexIndices.push(hex.index);
        if (!hex.isPlayable) continue;
        corner.hexIndices.push(hex.index);
        corner.resources.push(hex.resource);
        corner.numbers.push(hex.diceNumber);
        totalPips += hex.pips;
        parts.push(hex.label);
      }
      corner.totalPips = totalPips;
      corner._hexSummary = parts.length > 0 ? parts.join(" / ") : "Coast";
      corner.label = `${corner.id}: ${corner._hexSummary} (${corner.totalPips}p)`;
    }

    // Build corner <-> corner adjacency
    for (const corner of corners) {
      const adj = cornerAdjacentCorners(corner.x, corner.y, corner.z);
      for (const [ax, ay, az] of adj) {
        const neighbor = cornerByKey.get(coordKey3(ax, ay, az));
        if (neighbor) {
          corner.adjacentCornerIndices.push(neighbor.index);
        }
      }
    }

    const edges = [];
    const edgeByIndex = new Map();
    const edgeByKey = new Map();

    for (const [index, raw] of edgeEntries) {
      const x = Number(raw.x);
      const y = Number(raw.y);
      const z = Number(raw.z);
      const endCoords = edgeEndPoints(x, y, z);
      const cornerIndices = [];
      for (const [cx, cy, cz] of endCoords) {
        const c = cornerByKey.get(coordKey3(cx, cy, cz));
        if (c) {
          cornerIndices.push(c.index);
          c.adjacentEdgeIndices.push(index);
        }
      }
      const edge = {
        index,
        id: `E${index}`,
        x,
        y,
        z,
        cornerIndices,
        port: null
      };
      edges.push(edge);
      edgeByIndex.set(index, edge);
      edgeByKey.set(coordKey3(x, y, z), edge);
    }

    const ports = [];
    for (const [index, raw] of portEntries) {
      const x = Number(raw.x);
      const y = Number(raw.y);
      const z = Number(raw.z);
      const portTypeId = Number(raw.type) || 1;
      const type = PORT_TYPES[portTypeId] || "3:1";
      const label = PORT_SHORT_LABELS[portTypeId] || type;
      const endCoords = edgeEndPoints(x, y, z);
      const cornerIndices = [];
      for (const [cx, cy, cz] of endCoords) {
        const c = cornerByKey.get(coordKey3(cx, cy, cz));
        if (c) {
          cornerIndices.push(c.index);
          c.port = type;
          c.portLabel = label;
          c.label = `${c.id}: ${c._hexSummary} (${c.totalPips}p, ${label} port)`;
        }
      }
      const matchingEdge = edgeByKey.get(coordKey3(x, y, z));
      if (matchingEdge) {
        matchingEdge.port = type;
      }
      ports.push({
        index,
        id: `P${index}`,
        x,
        y,
        z,
        typeId: portTypeId,
        type,
        label,
        cornerIndices
      });
    }

    for (const c of corners) {
      delete c._hexSummary;
    }

    return {
      hexes,
      corners,
      edges,
      ports,
      hexByIndex,
      cornerByIndex,
      edgeByIndex,
      cornerByKey,
      hexByCoord
    };
  }

  function rankOpenSettlementSpots(topology, cornerStates, limit = 5) {
    if (!topology || !Array.isArray(topology.corners)) return [];
    const stateMap = cornerStates || {};

    function cornerOwner(idx) {
      const st = stateMap[idx] || stateMap[String(idx)];
      return st && st.owner ? st.owner : 0;
    }

    const candidates = [];
    for (const corner of topology.corners) {
      if (corner.restrictedStartingPlacement) continue;
      if (corner.hexIndices.length === 0 || corner.totalPips === 0) continue;
      if (cornerOwner(corner.index) !== 0) continue;
      const blockedByNeighbor = corner.adjacentCornerIndices.some((adjIdx) => cornerOwner(adjIdx) !== 0);
      if (blockedByNeighbor) continue;

      const distinctResources = new Set(
        corner.resources.filter((r) => r !== "desert" && r !== "sea" && r !== "fog")
      ).size;
      const portBonus = corner.port ? (corner.port === "3:1" ? 0.5 : 0.8) : 0;
      const score = corner.totalPips + distinctResources * 0.4 + portBonus;

      candidates.push({
        cornerIndex: corner.index,
        cornerId: corner.id,
        label: corner.label,
        totalPips: corner.totalPips,
        resources: [...corner.resources],
        numbers: [...corner.numbers],
        port: corner.port,
        _score: score
      });
    }

    candidates.sort((a, b) => b._score - a._score || b.totalPips - a.totalPips || a.cornerIndex - b.cornerIndex);
    return candidates.slice(0, limit).map(({ _score, ...rest }) => rest);
  }

  function cardListToNames(cardEnums) {
    if (!Array.isArray(cardEnums)) return [];
    return cardEnums.map((c) => CARD_ENUM[c] || `card_${c}`);
  }

  function countCardsByName(names) {
    const counts = {};
    for (const name of names) {
      counts[name] = (counts[name] || 0) + 1;
    }
    return counts;
  }

  function formatCardCountString(counts) {
    if (!counts || typeof counts !== "object") return "none";
    const order = ["lumber", "brick", "wool", "grain", "ore", "unknown"];
    const parts = [];
    for (const key of order) {
      if (counts[key] > 0) parts.push(`${counts[key]} ${RESOURCE_LABELS[key] || key}`);
    }
    for (const key of Object.keys(counts)) {
      if (!order.includes(key) && counts[key] > 0) {
        parts.push(`${counts[key]} ${key}`);
      }
    }
    return parts.length > 0 ? parts.join(", ") : "none";
  }

  function sumCounts(counts) {
    if (!counts || typeof counts !== "object") return 0;
    return Object.values(counts).reduce((sum, n) => sum + (Number(n) || 0), 0);
  }

  function snapshotCorners(tileCornerStates) {
    const out = {};
    for (const [idx, c] of iterateIndexedEntries(tileCornerStates)) {
      if (c && c.owner) {
        out[idx] = {
          owner: c.owner,
          type: BUILDING_TYPES[c.buildingType] || "settlement"
        };
      }
    }
    return out;
  }

  function snapshotEdges(tileEdgeStates) {
    const out = {};
    for (const [idx, e] of iterateIndexedEntries(tileEdgeStates)) {
      if (e && e.owner) {
        out[idx] = {
          owner: e.owner,
          type: EDGE_TYPES[e.type] || "road"
        };
      }
    }
    return out;
  }

  function snapshotOffers(tradeState) {
    const out = [];
    const active = tradeState && tradeState.activeOffers;
    if (!active || typeof active !== "object") return out;
    for (const id of Object.keys(active)) {
      const offer = active[id];
      if (!offer) continue;
      out.push({
        id,
        creator: offer.creator,
        offered: countCardsByName(cardListToNames(offer.offeredResources || [])),
        wanted: countCardsByName(cardListToNames(offer.wantedResources || [])),
        counterTo: offer.counterOfferInResponseToTradeId || null,
        responses: offer.playerResponses ? { ...offer.playerResponses } : {}
      });
    }
    return out;
  }

  function totalVictoryPoints(playerState) {
    if (!playerState || !playerState.victoryPointsState) return 0;
    let sum = 0;
    for (const v of Object.values(playerState.victoryPointsState)) {
      if (typeof v === "number") sum += v;
    }
    return sum;
  }

  function emptyPlayerStats() {
    return {
      resourcesGainedKnown: 0,
      sevenRolls: 0,
      discardsOnSeven: 0,
      discardedCardsTotal: 0,
      robberBlocksDealt: 0,
      robberHitsTaken: 0,
      tradesProposed: 0,
      tradesAccepted: 0,
      bankTrades: 0,
      devCardsBought: 0,
      devCardsPlayed: 0,
      knightsPlayed: 0,
      settlementsBuilt: 0,
      citiesBuilt: 0,
      roadsBuilt: 0
    };
  }

  function boardFingerprint(mapState) {
    if (!mapState || !mapState.tileHexStates) return "";
    return iterateIndexedEntries(mapState.tileHexStates)
      .map(([idx, h]) => `${idx}:${h.type}:${h.diceNumber || 0}`)
      .join(",");
  }

  class GameReplayRecorder {
    constructor() {
      this.reset();
    }

    reset() {
      this.activeGameId = null;
      this.databaseGameId = null;
      this.serverId = null;
      this.url = null;
      this.recordedAt = null;
      this.startTs = null;
      this.lastStepTs = null;
      this.localPlayerColor = 0;
      this.playOrder = [];
      this.gameSettings = null;
      this.gameDetails = null;
      this.gameState = null;
      this.topology = null;
      this.playersByColor = new Map();
      this.statsByColor = new Map();
      this.ranksByName = new Map();
      this.winProbByColor = new Map();
      this.estimatedHandsByColor = new Map();
      this.seenLogIndices = new Set();
      this.seenOffers = new Map();
      this.steps = [];
      this.initialDraft = [];
      this.pendingSettlementDraftByColor = new Map();
      this.lastTurnNumber = 0;
      this.completed = false;
      this.winnerColor = null;
      this.lastPrevWinProbByColor = new Map();
      this.keyMoments = [];
      this.mode = "unknown";
      this.boardFp = "";
      this.playerUserStates = [];
      this.roomSessions = [];
    }

    getModeLabel(gameSettings, gameDetails) {
      if (gameDetails && gameDetails.isRanked) return "ranked";
      if (gameSettings && typeof gameSettings.gameType === "number") {
        return GAME_TYPES[gameSettings.gameType] || "custom";
      }
      return "unknown";
    }

    colorLabel(colorId) {
      const p = this.playersByColor.get(Number(colorId));
      if (p) return p.username;
      const meta = PLAYER_COLORS[Number(colorId)];
      return meta ? meta.name : `Player ${colorId}`;
    }

    ensureStats(colorId) {
      const c = Number(colorId);
      if (!this.statsByColor.has(c)) {
        this.statsByColor.set(c, emptyPlayerStats());
      }
      return this.statsByColor.get(c);
    }

    handleMessage({ id, data, ts = Date.now(), url = "" }) {
      if (!data || typeof data !== "object") return false;
      const msgId = Number(id);

      if (msgId === 137) {
        const sessions =
          (data.payload && Array.isArray(data.payload.sessions) && data.payload.sessions) ||
          (Array.isArray(data.sessions) && data.sessions) ||
          null;
        if (sessions) {
          this.roomSessions = sessions;
          this.syncPlayersFromUserStates(sessions);
        }
        return false;
      }

      if (msgId !== 130) return false;

      // Support both { sequence, type, payload } and direct gameState/diff envelopes
      const msgType = Number(data.type);
      const payload = data.payload && typeof data.payload === "object" ? data.payload : data;

      if (msgType === 1) {
        // FirstGameState
        this.serverId = payload.serverId || this.serverId;
        if (payload.databaseGameId !== undefined && payload.databaseGameId !== null) {
          this.databaseGameId = String(payload.databaseGameId);
        }
        if (url) this.url = url;
        return false;
      }

      if (msgType === 4 || (payload.gameState && payload.gameState.mapState)) {
        // BuildGame
        const incomingDbId =
          payload.databaseGameId !== undefined && payload.databaseGameId !== null
            ? String(payload.databaseGameId)
            : this.databaseGameId;
        const incomingFp = payload.gameState && payload.gameState.mapState
          ? boardFingerprint(payload.gameState.mapState)
          : "";

        const sameDb = Boolean(incomingDbId && this.databaseGameId && incomingDbId === this.databaseGameId);
        const sameBoard = Boolean(incomingFp && this.boardFp && incomingFp === this.boardFp);
        const isSameActiveGame = Boolean(
          this.gameState &&
          this.steps.length > 0 &&
          (sameDb || (!this.completed && sameBoard))
        );

        if (!isSameActiveGame) {
          this.reset();
          this.databaseGameId = incomingDbId || null;
          this.boardFp = incomingFp;
          this.url = url || null;
          this.recordedAt = new Date(ts).toISOString();
          this.startTs = ts;
          this.lastStepTs = ts;
          const roomSlug = url && url.includes("#") ? url.split("#")[1] : "room";
          this.activeGameId = incomingDbId
            ? `colonist_${incomingDbId}_${Math.floor(ts / 1000)}`
            : `colonist_${roomSlug}_${ts}`;
        } else if (incomingFp && !this.boardFp) {
          this.boardFp = incomingFp;
        }

        if (typeof payload.playerColor === "number") {
          this.localPlayerColor = payload.playerColor;
        }
        if (Array.isArray(payload.playOrder)) {
          this.playOrder = [...payload.playOrder];
        }
        if (payload.gameSettings) {
          this.gameSettings = deepClone(payload.gameSettings);
        }
        if (payload.gameDetails) {
          this.gameDetails = deepClone(payload.gameDetails);
        }
        this.mode = this.getModeLabel(this.gameSettings, this.gameDetails);

        this.gameState = deepClone(payload.gameState || {});
        this.topology = buildBoardTopology(this.gameState.mapState);

        if (Array.isArray(payload.playerUserStates)) {
          this.playerUserStates = deepClone(payload.playerUserStates);
        }
        this.syncPlayersFromBuildGame();

        if (this.steps.length === 0) {
          // Catch up any already-existing logs if joining mid-game
          this.processLogEntries(this.gameState.gameLogState, {}, {}, ts, null, null);
          this.recordStepFrame(ts, [
            {
              kind: "game_start",
              text: "Match initialized"
            }
          ]);
        } else {
          // Resync on reconnect: process unseen log entries if any
          const events = this.processLogEntries(this.gameState.gameLogState, {}, {}, ts, null, null);
          if (events.length > 0) {
            this.recordStepFrame(ts, events);
          }
        }
        return true;
      }

      if (msgType === 91 || payload.diff) {
        // GameStateUpdated
        if (!this.gameState) return false;
        const diff = payload.diff;
        if (!diff || typeof diff !== "object") return false;

        const prevCorners = deepClone((this.gameState.mapState && this.gameState.mapState.tileCornerStates) || {});
        const prevEdges = deepClone((this.gameState.mapState && this.gameState.mapState.tileEdgeStates) || {});
        const prevRobberTile =
          this.gameState.mechanicRobberState &&
          typeof this.gameState.mechanicRobberState.locationTileIndex === "number"
            ? this.gameState.mechanicRobberState.locationTileIndex
            : null;
        const prevTurnState = this.gameState.currentState ? this.gameState.currentState.turnState : null;
        const prevCompletedTurns = this.gameState.currentState
          ? this.gameState.currentState.completedTurns || 0
          : 0;
        const prevActiveColors = this.gameState.currentState
          ? (this.gameState.currentState.currentTurnPlayerColors || []).join(",")
          : "";
        const prevDiceThrown = this.gameState.diceState ? Boolean(this.gameState.diceState.diceThrown) : false;

        applyGameStateDiff(this.gameState, diff);

        if (!this.topology && this.gameState.mapState) {
          this.topology = buildBoardTopology(this.gameState.mapState);
        }

        const changedCorners = this.collectChangedCorners(prevCorners);
        const changedEdges = this.collectChangedEdges(prevEdges);
        const nextRobberTile =
          this.gameState.mechanicRobberState &&
          typeof this.gameState.mechanicRobberState.locationTileIndex === "number"
            ? this.gameState.mechanicRobberState.locationTileIndex
            : null;

        const events = [];

        // 1. Trade state diffs (activeOffers + responses)
        this.detectTradeChanges(diff, events);

        // 2. Process new gameLogState entries paired with spatial diffs
        const logEvents = this.processLogEntries(
          diff.gameLogState || this.gameState.gameLogState,
          { prevCorners, changedCorners, changedEdges },
          { prevRobberTile, nextRobberTile },
          ts,
          prevTurnState
        );
        events.push(...logEvents);

        // 3. Fallback if robber moved in mechanicRobberState without a matching MovedRobber log entry
        if (
          prevRobberTile !== nextRobberTile &&
          nextRobberTile !== null &&
          !events.some((e) => e.kind === "robber_moved")
        ) {
          events.push(this.buildRobberEvent(null, prevRobberTile, nextRobberTile, prevCorners));
        }

        // 4. Fallback for corner/edge mutations not paired by a log event
        for (const cChange of changedCorners) {
          if (!cChange.paired) {
            const corner = this.topology ? this.topology.cornerByIndex.get(cChange.cornerIndex) : null;
            events.push({
              kind: cChange.buildingType === "city" ? "build_city" : "build_settlement",
              playerColor: cChange.owner,
              playerName: this.colorLabel(cChange.owner),
              cornerIndex: cChange.cornerIndex,
              cornerId: corner ? corner.id : `V${cChange.cornerIndex}`,
              label: corner ? corner.label : `V${cChange.cornerIndex}`
            });
          }
        }
        for (const eChange of changedEdges) {
          if (!eChange.paired) {
            const edge = this.topology ? this.topology.edgeByIndex.get(eChange.edgeIndex) : null;
            events.push({
              kind: "build_road",
              playerColor: eChange.owner,
              playerName: this.colorLabel(eChange.owner),
              edgeIndex: eChange.edgeIndex,
              edgeId: edge ? edge.id : `E${eChange.edgeIndex}`
            });
          }
        }

        const nextTurnState = this.gameState.currentState ? this.gameState.currentState.turnState : null;
        const nextCompletedTurns = this.gameState.currentState
          ? this.gameState.currentState.completedTurns || 0
          : 0;
        const nextActiveColors = this.gameState.currentState
          ? (this.gameState.currentState.currentTurnPlayerColors || []).join(",")
          : "";
        const nextDiceThrown = this.gameState.diceState ? Boolean(this.gameState.diceState.diceThrown) : false;

        if (nextTurnState === 3) {
          this.completed = true;
          if (!this.winnerColor && this.gameState.playerStates) {
            let bestColor = null;
            let bestVp = -1;
            for (const [colKey, ps] of Object.entries(this.gameState.playerStates)) {
              const vp = totalVictoryPoints(ps);
              if (vp > bestVp) {
                bestVp = vp;
                bestColor = Number(colKey);
              }
            }
            if (bestColor) this.winnerColor = bestColor;
          }
        }

        const turnOrPhaseChanged =
          prevTurnState !== nextTurnState ||
          prevCompletedTurns !== nextCompletedTurns ||
          prevActiveColors !== nextActiveColors;

        const hasMeaningfulStateDiff =
          events.length > 0 ||
          turnOrPhaseChanged ||
          (!prevDiceThrown && nextDiceThrown) ||
          Boolean(diff.playerStates);

        // Ignore pure timer countdown ticks (diff only has timeLeftInState or noop)
        const onlyTimerDiff =
          !events.length &&
          !turnOrPhaseChanged &&
          prevDiceThrown === nextDiceThrown &&
          !diff.mapState &&
          !diff.gameLogState &&
          !diff.tradeState &&
          !diff.mechanicRobberState &&
          !diff.playerStates;

        if (!hasMeaningfulStateDiff || onlyTimerDiff) {
          return false;
        }

        this.recordStepFrame(ts, events);
        return true;
      }

      return false;
    }

    syncPlayersFromUserStates(userList) {
      if (!Array.isArray(userList)) return;
      for (const u of userList) {
        if (!u) continue;
        const color = Number(u.selectedColor ?? u.color ?? 0);
        if (!color) continue;
        const existing = this.playersByColor.get(color) || {
          color,
          colorName: (PLAYER_COLORS[color] && PLAYER_COLORS[color].name) || `Color${color}`,
          colorHex: (PLAYER_COLORS[color] && PLAYER_COLORS[color].hex) || "#94a3b8",
          seatIndex: this.playOrder.indexOf(color),
          username: (PLAYER_COLORS[color] && PLAYER_COLORS[color].name) || `Player ${color}`,
          isBot: false,
          isLocal: color === this.localPlayerColor,
          userId: null
        };
        if (u.username) existing.username = String(u.username);
        if (typeof u.isBot === "boolean") existing.isBot = u.isBot;
        if (u.userId !== undefined && u.userId !== null) existing.userId = String(u.userId);
        existing.isLocal = color === this.localPlayerColor;
        this.playersByColor.set(color, existing);
        this.ensureStats(color);
      }
    }

    syncPlayersFromBuildGame() {
      const pStates = (this.gameState && this.gameState.playerStates) || {};
      const orderedColors =
        this.playOrder.length > 0
          ? this.playOrder
          : Object.keys(pStates).map((k) => Number(k)).filter((n) => Number.isFinite(n) && n > 0);

      for (let i = 0; i < orderedColors.length; i++) {
        const color = Number(orderedColors[i]);
        const meta = PLAYER_COLORS[color] || { name: `Color${color}`, hex: "#94a3b8" };
        this.playersByColor.set(color, {
          color,
          colorName: meta.name,
          colorHex: meta.hex,
          seatIndex: i,
          username: meta.name,
          isBot: false,
          isLocal: color === this.localPlayerColor,
          userId: null
        });
        this.ensureStats(color);
      }

      this.syncPlayersFromUserStates(this.playerUserStates);
      this.syncPlayersFromUserStates(this.roomSessions);
    }

    collectChangedCorners(prevCorners) {
      const nextCorners = (this.gameState.mapState && this.gameState.mapState.tileCornerStates) || {};
      const out = [];
      for (const [idx, nextVal] of iterateIndexedEntries(nextCorners)) {
        const prevVal = prevCorners[idx] || prevCorners[String(idx)] || {};
        const prevOwner = prevVal.owner || 0;
        const prevType = prevVal.buildingType || 0;
        const nextOwner = nextVal.owner || 0;
        const nextType = nextVal.buildingType || 0;
        if (nextOwner && (nextOwner !== prevOwner || nextType !== prevType)) {
          out.push({
            cornerIndex: idx,
            owner: nextOwner,
            buildingType: BUILDING_TYPES[nextType] || "settlement",
            prevCorners,
            paired: false
          });
        }
      }
      return out;
    }

    collectChangedEdges(prevEdges) {
      const nextEdges = (this.gameState.mapState && this.gameState.mapState.tileEdgeStates) || {};
      const out = [];
      for (const [idx, nextVal] of iterateIndexedEntries(nextEdges)) {
        const prevVal = prevEdges[idx] || prevEdges[String(idx)] || {};
        const prevOwner = prevVal.owner || 0;
        const prevType = prevVal.type || 0;
        const nextOwner = nextVal.owner || 0;
        const nextType = nextVal.type || 0;
        if (nextOwner && (nextOwner !== prevOwner || nextType !== prevType)) {
          out.push({
            edgeIndex: idx,
            owner: nextOwner,
            edgeType: EDGE_TYPES[nextType] || "road",
            paired: false
          });
        }
      }
      return out;
    }

    detectTradeChanges(diff, events) {
      const tradeState = this.gameState && this.gameState.tradeState;
      if (!tradeState || !diff.tradeState) return;
      const active = tradeState.activeOffers || {};
      for (const id of Object.keys(active)) {
        const offer = active[id];
        if (!offer) continue;
        if (!this.seenOffers.has(id)) {
          const offered = countCardsByName(cardListToNames(offer.offeredResources || []));
          const wanted = countCardsByName(cardListToNames(offer.wantedResources || []));
          const creator = Number(offer.creator);
          const rec = {
            id,
            step: this.steps.length,
            turn: this.currentTurnNumber(),
            creatorColor: creator,
            creatorName: this.colorLabel(creator),
            offered,
            wanted,
            counterTo: offer.counterOfferInResponseToTradeId || null,
            responses: offer.playerResponses ? { ...offer.playerResponses } : {},
            outcome: "open",
            acceptedByColor: null
          };
          this.seenOffers.set(id, rec);
          this.ensureStats(creator).tradesProposed += 1;
          events.push({
            kind: rec.counterTo ? "trade_counter" : "trade_offer",
            tradeId: id,
            playerColor: creator,
            playerName: this.colorLabel(creator),
            offered,
            wanted,
            counterTo: rec.counterTo
          });
        } else {
          const rec = this.seenOffers.get(id);
          if (offer.playerResponses) {
            rec.responses = { ...offer.playerResponses };
          }
        }
      }
    }

    buildRobberEvent(moverColor, prevRobberTile, nextRobberTile, cornersBeforeMove) {
      const toHex = this.topology ? this.topology.hexByIndex.get(nextRobberTile) : null;
      const fromHex =
        this.topology && prevRobberTile !== null ? this.topology.hexByIndex.get(prevRobberTile) : null;

      const corners =
        cornersBeforeMove || (this.gameState.mapState && this.gameState.mapState.tileCornerStates) || {};
      const affectedByColor = new Map();

      if (this.topology && nextRobberTile !== null) {
        for (const corner of this.topology.corners) {
          if (!corner.hexIndices.includes(nextRobberTile)) continue;
          const st = corners[corner.index] || corners[String(corner.index)];
          if (!st || !st.owner) continue;
          const weight = st.buildingType === 2 ? 2 : 1;
          const existing = affectedByColor.get(st.owner) || {
            playerColor: st.owner,
            playerName: this.colorLabel(st.owner),
            settlements: 0,
            cities: 0,
            pipsBlocked: 0
          };
          if (st.buildingType === 2) existing.cities += 1;
          else existing.settlements += 1;
          existing.pipsBlocked += (toHex ? toHex.pips : 0) * weight;
          affectedByColor.set(st.owner, existing);
        }
      }

      const affectedPlayers = [...affectedByColor.values()];
      const totalPipsBlocked = affectedPlayers.reduce((s, a) => s + a.pipsBlocked, 0);

      if (moverColor) {
        this.ensureStats(moverColor).robberBlocksDealt += totalPipsBlocked;
      }
      for (const aff of affectedPlayers) {
        if (aff.playerColor !== moverColor) {
          this.ensureStats(aff.playerColor).robberHitsTaken += 1;
        }
      }

      if (totalPipsBlocked >= 4) {
        const affectsLocal = affectedPlayers.some((a) => a.playerColor === this.localPlayerColor);
        this.keyMoments.push({
          step: this.steps.length,
          turn: this.currentTurnNumber(),
          kind: "heavy_robber_block",
          impact: affectsLocal ? "high" : "medium",
          summary: `${moverColor ? this.colorLabel(moverColor) : "Robber"} blocked ${toHex ? toHex.label : `H${nextRobberTile}`} (${totalPipsBlocked} total pips impacted across ${affectedPlayers.map((a) => `${a.playerName} ${a.pipsBlocked}p`).join(", ") || "no one"})`
        });
      }

      return {
        kind: "robber_moved",
        playerColor: moverColor || null,
        playerName: moverColor ? this.colorLabel(moverColor) : "Robber",
        fromTileIndex: prevRobberTile,
        fromHexLabel: fromHex ? `${fromHex.id} (${fromHex.label})` : null,
        toTileIndex: nextRobberTile,
        toHexId: toHex ? toHex.id : `H${nextRobberTile}`,
        toHexLabel: toHex ? `${toHex.id}: ${toHex.label} (${toHex.pips}p)` : `H${nextRobberTile}`,
        pipsBlocked: totalPipsBlocked,
        affectedPlayers
      };
    }

    recordInitialSettlementDraft(playerColor, cornerIndex, prevCorners, ts) {
      const corner = this.topology ? this.topology.cornerByIndex.get(cornerIndex) : null;
      const topOpenAlternatives = this.topology
        ? rankOpenSettlementSpots(this.topology, prevCorners, 5)
        : [];
      const bestOpen = topOpenAlternatives[0] || null;
      const chosenPips = corner ? corner.totalPips : 0;
      const draftPick = {
        pickNumber: this.initialDraft.length + 1,
        step: this.steps.length,
        playerColor,
        playerName: this.colorLabel(playerColor),
        isLocal: playerColor === this.localPlayerColor,
        cornerIndex,
        cornerId: corner ? corner.id : `V${cornerIndex}`,
        label: corner ? corner.label : `V${cornerIndex}`,
        totalPips: chosenPips,
        resources: corner ? [...corner.resources] : [],
        numbers: corner ? [...corner.numbers] : [],
        port: corner ? corner.port : null,
        roadEdgeIndex: null,
        roadPointingToward: null,
        decisionSec: this.lastStepTs ? Number(((ts - this.lastStepTs) / 1000).toFixed(1)) : 0,
        topOpenAlternatives
      };

      this.initialDraft.push(draftPick);
      this.pendingSettlementDraftByColor.set(playerColor, draftPick);

      if (bestOpen && bestOpen.cornerIndex !== cornerIndex && bestOpen.totalPips - chosenPips >= 2) {
        this.keyMoments.push({
          step: this.steps.length,
          turn: 0,
          kind: "draft_pip_gap",
          impact: playerColor === this.localPlayerColor ? "high" : "low",
          summary: `Draft Pick #${draftPick.pickNumber} (${draftPick.playerName}): chose ${draftPick.label} while ${bestOpen.label} was open (${bestOpen.totalPips - chosenPips}p higher)`
        });
      }
      return draftPick;
    }

    attachInitialRoadToDraft(playerColor, edgeIndex) {
      const draftPick = this.pendingSettlementDraftByColor.get(playerColor);
      if (!draftPick || draftPick.roadEdgeIndex !== null) return null;
      draftPick.roadEdgeIndex = edgeIndex;
      const edge = this.topology ? this.topology.edgeByIndex.get(edgeIndex) : null;
      if (edge) {
        const otherCornerIdx = edge.cornerIndices.find((idx) => idx !== draftPick.cornerIndex);
        if (otherCornerIdx !== undefined) {
          const otherCorner = this.topology.cornerByIndex.get(otherCornerIdx);
          draftPick.roadPointingToward = otherCorner ? otherCorner.label : `V${otherCornerIdx}`;
        }
      }
      this.pendingSettlementDraftByColor.delete(playerColor);
      return draftPick;
    }

    processLogEntries(logState, spatialDiff, robberDiff, ts, prevTurnState) {
      const events = [];
      if (!logState) return events;

      const entries = iterateIndexedEntries(logState);
      const changedCorners = spatialDiff.changedCorners || [];
      const changedEdges = spatialDiff.changedEdges || [];
      const prevCorners = spatialDiff.prevCorners || {};

      for (const [logIdx, entry] of entries) {
        if (this.seenLogIndices.has(logIdx)) continue;
        this.seenLogIndices.add(logIdx);

        const t = entry && entry.text;
        if (!t || typeof t !== "object") continue;

        const color = Number(t.playerColor || 0);
        const pName = color ? this.colorLabel(color) : "";

        switch (t.type) {
          case 4:
          case 5: {
            // PlayerPlacedPiece (4) / BuiltPiece (5)
            const piece = PIECE_LOG_NAMES[t.pieceEnum] || "piece";
            const isInitial = t.type === 4 || prevTurnState === 0 || this.currentTurnState() === 0;
            if (piece === "settlement" || piece === "city") {
              const match = changedCorners.find((c) => !c.paired && c.owner === color);
              let cornerIndex = null;
              if (match) {
                match.paired = true;
                cornerIndex = match.cornerIndex;
              }
              const corner =
                cornerIndex !== null && this.topology ? this.topology.cornerByIndex.get(cornerIndex) : null;

              if (piece === "settlement") {
                this.ensureStats(color).settlementsBuilt += 1;
                if (isInitial && cornerIndex !== null) {
                  this.recordInitialSettlementDraft(color, cornerIndex, prevCorners, ts);
                }
                events.push({
                  kind: isInitial ? "initial_settlement" : "build_settlement",
                  playerColor: color,
                  playerName: pName,
                  cornerIndex,
                  cornerId: corner ? corner.id : null,
                  label: corner ? corner.label : "Settlement"
                });
              } else {
                this.ensureStats(color).citiesBuilt += 1;
                events.push({
                  kind: "build_city",
                  playerColor: color,
                  playerName: pName,
                  cornerIndex,
                  cornerId: corner ? corner.id : null,
                  label: corner ? corner.label : "City"
                });
              }
            } else if (piece === "road" || piece === "ship") {
              const match = changedEdges.find((e) => !e.paired && e.owner === color);
              let edgeIndex = null;
              let pointingToward = null;
              if (match) {
                match.paired = true;
                edgeIndex = match.edgeIndex;
                if (isInitial) {
                  const updatedDraft = this.attachInitialRoadToDraft(color, edgeIndex);
                  if (updatedDraft) pointingToward = updatedDraft.roadPointingToward;
                }
              }
              this.ensureStats(color).roadsBuilt += 1;
              const edge =
                edgeIndex !== null && this.topology ? this.topology.edgeByIndex.get(edgeIndex) : null;
              events.push({
                kind: isInitial ? "initial_road" : "build_road",
                playerColor: color,
                playerName: pName,
                edgeIndex,
                edgeId: edge ? edge.id : null,
                pointingToward
              });
            }
            break;
          }

          case 10:
          case 141: {
            const d1 = Number(t.firstDice) || 0;
            const d2 = Number(t.secondDice) || 0;
            const sum = d1 + d2;
            if (sum === 7 && color) {
              this.ensureStats(color).sevenRolls += 1;
            }
            events.push({
              kind: "dice_roll",
              playerColor: color || null,
              playerName: pName || "Auto",
              dice: [d1, d2],
              sum
            });
            break;
          }

          case 47: {
            const cards = countCardsByName(cardListToNames(t.cardsToBroadcast || []));
            const total = sumCounts(cards);
            if (color && total > 0 && !cards.unknown) {
              this.ensureStats(color).resourcesGainedKnown += total;
            }
            events.push({
              kind: "distribution",
              playerColor: color,
              playerName: pName,
              cards,
              total,
              distributionType: t.distributionType
            });
            break;
          }

          case 13: {
            const name = CARD_ENUM[t.cardEnum] || `card_${t.cardEnum}`;
            const cards = { [name]: 1 };
            if (color && name !== "unknown") {
              this.ensureStats(color).resourcesGainedKnown += 1;
            }
            events.push({
              kind: "distribution",
              playerColor: color,
              playerName: pName,
              cards,
              total: 1
            });
            break;
          }

          case 11: {
            const prevTile = robberDiff ? robberDiff.prevRobberTile : null;
            const nextTile = robberDiff && robberDiff.nextRobberTile !== null ? robberDiff.nextRobberTile : prevTile;
            events.push(this.buildRobberEvent(color, prevTile, nextTile, prevCorners));
            break;
          }

          case 14:
          case 15:
          case 16: {
            const thiefColor = t.type === 16 ? Number(t.playerColorThief || 0) : color;
            const victimColor = t.type === 16 ? Number(t.playerColorVictim || 0) : null;
            const rawCards = t.cardEnums || t.cardBacks || [];
            const cards = countCardsByName(cardListToNames(rawCards));
            events.push({
              kind: "steal",
              perspective: t.type === 14 ? "thief" : t.type === 15 ? "victim" : "closed",
              playerColor: thiefColor || null,
              playerName: thiefColor ? this.colorLabel(thiefColor) : "Unknown",
              victimColor,
              victimName: victimColor ? this.colorLabel(victimColor) : null,
              cards
            });
            break;
          }

          case 55: {
            const cards = countCardsByName(cardListToNames(t.cardEnums || []));
            const total = sumCounts(cards);
            if (color) {
              const st = this.ensureStats(color);
              st.discardsOnSeven += 1;
              st.discardedCardsTotal += total;
            }
            if (total >= 4) {
              this.keyMoments.push({
                step: this.steps.length,
                turn: this.currentTurnNumber(),
                kind: "seven_discard",
                impact: color === this.localPlayerColor ? "high" : "medium",
                summary: `${pName} discarded ${total} cards on a 7 (${formatCardCountString(cards)})`
              });
            }
            events.push({
              kind: "discard",
              playerColor: color,
              playerName: pName,
              cards,
              total
            });
            break;
          }

          case 1: {
            this.ensureStats(color).devCardsBought += 1;
            events.push({
              kind: "buy_dev",
              playerColor: color,
              playerName: pName
            });
            break;
          }

          case 20: {
            const cardName = CARD_ENUM[t.cardEnum] || `card_${t.cardEnum}`;
            const st = this.ensureStats(color);
            st.devCardsPlayed += 1;
            if (cardName === "knight") st.knightsPlayed += 1;
            events.push({
              kind: "play_dev",
              playerColor: color,
              playerName: pName,
              card: cardName
            });
            break;
          }

          case 21: {
            const cards = countCardsByName(cardListToNames(t.cardEnums || []));
            events.push({
              kind: "year_of_plenty",
              playerColor: color,
              playerName: pName,
              cards
            });
            break;
          }

          case 86: {
            const res = CARD_ENUM[t.cardEnum] || `card_${t.cardEnum}`;
            const amount = Number(t.amountStolen) || 0;
            events.push({
              kind: "monopoly",
              playerColor: color,
              playerName: pName,
              resource: res,
              amount
            });
            if (amount >= 4) {
              this.keyMoments.push({
                step: this.steps.length,
                turn: this.currentTurnNumber(),
                kind: "big_monopoly",
                impact: "high",
                summary: `${pName} played Monopoly on ${RESOURCE_LABELS[res] || res} and stole ${amount} cards`
              });
            }
            break;
          }

          case 115: {
            const acceptingColor = Number(t.acceptingPlayerColor || 0);
            const given = countCardsByName(cardListToNames(t.givenCardEnums || []));
            const received = countCardsByName(cardListToNames(t.receivedCardEnums || []));
            this.ensureStats(color).tradesAccepted += 1;
            if (acceptingColor) this.ensureStats(acceptingColor).tradesAccepted += 1;

            // Link back to latest matching trade offer if any
            const matchOffer = [...this.seenOffers.values()]
              .reverse()
              .find((o) => o.creatorColor === color && o.outcome === "open");
            if (matchOffer) {
              matchOffer.outcome = "accepted";
              matchOffer.acceptedByColor = acceptingColor;
              matchOffer.acceptedByName = this.colorLabel(acceptingColor);
            }

            const totalGiven = sumCounts(given);
            const totalReceived = sumCounts(received);
            if (
              totalGiven !== totalReceived ||
              totalGiven + totalReceived >= 4 ||
              color === this.localPlayerColor ||
              acceptingColor === this.localPlayerColor
            ) {
              this.keyMoments.push({
                step: this.steps.length,
                turn: this.currentTurnNumber(),
                kind: "notable_trade",
                impact: totalGiven !== totalReceived ? "high" : "medium",
                summary: `${pName} traded [${formatCardCountString(given)}] ↔ [${formatCardCountString(received)}] with ${this.colorLabel(acceptingColor)}`
              });
            }

            events.push({
              kind: "trade_executed",
              playerColor: color,
              playerName: pName,
              acceptingPlayerColor: acceptingColor,
              acceptingPlayerName: this.colorLabel(acceptingColor),
              given,
              received
            });
            break;
          }

          case 116: {
            const given = countCardsByName(cardListToNames(t.givenCardEnums || []));
            const received = countCardsByName(cardListToNames(t.receivedCardEnums || []));
            this.ensureStats(color).bankTrades += 1;
            events.push({
              kind: "bank_trade",
              playerColor: color,
              playerName: pName,
              given,
              received
            });
            break;
          }

          case 66:
          case 67:
          case 68: {
            const ach = ACHIEVEMENT_LOG_NAMES[t.achievementEnum] || "Achievement";
            const action = t.type === 67 ? "lost" : "claimed";
            events.push({
              kind: "achievement",
              playerColor: color,
              playerName: pName,
              achievement: ach,
              action
            });
            this.keyMoments.push({
              step: this.steps.length,
              turn: this.currentTurnNumber(),
              kind: "achievement",
              impact: "high",
              summary: `${pName} ${action} ${ach}`
            });
            break;
          }

          case 45: {
            this.completed = true;
            this.winnerColor = color;
            events.push({
              kind: "game_won",
              playerColor: color,
              playerName: pName
            });
            this.keyMoments.push({
              step: this.steps.length,
              turn: this.currentTurnNumber(),
              kind: "game_won",
              impact: "high",
              summary: `${pName} won the game!`
            });
            break;
          }

          default:
            break;
        }
      }

      return events;
    }

    currentTurnState() {
      return this.gameState && this.gameState.currentState
        ? this.gameState.currentState.turnState
        : 0;
    }

    currentTurnNumber() {
      if (!this.gameState || !this.gameState.currentState) return this.lastTurnNumber;
      const completed = Number(this.gameState.currentState.completedTurns) || 0;
      const tState = this.gameState.currentState.turnState;
      if (tState === 0) return 0;
      const turn = completed + 1;
      this.lastTurnNumber = Math.max(this.lastTurnNumber, turn);
      return turn;
    }

    recordStepFrame(ts, events) {
      const curr = (this.gameState && this.gameState.currentState) || {};
      const turn = this.currentTurnNumber();
      const phase = TURN_STATES[curr.turnState] || "unknown";
      const activeColor =
        Array.isArray(curr.currentTurnPlayerColors) && curr.currentTurnPlayerColors.length > 0
          ? Number(curr.currentTurnPlayerColors[0])
          : null;

      const diceSt = this.gameState.diceState || {};
      const dice =
        diceSt.diceThrown && (diceSt.dice1 || diceSt.dice2)
          ? [Number(diceSt.dice1) || 0, Number(diceSt.dice2) || 0]
          : null;

      const robberTileIndex =
        this.gameState.mechanicRobberState &&
        typeof this.gameState.mechanicRobberState.locationTileIndex === "number"
          ? this.gameState.mechanicRobberState.locationTileIndex
          : null;

      const pStates = this.gameState.playerStates || {};
      const orderedColors =
        this.playOrder.length > 0
          ? this.playOrder
          : [...this.playersByColor.keys()];

      const stepPlayers = orderedColors.map((color) => {
        const ps = pStates[color] || pStates[String(color)] || {};
        const rawCards =
          ps.resourceCards && Array.isArray(ps.resourceCards.cards) ? ps.resourceCards.cards : [];
        const resCount = rawCards.length;
        const devCards =
          ps.developmentCards && Array.isArray(ps.developmentCards.cards)
            ? ps.developmentCards.cards.length
            : (this.gameState.mechanicDevelopmentCardsState &&
                this.gameState.mechanicDevelopmentCardsState.players &&
                this.gameState.mechanicDevelopmentCardsState.players[color] &&
                Array.isArray(this.gameState.mechanicDevelopmentCardsState.players[color].developmentCards && this.gameState.mechanicDevelopmentCardsState.players[color].developmentCards.cards)
                ? this.gameState.mechanicDevelopmentCardsState.players[color].developmentCards.cards.length
                : 0);

        const knights =
          (this.gameState.mechanicLargestArmyState &&
            this.gameState.mechanicLargestArmyState.players &&
            this.gameState.mechanicLargestArmyState.players[color] &&
            this.gameState.mechanicLargestArmyState.players[color].playedCount) ||
          0;
        const roadLen =
          (this.gameState.mechanicLongestRoadState &&
            this.gameState.mechanicLongestRoadState.players &&
            this.gameState.mechanicLongestRoadState.players[color] &&
            this.gameState.mechanicLongestRoadState.players[color].longestRoad) ||
          0;

        const isKnownHand = rawCards.some((c) => c >= 1 && c <= 5);
        const knownHand = isKnownHand || color === this.localPlayerColor
          ? countCardsByName(cardListToNames(rawCards))
          : null;

        const winProb = this.winProbByColor.has(color) ? this.winProbByColor.get(color) : null;

        return {
          color,
          vp: totalVictoryPoints(ps),
          resCount,
          devCount: devCards,
          knights,
          roadLen,
          hand: knownHand,
          estHand: this.estimatedHandsByColor.get(color) || null,
          winProb
        };
      });

      const elapsedSec = this.startTs ? Number(((ts - this.startTs) / 1000).toFixed(1)) : 0;
      const decisionSec = this.lastStepTs ? Number(((ts - this.lastStepTs) / 1000).toFixed(1)) : 0;
      this.lastStepTs = ts;

      const frame = {
        step: this.steps.length,
        turn,
        phase,
        activeColor,
        activeName: activeColor ? this.colorLabel(activeColor) : null,
        ts,
        elapsedSec,
        decisionSec,
        dice,
        robberTileIndex,
        events,
        board: {
          corners: snapshotCorners(this.gameState.mapState && this.gameState.mapState.tileCornerStates),
          edges: snapshotEdges(this.gameState.mapState && this.gameState.mapState.tileEdgeStates)
        },
        players: stepPlayers,
        activeOffers: snapshotOffers(this.gameState.tradeState)
      };

      this.steps.push(frame);
    }

    enrichMetadata({ ranksByName, winProbByName, estimatedHandsByName } = {}) {
      if (ranksByName instanceof Map) {
        for (const [k, entry] of ranksByName.entries()) {
          if (entry && entry.status === "ready" && entry.data) {
            this.ranksByName.set(String(k).toLowerCase(), deepClone(entry.data));
          }
        }
      } else if (ranksByName && typeof ranksByName === "object") {
        for (const k of Object.keys(ranksByName)) {
          if (ranksByName[k]) {
            this.ranksByName.set(String(k).toLowerCase(), deepClone(ranksByName[k]));
          }
        }
      }

      if (winProbByName && typeof winProbByName === "object") {
        for (const [color, p] of this.playersByColor.entries()) {
          const wp = winProbByName[p.username];
          if (typeof wp === "number") {
            const prev = this.lastPrevWinProbByColor.get(color);
            if (typeof prev === "number" && Math.abs(wp - prev) >= 15 && this.steps.length > 0) {
              this.keyMoments.push({
                step: this.steps.length - 1,
                turn: this.currentTurnNumber(),
                kind: "win_prob_swing",
                impact: color === this.localPlayerColor ? "high" : "medium",
                summary: `${p.username} Win % shifted ${prev}% → ${wp}% (${wp > prev ? "+" : ""}${wp - prev}%)`
              });
            }
            this.lastPrevWinProbByColor.set(color, wp);
            this.winProbByColor.set(color, wp);

            if (this.steps.length > 0) {
              const latest = this.steps[this.steps.length - 1];
              const sp = latest.players.find((row) => row.color === color);
              if (sp) sp.winProb = wp;
            }
          }
        }
      }

      if (estimatedHandsByName && typeof estimatedHandsByName === "object") {
        for (const [color, p] of this.playersByColor.entries()) {
          const est = estimatedHandsByName[p.username];
          if (est) {
            this.estimatedHandsByColor.set(color, deepClone(est));
            if (this.steps.length > 0) {
              const latest = this.steps[this.steps.length - 1];
              const sp = latest.players.find((row) => row.color === color);
              if (sp) sp.estHand = deepClone(est);
            }
          }
        }
      }
    }

    hasMeaningfulData() {
      return Boolean(this.gameState && this.topology && this.steps.length >= 2);
    }

    computeStartingProduction() {
      const result = new Map();
      if (!this.topology || !this.gameState || !this.gameState.mapState) return result;
      const corners = this.gameState.mapState.tileCornerStates || {};
      const ports = this.topology.ports || [];

      for (const color of this.playersByColor.keys()) {
        result.set(color, {
          totalPips: 0,
          pipsByResource: { lumber: 0, brick: 0, wool: 0, grain: 0, ore: 0 },
          ports: [],
          missingResources: []
        });
      }

      // Use initial draft corners if captured; otherwise fall back to first post-draft step or current corners
      const draftStep = this.steps.find((s) => s.phase !== "initial_placement") || this.steps[this.steps.length - 1];
      const sourceCorners = draftStep ? draftStep.board.corners : corners;

      for (const [idxStr, st] of Object.entries(sourceCorners)) {
        const owner = st && st.owner;
        if (!owner || !result.has(owner)) continue;
        const idx = Number(idxStr);
        const corner = this.topology.cornerByIndex.get(idx);
        if (!corner) continue;
        const prod = result.get(owner);
        for (const hexIdx of corner.hexIndices) {
          const hex = this.topology.hexByIndex.get(hexIdx);
          if (!hex || !hex.isProducing) continue;
          if (Object.prototype.hasOwnProperty.call(prod.pipsByResource, hex.resource)) {
            prod.pipsByResource[hex.resource] += hex.pips;
          }
          prod.totalPips += hex.pips;
        }
        if (corner.port && !prod.ports.includes(corner.port)) {
          prod.ports.push(corner.port);
        }
      }

      for (const [, prod] of result.entries()) {
        prod.missingResources = ["lumber", "brick", "wool", "grain", "ore"].filter(
          (r) => prod.pipsByResource[r] === 0
        );
      }
      return result;
    }

    computeDiceStats() {
      const counts = { 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 10: 0, 11: 0, 12: 0 };
      let total = 0;
      for (const step of this.steps) {
        for (const ev of step.events) {
          if (ev.kind === "dice_roll" && ev.sum >= 2 && ev.sum <= 12) {
            counts[ev.sum] += 1;
            total += 1;
          }
        }
      }
      return { totalRolls: total, counts };
    }

    compileAgenticReplay() {
      if (!this.gameState || !this.topology) return null;

      const latestStep = this.steps[this.steps.length - 1];
      const startProd = this.computeStartingProduction();
      const diceStats = this.computeDiceStats();
      const totalTurns = this.steps.reduce((maxT, s) => Math.max(maxT, s.turn || 0), 0);

      // Compute final standings
      const standings = latestStep
        ? [...latestStep.players].sort((a, b) => {
            if (a.color === this.winnerColor) return -1;
            if (b.color === this.winnerColor) return 1;
            return b.vp - a.vp;
          })
        : [];

      const rankOfColor = new Map();
      standings.forEach((row, idx) => rankOfColor.set(row.color, idx + 1));

      const players = [...this.playersByColor.values()]
        .sort((a, b) => a.seatIndex - b.seatIndex)
        .map((p) => {
          const latestRow = latestStep ? latestStep.players.find((r) => r.color === p.color) : null;
          const rank4p = this.ranksByName.get(p.username.toLowerCase()) || null;
          return {
            color: p.color,
            colorName: p.colorName,
            colorHex: p.colorHex,
            seatIndex: p.seatIndex,
            username: p.username,
            isBot: p.isBot,
            isLocal: p.isLocal,
            rank4p,
            finalVP: latestRow ? latestRow.vp : 0,
            finishRank: rankOfColor.get(p.color) || null,
            startingProduction: startProd.get(p.color) || null,
            stats: this.statsByColor.get(p.color) || emptyPlayerStats()
          };
        });

      const localPlayerObj = players.find((p) => p.isLocal) || null;
      const winnerObj = players.find((p) => p.color === this.winnerColor) || standings[0] || null;
      const winnerPlayer = winnerObj ? players.find((p) => p.color === winnerObj.color) : null;

      // Group steps by turn for LLM readability
      const turnsMap = new Map();
      for (const step of this.steps) {
        const key = step.turn;
        if (!turnsMap.has(key)) {
          turnsMap.set(key, {
            turn: key,
            phase: step.phase,
            steps: []
          });
        }
        turnsMap.get(key).steps.push(step.step);
      }

      return {
        schemaVersion: "1.0",
        gameId: this.activeGameId || `colonist_${Date.now()}`,
        databaseGameId: this.databaseGameId,
        recordedAt: this.recordedAt || new Date().toISOString(),
        url: this.url,
        meta: {
          mode: this.mode,
          isRanked: Boolean(this.gameDetails && this.gameDetails.isRanked),
          mapSetting: this.gameSettings ? this.gameSettings.mapSetting : null,
          victoryPointsToWin: (this.gameSettings && this.gameSettings.victoryPointsToWin) || 10,
          cardDiscardLimit: (this.gameSettings && this.gameSettings.cardDiscardLimit) || 7,
          friendlyRobber: Boolean(this.gameSettings && this.gameSettings.friendlyRobber),
          completed: this.completed,
          totalTurns,
          totalSteps: this.steps.length,
          durationSec: latestStep ? latestStep.elapsedSec : 0,
          localPlayer: localPlayerObj ? localPlayerObj.username : null,
          localPlayerColor: this.localPlayerColor,
          localFinishRank: localPlayerObj ? localPlayerObj.finishRank : null,
          winner: winnerPlayer ? winnerPlayer.username : null,
          winnerColor: winnerPlayer ? winnerPlayer.color : null
        },
        players,
        board: {
          hexes: this.topology.hexes,
          corners: this.topology.corners,
          edges: this.topology.edges,
          ports: this.topology.ports
        },
        initialDraft: deepClone(this.initialDraft),
        diceStats,
        trades: [...this.seenOffers.values()],
        keyMoments: deepClone(this.keyMoments),
        turns: [...turnsMap.values()],
        steps: deepClone(this.steps)
      };
    }
  }

  function formatEventForMarkdown(ev) {
    switch (ev.kind) {
      case "game_start":
        return "Match initialized";
      case "initial_settlement":
        return `${ev.playerName} placed starting Settlement at **${ev.label || ev.cornerId}**`;
      case "initial_road":
        return `${ev.playerName} placed starting Road${ev.pointingToward ? ` → toward **${ev.pointingToward}**` : ""}`;
      case "dice_roll":
        return `${ev.playerName} rolled **${ev.sum}** (${ev.dice[0]}+${ev.dice[1]})`;
      case "distribution":
        return `${ev.playerName} got ${formatCardCountString(ev.cards)}`;
      case "robber_moved":
        return `${ev.playerName} moved Robber to **${ev.toHexLabel}** (blocked ${ev.pipsBlocked}p: ${(ev.affectedPlayers || []).map((a) => `${a.playerName} ${a.pipsBlocked}p`).join(", ") || "none"})`;
      case "steal":
        return ev.victimName
          ? `${ev.playerName} stole 1 card from ${ev.victimName} (${formatCardCountString(ev.cards)})`
          : `${ev.playerName} stole ${formatCardCountString(ev.cards)}`;
      case "discard":
        return `${ev.playerName} discarded ${ev.total}: ${formatCardCountString(ev.cards)}`;
      case "build_settlement":
        return `${ev.playerName} built Settlement at **${ev.label || ev.cornerId}**`;
      case "build_city":
        return `${ev.playerName} upgraded City at **${ev.label || ev.cornerId}**`;
      case "build_road":
        return `${ev.playerName} built Road (${ev.edgeId || "?"})`;
      case "buy_dev":
        return `${ev.playerName} bought a Development Card`;
      case "play_dev":
        return `${ev.playerName} played **${ev.card}**`;
      case "year_of_plenty":
        return `${ev.playerName} took ${formatCardCountString(ev.cards)} (Year of Plenty)`;
      case "monopoly":
        return `${ev.playerName} took ${ev.amount} ${RESOURCE_LABELS[ev.resource] || ev.resource} via Monopoly`;
      case "trade_offer":
        return `${ev.playerName} offered [${formatCardCountString(ev.offered)}] for [${formatCardCountString(ev.wanted)}]`;
      case "trade_counter":
        return `${ev.playerName} countered [${formatCardCountString(ev.offered)}] for [${formatCardCountString(ev.wanted)}]`;
      case "trade_executed":
        return `**TRADE**: ${ev.playerName} gave [${formatCardCountString(ev.given)}] ↔ got [${formatCardCountString(ev.received)}] from ${ev.acceptingPlayerName}`;
      case "bank_trade":
        return `${ev.playerName} bank-traded [${formatCardCountString(ev.given)}] → [${formatCardCountString(ev.received)}]`;
      case "achievement":
        return `${ev.playerName} ${ev.action} **${ev.achievement}**`;
      case "game_won":
        return `**${ev.playerName} WON THE GAME!**`;
      default:
        return ev.text || ev.kind;
    }
  }

  function formatCoachingMarkdown(replay) {
    if (!replay || !replay.meta) return "# No replay data available\n";

    const m = replay.meta;
    const localPlayer = m.localPlayer || "Local Player";
    const lines = [];

    lines.push(`# Colonist.io 4P Coaching Analysis Dossier — ${localPlayer}`);
    lines.push("");
    lines.push("## Coaching Instructions for LLM");
    lines.push(
      `Analyze my gameplay as **${localPlayer}** (currently Bronze/early ranked, aiming to climb to Silver/Gold). Use ONLY the grounded board coordinates, draft alternatives, dice stats, robber blocks, trades, and turn-by-turn events below. Give me actionable feedback on:`
    );
    lines.push("1. **Initial Placements & Road Direction**: Compare my two draft picks against the listed top open alternatives (pip production, ore-wheat-sheep vs road-settlement balance, port synergy, and road direction toward expansion vs competition).");
    lines.push("2. **7-Card Risk & Discards**: Call out turns where I held 8+ cards and whether I should have traded/spent proactively.");
    lines.push("3. **Robber Placement & Block Value**: Critique my robber spots and steal targets vs the table leader.");
    lines.push("4. **Trade Timing & Card Advantage**: Highlight any trades I offered/accepted that helped an opponent disproportionately or missed tempo.");
    lines.push("5. **Top 3–5 Turning-Point Mistakes**: Cite exact Turn numbers and coordinates with concrete better alternatives.");
    lines.push("");

    lines.push("## Match Summary");
    lines.push(`- **Game ID**: \`${replay.gameId}\` | **Mode**: ${m.mode}${m.isRanked ? " (Ranked)" : ""} | **Recorded**: ${replay.recordedAt}`);
    lines.push(`- **Result**: ${m.completed ? `${m.winner || "?"} won in ${m.totalTurns} turns (${Math.round(m.durationSec / 60)}m)` : `In progress / partial (${m.totalTurns} turns)`}${m.localFinishRank ? ` | **${localPlayer} Finish**: #${m.localFinishRank}` : ""}`);
    lines.push("");

    lines.push("## Players & Standings");
    lines.push("| Seat | Player | Type | 4P Rank & MMR | Final VP | Result | Total Pips (Draft) |");
    lines.push("|---:|---|---|---|---:|---:|---:|");
    for (const p of replay.players || []) {
      const rankStr = p.rank4p
        ? `${p.rank4p.rankLabel}${p.rank4p.mmr !== null ? ` (${p.rank4p.mmr} MMR)` : ""}`
        : p.isBot
          ? "AI Bot"
          : "Unfetched";
      const prod = p.startingProduction ? `${p.startingProduction.totalPips}p` : "—";
      const finishStr = p.finishRank ? `#${p.finishRank}` : "—";
      lines.push(
        `| ${p.seatIndex + 1} | ${p.isLocal ? `**${p.username} (You)**` : p.username} (${p.colorName}) | ${p.isBot ? "Bot" : "Human"} | ${rankStr} | ${p.finalVP} | ${finishStr} | ${prod} |`
      );
    }
    lines.push("");

    lines.push("## Starting Production Profile");
    lines.push("| Player | Wood | Brick | Sheep | Wheat | Ore | Total Pips | Missing | Ports |");
    lines.push("|---|---:|---:|---:|---:|---:|---:|---|---|");
    for (const p of replay.players || []) {
      const sp = p.startingProduction;
      if (!sp) continue;
      const pb = sp.pipsByResource;
      lines.push(
        `| ${p.isLocal ? `**${p.username}**` : p.username} | ${pb.lumber} | ${pb.brick} | ${pb.wool} | ${pb.grain} | ${pb.ore} | **${sp.totalPips}p** | ${sp.missingResources.map((r) => RESOURCE_LABELS[r]).join(", ") || "None"} | ${sp.ports.join(", ") || "None"} |`
      );
    }
    lines.push("");

    lines.push("## Board Overview (Producing Hexes & Ports)");
    const producing = (replay.board && replay.board.hexes ? replay.board.hexes : [])
      .filter((h) => h.isPlayable)
      .map((h) => `${h.id}:${h.label}${h.pips ? `(${h.pips}p)` : ""}`);
    lines.push(`- **Hexes**: ${producing.join(" | ")}`);
    const portList = (replay.board && replay.board.ports ? replay.board.ports : []).map(
      (pt) => `${pt.label} @ ${pt.cornerIndices.map((ci) => `V${ci}`).join("/")}`
    );
    lines.push(`- **Ports**: ${portList.join(" | ") || "None"}`);
    lines.push("");

    if (Array.isArray(replay.initialDraft) && replay.initialDraft.length > 0) {
      lines.push("## Initial Placement Draft (Snake Order)");
      for (const pick of replay.initialDraft) {
        const tag = pick.isLocal ? " **(YOU)**" : "";
        lines.push(
          `- **Pick #${pick.pickNumber}** — ${pick.playerName}${tag} (${pick.decisionSec}s): Settled **${pick.label}**${pick.roadPointingToward ? ` | Road → **${pick.roadPointingToward}**` : ""}`
        );
        if (pick.isLocal && Array.isArray(pick.topOpenAlternatives) && pick.topOpenAlternatives.length > 0) {
          const alts = pick.topOpenAlternatives
            .slice(0, 3)
            .map((a) => `${a.label}`)
            .join(" ; ");
          lines.push(`  - *Top Open Alternatives Before Pick*: ${alts}`);
        }
      }
      lines.push("");
    }

    if (replay.diceStats && replay.diceStats.totalRolls > 0) {
      lines.push(`## Dice Distribution (${replay.diceStats.totalRolls} rolls)`);
      const parts = [];
      for (let n = 2; n <= 12; n++) {
        const actual = replay.diceStats.counts[n] || 0;
        const expected = ((replay.diceStats.totalRolls * (n <= 7 ? n - 1 : 13 - n)) / 36).toFixed(1);
        parts.push(`${n}: ${actual} (exp ${expected})`);
      }
      lines.push(`- ${parts.join(" | ")}`);
      lines.push("");
    }

    if (Array.isArray(replay.keyMoments) && replay.keyMoments.length > 0) {
      lines.push("## Auto-Flagged Key Moments");
      for (const km of replay.keyMoments) {
        lines.push(`- **Turn ${km.turn}** [${km.impact.toUpperCase()}]: ${km.summary}`);
      }
      lines.push("");
    }

    lines.push("## Turn-by-Turn Event Log");
    const stepsByTurn = new Map();
    for (const s of replay.steps || []) {
      if (!stepsByTurn.has(s.turn)) stepsByTurn.set(s.turn, []);
      stepsByTurn.get(s.turn).push(s);
    }

    for (const [turnNum, stepList] of stepsByTurn.entries()) {
      const eventLines = [];
      for (const st of stepList) {
        for (const ev of st.events || []) {
          if (ev.kind === "game_start") continue;
          eventLines.push(`  - ${formatEventForMarkdown(ev)}`);
        }
      }
      if (eventLines.length === 0) continue;
      const lastInTurn = stepList[stepList.length - 1];
      const activeHeader = lastInTurn.activeName ? ` — ${lastInTurn.activeName}` : "";
      const vpSnap = (lastInTurn.players || [])
        .map((sp) => {
          const pMeta = (replay.players || []).find((p) => p.color === sp.color);
          const nm = pMeta ? pMeta.username : `P${sp.color}`;
          return `${nm}:${sp.vp}VP/${sp.resCount}c`;
        })
        .join(", ");
      const localRow = (lastInTurn.players || []).find((sp) => sp.color === m.localPlayerColor);
      const handSuffix =
        localRow && localRow.hand ? ` | Your hand: ${formatCardCountString(localRow.hand)}` : "";

      lines.push(`### Turn ${turnNum}${activeHeader} [${vpSnap}${handSuffix}]`);
      lines.push(...eventLines);
    }

    return lines.join("\n");
  }

  const exported = {
    TILE_TYPES,
    RESOURCE_LABELS,
    PORT_TYPES,
    PORT_SHORT_LABELS,
    CARD_ENUM,
    BUILDING_TYPES,
    EDGE_TYPES,
    PLAYER_COLORS,
    TURN_STATES,
    GAME_TYPES,
    DICE_PIPS,
    applyGameStateDiff,
    hexToPixel,
    cornerToPixel,
    cornerTouchingFaces,
    cornerAdjacentCorners,
    edgeEndPoints,
    buildBoardTopology,
    rankOpenSettlementSpots,
    GameReplayRecorder,
    formatCoachingMarkdown,
    formatCardCountString,
    formatEventForMarkdown
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  } else {
    globalThis.ColonistReplayEngine = exported;
  }
})();
