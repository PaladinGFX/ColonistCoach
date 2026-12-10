(() => {
  "use strict";

  const extApi = globalThis.browser || globalThis.chrome;
  const ROOT = document.documentElement;
  const FAB_ID = "colonist-fs-fab";
  const PANEL_ROOT_ID = "colonist-panel-root";
  const RANK_OVERLAY_ID = "colonist-rank-overlay";
  const DOCKED_RANK_WIDTH = 56;
  const DOCKED_RANK_GAP = 5;
  const CLASS_ACTIVE = "colonist-fs-active";
  const CLASS_HIDE_ADS = "colonist-fs-hide-ads";
  const SVG_NS = "http://www.w3.org/2000/svg";

  const DEFAULT_SETTINGS = {
    showButton: true,
    hideAds: true,
    autoTheater: false,
    showPanel: true,
    panelOpen: false,
    panelTopPercent: 20,
    dockRanks: false,
    autoRecordReplays: true
  };

  const TrackerLib = globalThis.ColonistMatchTracker;
  const tracker = TrackerLib ? new TrackerLib.DevCardTracker() : null;
  const ReplayEngine = globalThis.ColonistReplayEngine;
  const replayRecorder = ReplayEngine ? new ReplayEngine.GameReplayRecorder() : null;

  let settings = { ...DEFAULT_SETTINGS };
  let isTheater = false;
  let isDrawerOpen = false;
  let fabEl = null;
  let panelRootEl = null;
  let panelTabEl = null;
  let panelBoxEl = null;
  let panelBodyEl = null;
  let panelStatusEl = null;
  let panelTabBadgeEl = null;
  let recBadgeEl = null;
  let replayBtnEl = null;
  let rankOverlayEl = null;

  let currentScrollerEl = null;
  let scrollerObserver = null;
  let currentRosterEl = null;
  let rosterObserver = null;
  let rosterResizeObserver = null;
  let syncRafId = null;
  let rankLayoutRafId = null;
  let lastDockedRanksKey = "";
  let isDraggingTab = false;
  let suppressNextTabClick = false;

  let cachedSeasonType = null;
  let seasonPromise = null;
  const rankCache = new Map();
  const RANK_CACHE_TTL_MS = 10 * 60 * 1000;

  let lastSavedStepCount = 0;
  let lastSavedTurnBucket = -1;
  let lastSavedCompleted = false;
  let lastSyncedReplayGameId = null;
  let wsHookAcked = false;
  let wsSocketsSeen = 0;
  let lastSaveOk = false;
  let checkpointTimer = null;

  function createSvg(viewBox, shapes, opts = {}) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", viewBox);
    svg.setAttribute("fill", opts.fill || "none");
    if (opts.stroke) svg.setAttribute("stroke", opts.stroke);
    if (opts.strokeWidth) svg.setAttribute("stroke-width", opts.strokeWidth);
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    for (const item of shapes) {
      const el = document.createElementNS(SVG_NS, item.tag);
      for (const [k, v] of Object.entries(item.attrs || {})) {
        el.setAttribute(k, String(v));
      }
      svg.appendChild(el);
    }
    return svg;
  }

  function buildFullscreenIcon(fullscreen) {
    const polylines = fullscreen
      ? ["4 14 10 14 10 20", "20 10 14 10 14 4"]
      : ["15 3 21 3 21 9", "9 21 3 21 3 15"];
    const lines = fullscreen
      ? [["14", "10", "21", "3"], ["3", "21", "10", "14"]]
      : [["21", "3", "14", "10"], ["3", "21", "10", "14"]];

    return createSvg(
      "0 0 24 24",
      [
        ...polylines.map((points) => ({ tag: "polyline", attrs: { points } })),
        ...lines.map(([x1, y1, x2, y2]) => ({ tag: "line", attrs: { x1, y1, x2, y2 } }))
      ],
      { stroke: "currentColor", strokeWidth: "2.2" }
    );
  }

  function buildInfoDeckIcon() {
    return createSvg(
      "0 0 24 24",
      [
        { tag: "rect", attrs: { x: 4, y: 5, width: 11, height: 15, rx: 2 } },
        {
          tag: "path",
          attrs: { d: "M9 5V3.8A1.8 1.8 0 0 1 10.8 2h7.4A1.8 1.8 0 0 1 20 3.8v12.4a1.8 1.8 0 0 1-1.8 1.8H15" }
        }
      ],
      { stroke: "currentColor", strokeWidth: "2" }
    );
  }

  function buildDevCardIcon(key) {
    switch (key) {
      case "knight":
        return createSvg(
          "0 0 24 24",
          [
            {
              tag: "path",
              attrs: {
                d: "M12 3l7 3v5.5c0 4.5-3 7.9-7 9.5-4-1.6-7-5-7-9.5V6l7-3z",
                fill: "#a855f7",
                "fill-opacity": 0.25,
                stroke: "#d8b4fe",
                "stroke-width": 1.6
              }
            },
            { tag: "path", attrs: { d: "M12 7v8M8.5 11.5h7", stroke: "#f3e8ff", "stroke-width": 1.7 } }
          ],
          { fill: "none" }
        );
      case "road_building":
        return createSvg(
          "0 0 24 24",
          [
            {
              tag: "path",
              attrs: { d: "M4 19L9.5 5M14.5 5L20 19", stroke: "#fb923c", "stroke-width": 2.2 }
            },
            {
              tag: "path",
              attrs: {
                d: "M12 6v3M12 12v3M12 18v1.5",
                stroke: "#fed7aa",
                "stroke-width": 1.8
              }
            }
          ],
          { fill: "none" }
        );
      case "year_of_plenty":
        return createSvg(
          "0 0 24 24",
          [
            {
              tag: "path",
              attrs: {
                d: "M12 4v15M12 11c-4 0-6-2.8-6-5.5 3.5 0 5.5 1.8 6 5.5zm0 0c4 0 6-2.8 6-5.5-3.5 0-5.5 1.8-6 5.5z",
                stroke: "#4ade80",
                "stroke-width": 1.8
              }
            },
            { tag: "path", attrs: { d: "M8 19h8", stroke: "#86efac", "stroke-width": 1.8 } }
          ],
          { fill: "none" }
        );
      case "monopoly":
        return createSvg(
          "0 0 24 24",
          [
            {
              tag: "path",
              attrs: {
                d: "M4 17L5.5 7l6.5 5 6.5-5L20 17H4z",
                fill: "#eab308",
                "fill-opacity": 0.28,
                stroke: "#fde047",
                "stroke-width": 1.6
              }
            }
          ],
          { fill: "none" }
        );
      case "victory_point":
        return createSvg(
          "0 0 24 24",
          [
            {
              tag: "polygon",
              attrs: {
                points: "12 3 14.9 8.6 21 9.5 16.5 13.8 17.6 19.9 12 17 6.4 19.9 7.5 13.8 3 9.5 9.1 8.6",
                fill: "#f59e0b",
                "fill-opacity": 0.3,
                stroke: "#fcd34d",
                "stroke-width": 1.5
              }
            }
          ],
          { fill: "none" }
        );
      default:
        return createSvg("0 0 24 24", []);
    }
  }

  function isNativeFullscreen() {
    return Boolean(document.fullscreenElement || document.mozFullScreenElement);
  }

  function getOverlayMountTarget() {
    const fsEl = document.fullscreenElement || document.mozFullScreenElement;
    if (fsEl && fsEl !== ROOT && fsEl !== document.body && fsEl.tagName !== "CANVAS") {
      return fsEl;
    }
    return document.body;
  }

  function syncOverlayMount() {
    const target = getOverlayMountTarget();
    if (!target) return;
    if (fabEl && fabEl.parentElement !== target) {
      target.appendChild(fabEl);
    }
    if (panelRootEl && panelRootEl.parentElement !== target) {
      target.appendChild(panelRootEl);
    }
    if (rankOverlayEl && rankOverlayEl.parentElement !== target) {
      target.appendChild(rankOverlayEl);
    }
  }

  function triggerResize() {
    window.dispatchEvent(new Event("resize"));
    setTimeout(() => window.dispatchEvent(new Event("resize")), 150);
  }

  function applyLayoutClasses() {
    const active = isNativeFullscreen() || isTheater;
    ROOT.classList.toggle(CLASS_ACTIVE, active);
    ROOT.classList.toggle(CLASS_HIDE_ADS, Boolean(settings.hideAds));
    syncOverlayMount();
    updateFab();
    updateDrawerVisibility();
    scheduleRankLayout();
    triggerResize();
  }

  function updateFab() {
    if (!fabEl) return;
    const fullscreen = isNativeFullscreen();
    fabEl.classList.toggle("colonist-fs-hidden", !settings.showButton);
    const label = document.createElement("span");
    label.className = "colonist-fs-label";
    label.textContent = fullscreen ? "Exit Fullscreen" : "Fullscreen";
    fabEl.replaceChildren(buildFullscreenIcon(fullscreen), label);
    fabEl.title = fullscreen
      ? "Exit Fullscreen (Esc or Alt+Shift+F)"
      : "Enter Fullscreen (Alt+Shift+F)";
  }

  function ensureFab() {
    if (document.getElementById(FAB_ID)) {
      fabEl = document.getElementById(FAB_ID);
      syncOverlayMount();
      updateFab();
      return;
    }
    const target = getOverlayMountTarget();
    if (!target) return;

    fabEl = document.createElement("button");
    fabEl.id = FAB_ID;
    fabEl.type = "button";
    fabEl.setAttribute("aria-label", "Toggle Colonist.io Fullscreen");
    fabEl.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleFullscreen();
    });
    target.appendChild(fabEl);
    updateFab();
  }

  function updateRecBadge() {
    if (!recBadgeEl) return;
    const active = Boolean(settings.autoRecordReplays && replayRecorder && replayRecorder.gameState);
    recBadgeEl.classList.toggle("colonist-cc-hidden", !active);
  }

  function updateDrawerVisibility() {
    if (!panelRootEl) return;
    panelRootEl.classList.toggle("colonist-cc-disabled", !settings.showPanel);
    panelRootEl.classList.toggle("colonist-cc-open", Boolean(isDrawerOpen));
    const clampedTop = Math.min(82, Math.max(8, Number(settings.panelTopPercent) || 20));
    panelRootEl.style.top = `${clampedTop}%`;

    if (panelTabEl) {
      panelTabEl.setAttribute("aria-expanded", isDrawerOpen ? "true" : "false");
      panelTabEl.title = isDrawerOpen
        ? "Hide Ranks & Devs (Alt+Shift+C)"
        : "Show Ranks & Unplayed Dev Cards (Alt+Shift+C)";
    }
    updateRecBadge();
    scheduleRankLayout();
  }

  function setDrawerOpen(open, persist = true) {
    isDrawerOpen = Boolean(open);
    updateDrawerVisibility();
    if (persist) {
      settings.panelOpen = isDrawerOpen;
      extApi.storage.local.set({ panelOpen: isDrawerOpen }).catch(() => {});
    }
  }

  function togglePanelDrawer() {
    if (!settings.showPanel) {
      settings.showPanel = true;
      extApi.storage.local.set({ showPanel: true }).catch(() => {});
    }
    setDrawerOpen(!isDrawerOpen, true);
    return { ok: true, isPanelOpen: isDrawerOpen, isCounterOpen: isDrawerOpen };
  }

  function ensureInfoDrawer() {
    if (document.getElementById(PANEL_ROOT_ID)) {
      panelRootEl = document.getElementById(PANEL_ROOT_ID);
      panelTabEl = panelRootEl.querySelector("#colonist-panel-tab");
      panelBoxEl = panelRootEl.querySelector("#colonist-panel-box");
      panelBodyEl = panelRootEl.querySelector("#colonist-panel-body");
      panelStatusEl = panelRootEl.querySelector("#colonist-panel-status");
      panelTabBadgeEl = panelRootEl.querySelector("#colonist-panel-tab-badge");
      recBadgeEl = panelRootEl.querySelector("#colonist-rec-badge");
      replayBtnEl = panelRootEl.querySelector("#colonist-replay-open");
      syncOverlayMount();
      updateDrawerVisibility();
      return;
    }

    const target = getOverlayMountTarget();
    if (!target) return;

    panelRootEl = document.createElement("aside");
    panelRootEl.id = PANEL_ROOT_ID;
    panelRootEl.setAttribute("aria-label", "Colonist Ranks and Unplayed Dev Cards");

    panelBoxEl = document.createElement("div");
    panelBoxEl.id = "colonist-panel-box";

    const header = document.createElement("div");
    header.className = "colonist-cc-header";

    const titleWrap = document.createElement("div");
    titleWrap.className = "colonist-cc-title-wrap";

    const titleRow = document.createElement("div");
    titleRow.className = "colonist-cc-title-row";
    const title = document.createElement("div");
    title.className = "colonist-cc-title";
    title.textContent = "Ranks & Devs";

    recBadgeEl = document.createElement("span");
    recBadgeEl.id = "colonist-rec-badge";
    recBadgeEl.className = "colonist-rec-badge colonist-cc-hidden";
    recBadgeEl.textContent = "REC";
    recBadgeEl.title = "Recording WebSocket replay for LLM coaching";
    titleRow.append(title, recBadgeEl);

    panelStatusEl = document.createElement("div");
    panelStatusEl.id = "colonist-panel-status";
    panelStatusEl.className = "colonist-cc-status";
    panelStatusEl.textContent = "Waiting for game…";
    titleWrap.append(titleRow, panelStatusEl);

    const actions = document.createElement("div");
    actions.className = "colonist-cc-actions";

    const resyncBtn = document.createElement("button");
    resyncBtn.type = "button";
    resyncBtn.className = "colonist-cc-icon-btn";
    resyncBtn.title = "Refresh player ranks & dev deck";
    resyncBtn.textContent = "⟳";
    resyncBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      rescanVisibleState(true);
    });

    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "colonist-cc-icon-btn";
    resetBtn.title = "Reset unplayed dev deck for new game";
    resetBtn.textContent = "Reset";
    resetBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      resetTrackingState();
      rescanVisibleState(true);
    });

    const hideBtn = document.createElement("button");
    hideBtn.type = "button";
    hideBtn.className = "colonist-cc-icon-btn";
    hideBtn.title = "Hide to left edge (Alt+Shift+C)";
    hideBtn.textContent = "‹";
    hideBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      setDrawerOpen(false, true);
    });

    actions.append(resyncBtn, resetBtn, hideBtn);
    header.append(titleWrap, actions);

    panelBodyEl = document.createElement("div");
    panelBodyEl.id = "colonist-panel-body";

    const footer = document.createElement("div");
    footer.className = "colonist-cc-footer";
    const footerHint = document.createElement("span");
    footerHint.textContent = "Drag edge tab • Alt+Shift+C";

    replayBtnEl = document.createElement("button");
    replayBtnEl.id = "colonist-replay-open";
    replayBtnEl.type = "button";
    replayBtnEl.className = "colonist-replay-open-btn";
    replayBtnEl.title = "Open Replay & LLM Coach Hub";
    replayBtnEl.textContent = "Replays & Coach";
    replayBtnEl.addEventListener("click", async (e) => {
      e.stopPropagation();
      const saved = await enrichAndSaveReplay(true);
      extApi.runtime.sendMessage({
        type: "OPEN_REPLAY_VIEWER",
        gameId: saved ? saved.gameId : (replayRecorder && replayRecorder.activeGameId) || null
      }).catch(() => {});
    });

    footer.append(footerHint, replayBtnEl);
    panelBoxEl.append(header, panelBodyEl, footer);

    panelTabEl = document.createElement("button");
    panelTabEl.id = "colonist-panel-tab";
    panelTabEl.type = "button";
    panelTabEl.setAttribute("aria-controls", "colonist-panel-box");

    const tabIcon = buildInfoDeckIcon();
    const tabLabel = document.createElement("span");
    tabLabel.className = "colonist-cc-tab-label";
    tabLabel.textContent = "RANKS";
    panelTabBadgeEl = document.createElement("span");
    panelTabBadgeEl.id = "colonist-panel-tab-badge";
    panelTabBadgeEl.className = "colonist-cc-tab-badge";
    panelTabBadgeEl.textContent = "25";

    panelTabEl.append(tabIcon, tabLabel, panelTabBadgeEl);

    panelTabEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const startY = e.clientY;
      const startTopPct = Number(settings.panelTopPercent) || 20;
      let moved = false;

      const onMove = (moveEvent) => {
        const dy = moveEvent.clientY - startY;
        if (!moved && Math.abs(dy) < 6) return;
        moved = true;
        isDraggingTab = true;
        const vh = window.innerHeight || 800;
        const nextPct = Math.min(82, Math.max(8, startTopPct + (dy / vh) * 100));
        settings.panelTopPercent = Number(nextPct.toFixed(1));
        panelRootEl.style.top = `${settings.panelTopPercent}%`;
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        if (moved) {
          suppressNextTabClick = true;
          isDraggingTab = false;
          extApi.storage.local.set({ panelTopPercent: settings.panelTopPercent }).catch(() => {});
          setTimeout(() => {
            suppressNextTabClick = false;
          }, 50);
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    });

    panelTabEl.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (suppressNextTabClick || isDraggingTab) return;
      setDrawerOpen(!isDrawerOpen, true);
    });

    panelRootEl.append(panelBoxEl, panelTabEl);
    target.appendChild(panelRootEl);
    updateDrawerVisibility();
  }

  async function getActiveSeasonType() {
    if (cachedSeasonType !== null) return cachedSeasonType;
    if (seasonPromise) return seasonPromise;

    seasonPromise = (async () => {
      try {
        const res = await fetch("/api/profile/ranked-seasons", { credentials: "same-origin" });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && data[0] && typeof data[0].seasonType === "number") {
            cachedSeasonType = data[0].seasonType;
            return cachedSeasonType;
          }
        }
      } catch (_err) {}

      try {
        const res = await fetch("/api/leaderboards-tabs/", { credentials: "same-origin" });
        if (res.ok) {
          const data = await res.json();
          if (
            data &&
            data.activeSeasonData &&
            typeof data.activeSeasonData.rankedSeasonType === "number"
          ) {
            cachedSeasonType = data.activeSeasonData.rankedSeasonType;
            return cachedSeasonType;
          }
        }
      } catch (_err) {}

      return null;
    })();

    try {
      return await seasonPromise;
    } finally {
      if (cachedSeasonType === null) {
        seasonPromise = null;
      }
    }
  }

  async function fetchPlayerRank(username, key) {
    try {
      const seasonType = await getActiveSeasonType();
      if (seasonType === null) {
        rankCache.set(key, { status: "unavailable", fetchedAt: Date.now() });
        return;
      }

      const res = await fetch(
        `/api/profile/${encodeURIComponent(username)}/ranked/${seasonType}`,
        { credentials: "same-origin" }
      );
      if (!res.ok) {
        rankCache.set(key, { status: "unavailable", fetchedAt: Date.now() });
        return;
      }

      const payload = await res.json();
      const parsed = TrackerLib && TrackerLib.parseRanked4PResponse
        ? TrackerLib.parseRanked4PResponse(payload)
        : null;
      if (!parsed) {
        rankCache.set(key, { status: "unavailable", fetchedAt: Date.now() });
        return;
      }

      rankCache.set(key, { status: "ready", data: parsed, fetchedAt: Date.now() });
    } catch (_err) {
      rankCache.set(key, { status: "unavailable", fetchedAt: Date.now() });
    } finally {
      scheduleRenderOnly();
      scheduleRankLayout();
    }
  }

  function ensurePlayerRanks(players) {
    if (!Array.isArray(players)) return;
    const now = Date.now();
    for (const p of players) {
      if (!p || !p.name || p.isBot) continue;
      const key = p.name.toLowerCase();
      const cached = rankCache.get(key);
      if (!cached || (cached.status !== "loading" && now - cached.fetchedAt > RANK_CACHE_TTL_MS)) {
        rankCache.set(key, { status: "loading", fetchedAt: now });
        fetchPlayerRank(p.name, key);
      }
    }
  }

  function buildRankSection(players) {
    const box = document.createElement("div");
    box.className = "colonist-cc-ranks";

    const header = document.createElement("div");
    header.className = "colonist-cc-section-label";
    header.textContent = cachedSeasonType !== null ? `4P Ranked (S${cachedSeasonType})` : "4P Ranked";
    box.appendChild(header);

    if (!players || players.length === 0) {
      const empty = document.createElement("div");
      empty.className = "colonist-cc-empty-inline";
      empty.textContent = "Join or start a game to look up 4P Ranked tiers & MMR.";
      box.appendChild(empty);
      return box;
    }

    const list = document.createElement("div");
    list.className = "colonist-cc-ranks-list";

    for (const p of players) {
      const row = document.createElement("div");
      row.className = "colonist-cc-rank-row";
      if (p.isLocal) row.classList.add("colonist-cc-row-local");

      const playerEl = document.createElement("div");
      playerEl.className = "colonist-cc-rank-player";

      const dot = document.createElement("span");
      dot.className = "colonist-cc-dot";
      dot.style.backgroundColor = p.color;

      const nameEl = document.createElement("span");
      nameEl.className = "colonist-cc-rank-name";
      nameEl.textContent = p.name;
      nameEl.title = p.name;

      playerEl.append(dot, nameEl);

      const valEl = document.createElement("div");
      valEl.className = "colonist-cc-rank-val";

      if (p.isBot) {
        const muted = document.createElement("span");
        muted.className = "colonist-cc-rank-muted";
        muted.textContent = "Bot";
        valEl.title = `${p.name}: AI Bot`;
        valEl.appendChild(muted);
      } else {
        const entry = rankCache.get(p.name.toLowerCase());
        if (!entry || entry.status === "loading") {
          const muted = document.createElement("span");
          muted.className = "colonist-cc-rank-muted";
          muted.textContent = "Loading…";
          valEl.appendChild(muted);
        } else if (entry.status === "unavailable" || !entry.data) {
          const muted = document.createElement("span");
          muted.className = "colonist-cc-rank-muted";
          muted.textContent = "—";
          valEl.title = `${p.name}: No 4P ranked profile available`;
          valEl.appendChild(muted);
        } else {
          const d = entry.data;
          const tier = document.createElement("span");
          tier.className = `colonist-cc-rank-tier colonist-cc-tier-${d.divisionName.toLowerCase()}`;
          tier.textContent = d.rankLabel;
          valEl.appendChild(tier);

          if (d.mmr !== null) {
            const mmrEl = document.createElement("span");
            mmrEl.className = "colonist-cc-rank-mmr";
            mmrEl.textContent = `${d.mmr} MMR`;
            valEl.appendChild(mmrEl);
          }

          const tipParts = [`${p.name}: ${d.rankLabel}`];
          if (d.mmr !== null) tipParts.push(`${d.mmr} MMR`);
          if (d.globalRank !== null) tipParts.push(`#${d.globalRank} Global`);
          if (d.gamesPlayed !== null && d.winRate !== null) {
            tipParts.push(`${d.gamesPlayed}G (${d.winRate}% WR)`);
          }
          row.title = tipParts.join(" • ");
        }
      }

      row.append(playerEl, valEl);
      list.appendChild(row);
    }

    box.appendChild(list);
    return box;
  }

  function buildUnplayedDevSection(snap) {
    const box = document.createElement("div");
    box.className = "colonist-cc-used-devs";

    const header = document.createElement("div");
    header.className = "colonist-cc-section-label";
    header.textContent = `Unplayed Dev Cards (${snap.totalRemaining}/${snap.totalDeck} left)`;
    box.appendChild(header);

    const row = document.createElement("div");
    row.className = "colonist-cc-dev-grid";

    const list = TrackerLib ? TrackerLib.DEV_CARD_LIST : [];
    for (const meta of list) {
      const rem = snap.remainingDev[meta.key] ?? meta.deckTotal;
      const played = snap.playedDev[meta.key] ?? 0;

      const pill = document.createElement("div");
      pill.className = "colonist-cc-dev-pill";
      if (played > 0 && rem > 0) pill.classList.add("colonist-cc-dev-pill-active");
      if (rem === 0) pill.classList.add("colonist-cc-dev-pill-empty");

      const byPlayer = snap.players
        .filter((p) => p.playedDev && p.playedDev[meta.key] > 0)
        .map((p) => `${p.name}: ${p.playedDev[meta.key]}`);
      pill.title = byPlayer.length > 0
        ? `${meta.label}: ${rem} unplayed (${played}/${meta.deckTotal} played by ${byPlayer.join(", ")})`
        : `${meta.label}: ${rem}/${meta.deckTotal} unplayed`;

      const nameEl = document.createElement("span");
      nameEl.className = "colonist-cc-dev-name";
      nameEl.textContent = meta.short;

      const countEl = document.createElement("span");
      countEl.className = "colonist-cc-dev-count";
      countEl.textContent = `${rem}`;

      const subEl = document.createElement("span");
      subEl.className = "colonist-cc-dev-sub";
      subEl.textContent = `/ ${meta.deckTotal}`;

      pill.append(buildDevCardIcon(meta.key), nameEl, countEl, subEl);
      row.appendChild(pill);
    }

    box.appendChild(row);
    return box;
  }

  function refreshStatusLine(snapOverride = null) {
    if (!panelStatusEl) return;
    const snap = snapOverride || (tracker ? tracker.getSnapshot() : { players: [], totalRemaining: 25, totalDeck: 25 });
    const pCount = snap.players.length;
    const base = pCount > 0
      ? `${pCount} players • ${snap.totalRemaining}/${snap.totalDeck} devs`
      : `Ready • ${snap.totalDeck} devs`;

    if (settings.autoRecordReplays && replayRecorder && replayRecorder.gameState) {
      const steps = replayRecorder.steps.length;
      panelStatusEl.textContent = `${base} • REC (${steps}${lastSaveOk ? "✓" : ""})`;
    } else if (settings.autoRecordReplays && !wsHookAcked) {
      panelStatusEl.textContent = pCount > 0
        ? "Reload tab to arm replay recorder"
        : "Reload tab if already open";
    } else {
      panelStatusEl.textContent = base;
    }
  }

  function renderPanel() {
    if (!panelBodyEl || !tracker) return;
    const snap = tracker.getSnapshot();

    if (panelTabBadgeEl) {
      panelTabBadgeEl.textContent = String(snap.totalRemaining);
    }

    refreshStatusLine(snap);

    ensurePlayerRanks(snap.players);

    const frag = document.createDocumentFragment();
    frag.appendChild(buildRankSection(snap.players));
    frag.appendChild(buildUnplayedDevSection(snap));
    panelBodyEl.replaceChildren(frag);
  }

  function ensureRankOverlay() {
    const existing = document.getElementById(RANK_OVERLAY_ID);
    if (existing) {
      rankOverlayEl = existing;
      syncOverlayMount();
      return rankOverlayEl;
    }
    const target = getOverlayMountTarget();
    if (!target) return null;

    rankOverlayEl = document.createElement("div");
    rankOverlayEl.id = RANK_OVERLAY_ID;
    rankOverlayEl.setAttribute("aria-label", "Colonist 4P Player Ranks");
    target.appendChild(rankOverlayEl);
    return rankOverlayEl;
  }

  function formatDockedTierLabel(d) {
    const baseMap = {
      Grandmaster: "GM",
      Master: "Master",
      Diamond: "Diam",
      Platinum: "Plat",
      Gold: "Gold",
      Silver: "Silver",
      Bronze: "Bronze",
      Unranked: "Unrank"
    };
    const base = baseMap[d.divisionName] || d.shortName || "Rank";
    if (!d.isRanked) return base;
    const sub = d.subdivision === 1 ? "I" : d.subdivision === 2 ? "II" : d.subdivision === 3 ? "III" : "";
    return sub ? `${base} ${sub}` : base;
  }

  function renderDockedPlayerRanks() {
    if (!ensureRankOverlay()) return;

    if (!settings.dockRanks) {
      rankOverlayEl.classList.add("colonist-rank-overlay-hidden");
      if (rankOverlayEl.childElementCount > 0) rankOverlayEl.replaceChildren();
      lastDockedRanksKey = "";
      return;
    }

    const container = document.querySelector('[data-player-information-container="true"]');
    if (!container) {
      rankOverlayEl.classList.add("colonist-rank-overlay-hidden");
      if (rankOverlayEl.childElementCount > 0) rankOverlayEl.replaceChildren();
      lastDockedRanksKey = "";
      return;
    }

    const rows = container.querySelectorAll('[data-player-color]');
    const visiblePlayers = [];
    const items = [];

    for (const row of rows) {
      const nameEl =
        row.querySelector('[class*="usernameLarge-"]') ||
        row.querySelector('[class*="username-"]');
      const name = nameEl ? nameEl.textContent.trim() : "";
      if (!name) continue;

      const isBot = Boolean(row.querySelector('img[alt="bot" i], img[src*="icon_bot"]'));
      const isLocal = Boolean(row.querySelector('[class*="currentUser-"]'));
      const cardEl = row.querySelector('[class*="playerInformation-"]') || row;
      const rect = cardEl.getBoundingClientRect();
      if (rect.width <= 40 || rect.height <= 20) continue;

      visiblePlayers.push({ name, isBot });
      items.push({ name, isBot, isLocal, rect });
    }

    if (items.length === 0) {
      rankOverlayEl.classList.add("colonist-rank-overlay-hidden");
      if (rankOverlayEl.childElementCount > 0) rankOverlayEl.replaceChildren();
      lastDockedRanksKey = "";
      return;
    }

    ensurePlayerRanks(visiblePlayers);
    rankOverlayEl.classList.remove("colonist-rank-overlay-hidden");

    const keyParts = [];
    for (const item of items) {
      const cached = item.isBot ? null : rankCache.get(item.name.toLowerCase());
      const stateKey = item.isBot
        ? "bot"
        : !cached
          ? "loading"
          : cached.status === "ready" && cached.data
            ? `ready:${cached.data.rankLabel}:${cached.data.mmr ?? ""}:${cached.data.placementsDone ?? ""}`
            : cached.status;
      keyParts.push(
        `${item.name}|${item.isLocal ? 1 : 0}|${Math.round(item.rect.left)}|${Math.round(item.rect.top)}|${Math.round(item.rect.height)}|${stateKey}`
      );
    }
    const nextKey = keyParts.join(";");
    if (nextKey === lastDockedRanksKey) return;
    lastDockedRanksKey = nextKey;

    const frag = document.createDocumentFragment();
    for (const item of items) {
      const badge = document.createElement("div");
      badge.className = "colonist-docked-rank";
      if (item.isLocal) badge.classList.add("colonist-docked-local");
      if (item.rect.height < 58) badge.classList.add("colonist-docked-compact");

      badge.style.left = `${Math.max(4, Math.round(item.rect.left) - DOCKED_RANK_WIDTH - DOCKED_RANK_GAP)}px`;
      badge.style.top = `${Math.round(item.rect.top)}px`;
      badge.style.width = `${DOCKED_RANK_WIDTH}px`;
      badge.style.height = `${Math.round(item.rect.height)}px`;

      if (item.isBot) {
        badge.classList.add("colonist-docked-tier-bot");
        badge.title = `${item.name}: AI Bot`;
        const muted = document.createElement("span");
        muted.className = "colonist-docked-muted";
        muted.textContent = "BOT";
        badge.appendChild(muted);
      } else {
        const entry = rankCache.get(item.name.toLowerCase());
        if (!entry || entry.status === "loading") {
          badge.classList.add("colonist-docked-tier-muted");
          badge.title = `${item.name}: Loading 4P rank…`;
          const muted = document.createElement("span");
          muted.className = "colonist-docked-muted";
          muted.textContent = "…";
          badge.appendChild(muted);
        } else if (entry.status === "unavailable" || !entry.data) {
          badge.classList.add("colonist-docked-tier-muted");
          badge.title = `${item.name}: No 4P ranked profile available`;
          const muted = document.createElement("span");
          muted.className = "colonist-docked-muted";
          muted.textContent = "—";
          badge.appendChild(muted);
        } else {
          const d = entry.data;
          badge.classList.add(`colonist-docked-tier-${d.divisionName.toLowerCase()}`);

          const tierEl = document.createElement("span");
          tierEl.className = "colonist-docked-tier";
          tierEl.textContent = formatDockedTierLabel(d);
          badge.appendChild(tierEl);

          if (d.mmr !== null) {
            const mmrEl = document.createElement("span");
            mmrEl.className = "colonist-docked-mmr";
            mmrEl.textContent = String(d.mmr);
            const subEl = document.createElement("span");
            subEl.className = "colonist-docked-sub";
            subEl.textContent = "MMR";
            badge.append(mmrEl, subEl);
          } else if (d.placementsDone !== null && d.placementsTotal !== null) {
            const progEl = document.createElement("span");
            progEl.className = "colonist-docked-mmr";
            progEl.textContent = `${d.placementsDone}/${d.placementsTotal}`;
            const subEl = document.createElement("span");
            subEl.className = "colonist-docked-sub";
            subEl.textContent = "GAMES";
            badge.append(progEl, subEl);
          }

          const tipParts = [`${item.name}: ${d.rankLabel}`];
          if (d.mmr !== null) tipParts.push(`${d.mmr} MMR`);
          if (d.globalRank !== null) tipParts.push(`#${d.globalRank} Global`);
          if (d.gamesPlayed !== null && d.winRate !== null) {
            tipParts.push(`${d.gamesPlayed}G (${d.winRate}% WR)`);
          }
          badge.title = tipParts.join(" • ");
        }
      }

      frag.appendChild(badge);
    }

    rankOverlayEl.replaceChildren(frag);
  }

  function scheduleRankLayout() {
    if (rankLayoutRafId !== null) return;
    rankLayoutRafId = requestAnimationFrame(() => {
      rankLayoutRafId = null;
      renderDockedPlayerRanks();
    });
  }

  function scrapePlayerRoster() {
    if (!tracker) return;
    const container = document.querySelector('[data-player-information-container="true"]');
    if (!container) return;

    const rows = container.querySelectorAll('[data-player-color]');
    if (!rows.length) return;

    const roster = [];
    for (const row of rows) {
      const isLocal = Boolean(row.querySelector('[class*="currentUser-"]'));
      const isBot = Boolean(row.querySelector('img[alt="bot" i], img[src*="icon_bot"]'));
      const nameEl =
        row.querySelector('[class*="usernameLarge-"]') ||
        row.querySelector('[class*="username-"]');
      const name = nameEl ? nameEl.textContent.trim() : "";
      if (!name) continue;

      let color = row.getAttribute("data-player-color");
      const avatarEl = row.querySelector('[class*="avatar-"][class*="hasBackground-"]');
      if (avatarEl && !color) {
        color = avatarEl.className;
      }

      roster.push({ name, color, isLocal, isBot });
    }

    if (roster.length > 0) {
      const existingNames = new Set(tracker.players.keys());
      const allNewPlayers = existingNames.size >= 2 && roster.every((r) => !existingNames.has(r.name));
      if (allNewPlayers) {
        resetTrackingState();
      }
      tracker.updateFromRoster(roster);
    }
  }

  function processVisibleLogItems() {
    if (!tracker || !TrackerLib || !currentScrollerEl) return false;
    const items = [...currentScrollerEl.querySelectorAll('[data-index]')];
    items.sort((a, b) => Number(a.getAttribute("data-index")) - Number(b.getAttribute("data-index")));

    let changed = false;
    for (const item of items) {
      const idx = item.getAttribute("data-index");
      if (!idx || tracker.seenDomIndices.has(idx)) continue;
      const text = TrackerLib.serializeLogElement(item);
      if (tracker.processDomLogEntry({ index: idx, text })) {
        changed = true;
      }
    }
    return changed;
  }

  function resetTrackingState() {
    if (tracker) tracker.reset();
  }

  function scheduleRenderOnly() {
    scheduleRankLayout();
    if (syncRafId !== null) return;
    syncRafId = requestAnimationFrame(() => {
      syncRafId = null;
      renderPanel();
      scheduleRankLayout();
    });
  }

  function scheduleSync() {
    scheduleRankLayout();
    if (syncRafId !== null) return;
    syncRafId = requestAnimationFrame(() => {
      syncRafId = null;
      scrapePlayerRoster();
      processVisibleLogItems();
      renderPanel();
      scheduleRankLayout();
    });
  }

  async function rescanVisibleState(retryRanks = false) {
    if (retryRanks) {
      for (const [key, entry] of rankCache.entries()) {
        if (entry && entry.status === "unavailable") {
          rankCache.delete(key);
        }
      }
      lastDockedRanksKey = "";
    }
    scrapePlayerRoster();
    processVisibleLogItems();
    renderPanel();
    scheduleRankLayout();
  }

  function attachGameObservers() {
    const scroller =
      document.querySelector('[class*="gameFeedsContainer-"] [class*="virtualScroller-"]') ||
      document.querySelector('[class*="virtualScroller-"]');

    if (scroller !== currentScrollerEl) {
      if (scrollerObserver) {
        scrollerObserver.disconnect();
        scrollerObserver = null;
      }
      currentScrollerEl = scroller;
      if (currentScrollerEl) {
        scrollerObserver = new MutationObserver(() => {
          scrapePlayerRoster();
          processVisibleLogItems();
          scheduleRenderOnly();
        });
        scrollerObserver.observe(currentScrollerEl, { childList: true, subtree: true });
        scheduleSync();
      }
    }

    const rosterEl = document.querySelector('[data-player-information-container="true"]');
    if (rosterEl !== currentRosterEl) {
      if (rosterObserver) {
        rosterObserver.disconnect();
        rosterObserver = null;
      }
      if (rosterResizeObserver) {
        rosterResizeObserver.disconnect();
        rosterResizeObserver = null;
      }
      currentRosterEl = rosterEl;
      if (currentRosterEl) {
        rosterObserver = new MutationObserver(() => scheduleSync());
        rosterObserver.observe(currentRosterEl, { childList: true, subtree: true, characterData: true });
        if (typeof ResizeObserver === "function") {
          rosterResizeObserver = new ResizeObserver(() => scheduleRankLayout());
          rosterResizeObserver.observe(currentRosterEl);
        }
        scheduleSync();
      } else {
        scheduleRankLayout();
      }
    }
  }

  function syncWsDevEvents() {
    if (!tracker || !replayRecorder) return;
    if (replayRecorder.activeGameId && replayRecorder.activeGameId !== lastSyncedReplayGameId) {
      lastSyncedReplayGameId = replayRecorder.activeGameId;
      lastSaveOk = false;
      resetTrackingState();
      scrapePlayerRoster();
    }

    let updated = false;
    for (const step of replayRecorder.steps || []) {
      const events = step.events || [];
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (ev && ev.kind === "play_dev" && ev.card) {
          if (tracker.recordWsDevPlay(ev.playerName, ev.card, `${step.step}:${i}`)) {
            updated = true;
          }
        }
      }
    }
    if (updated) {
      scheduleRenderOnly();
    }
  }

  async function enrichAndSaveReplay(force = false) {
    if (!replayRecorder || !settings.autoRecordReplays || !replayRecorder.hasMeaningfulData()) {
      return null;
    }
    replayRecorder.enrichMetadata({ ranksByName: rankCache });
    const replay = replayRecorder.compileAgenticReplay();
    if (!replay) return null;

    if (!force && replay.steps.length === lastSavedStepCount && replay.meta.completed === lastSavedCompleted) {
      return replay;
    }

    lastSavedStepCount = replay.steps.length;
    lastSavedCompleted = Boolean(replay.meta.completed);
    try {
      const res = await extApi.runtime.sendMessage({ type: "SAVE_REPLAY", replay });
      if (res && res.ok) {
        lastSaveOk = true;
        refreshStatusLine();
      }
    } catch (_err) {
      // Ignore transient wakeup errors
    }
    return replay;
  }

  function scheduleReplayCheckpoint() {
    updateRecBadge();
    refreshStatusLine();
    if (!replayRecorder || !settings.autoRecordReplays || !replayRecorder.hasMeaningfulData()) {
      return;
    }

    const latest = replayRecorder.steps[replayRecorder.steps.length - 1];
    const turn = latest ? latest.turn : 0;
    const turnBucket = Math.floor(turn / 5);
    const prevStep = replayRecorder.steps.length >= 2 ? replayRecorder.steps[replayRecorder.steps.length - 2] : null;
    const draftJustFinished =
      prevStep && prevStep.phase === "initial_placement" && latest && latest.phase !== "initial_placement";

    if (
      replayRecorder.steps.length === 2 ||
      replayRecorder.completed ||
      draftJustFinished ||
      turnBucket !== lastSavedTurnBucket
    ) {
      lastSavedTurnBucket = turnBucket;
      clearTimeout(checkpointTimer);
      enrichAndSaveReplay(true);
      return;
    }

    clearTimeout(checkpointTimer);
    checkpointTimer = setTimeout(() => {
      enrichAndSaveReplay(false);
    }, 2500);
  }

  function initReplayBridge() {
    window.addEventListener("message", (event) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const msg = event.data;
      if (!msg || typeof msg !== "object") return;

      if (msg.__colonistReplayAck) {
        wsHookAcked = true;
        wsSocketsSeen = Number(msg.socketsSeen) || 0;
        refreshStatusLine();
        return;
      }

      if (!msg.__colonistReplayMsg) return;
      if (!settings.autoRecordReplays || !replayRecorder) return;

      wsHookAcked = true;
      const changed = replayRecorder.handleMessage({
        id: msg.id,
        data: msg.data,
        ts: msg.ts,
        url: msg.url
      });
      syncWsDevEvents();
      if (changed) {
        scheduleReplayCheckpoint();
      } else {
        updateRecBadge();
        refreshStatusLine();
      }
    });

    try {
      window.postMessage({ __colonistReplayReady: true }, window.location.origin);
    } catch (_err) {
      // Ignore cross-origin errors
    }
  }

  function startDomWatcher() {
    attachGameObservers();

    const bodyObserver = new MutationObserver(() => {
      if (!document.getElementById(FAB_ID)) ensureFab();
      if (!document.getElementById(PANEL_ROOT_ID)) ensureInfoDrawer();
      if (!document.getElementById(RANK_OVERLAY_ID)) ensureRankOverlay();
      attachGameObservers();
    });

    if (document.body) {
      bodyObserver.observe(document.body, { childList: true, subtree: true });
    }

    window.addEventListener("resize", scheduleRankLayout);
    window.addEventListener("pagehide", () => {
      enrichAndSaveReplay(true);
    });
    window.addEventListener("hashchange", () => {
      enrichAndSaveReplay(true);
      resetTrackingState();
      lastSavedStepCount = 0;
      lastSavedTurnBucket = -1;
      lastSavedCompleted = false;
      lastSaveOk = false;
      currentScrollerEl = null;
      currentRosterEl = null;
      setTimeout(() => {
        attachGameObservers();
        rescanVisibleState(false);
      }, 300);
    });
  }

  async function enterNativeFullscreen() {
    if (ROOT.requestFullscreen) {
      await ROOT.requestFullscreen();
    } else if (ROOT.mozRequestFullScreen) {
      await ROOT.mozRequestFullScreen();
    }
  }

  async function exitNativeFullscreen() {
    if (document.exitFullscreen) {
      await document.exitFullscreen();
    } else if (document.mozCancelFullScreen) {
      await document.mozCancelFullScreen();
    }
  }

  async function toggleFullscreen() {
    try {
      if (isNativeFullscreen()) {
        await exitNativeFullscreen();
        if (!settings.autoTheater) {
          isTheater = false;
        }
        applyLayoutClasses();
        return { ok: true, mode: "native", isFullscreen: false };
      }

      isTheater = true;
      applyLayoutClasses();
      await enterNativeFullscreen();
      return { ok: true, mode: "native", isFullscreen: true };
    } catch (err) {
      try {
        const res = await extApi.runtime.sendMessage({ type: "TOGGLE_WINDOW_FULLSCREEN" });
        isTheater = Boolean(res && res.isFullscreen);
        applyLayoutClasses();
        return { ok: true, mode: "window", isFullscreen: isTheater };
      } catch (_bgErr) {
        return { ok: false, error: err ? String(err) : "Fullscreen request failed" };
      }
    }
  }

  function toggleTheater() {
    isTheater = !isTheater;
    applyLayoutClasses();
    return { ok: true, isTheater };
  }

  function getState() {
    return {
      isFullscreen: isNativeFullscreen(),
      isTheater,
      isPanelOpen: isDrawerOpen,
      isCounterOpen: isDrawerOpen,
      settings
    };
  }

  async function loadSettings() {
    try {
      const stored = await extApi.storage.local.get(DEFAULT_SETTINGS);
      settings = { ...DEFAULT_SETTINGS, ...stored };
      isDrawerOpen = Boolean(settings.panelOpen);
      if (settings.autoTheater) {
        isTheater = true;
      }
      applyLayoutClasses();
      renderPanel();
      scheduleRankLayout();
    } catch (_err) {
      // Keep defaults if storage is unavailable
    }
  }

  function handleFullscreenChange() {
    if (!isNativeFullscreen() && !settings.autoTheater) {
      isTheater = false;
    }
    applyLayoutClasses();
  }

  document.addEventListener("fullscreenchange", handleFullscreenChange);
  document.addEventListener("mozfullscreenchange", handleFullscreenChange);

  // In-page keyboard shortcuts: Alt+Shift+F (Fullscreen), Alt+Shift+C (Ranks & Devs Panel)
  document.addEventListener("keydown", (event) => {
    if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return;
    if (event.code === "KeyF") {
      event.preventDefault();
      toggleFullscreen();
    } else if (event.code === "KeyC") {
      event.preventDefault();
      togglePanelDrawer();
    }
  });

  extApi.runtime.onMessage.addListener((message) => {
    if (!message || !message.type) return;

    switch (message.type) {
      case "GET_STATE":
        return Promise.resolve(getState());
      case "TOGGLE_FULLSCREEN":
        return toggleFullscreen();
      case "TOGGLE_THEATER":
        return Promise.resolve(toggleTheater());
      case "TOGGLE_COUNTER":
      case "TOGGLE_PANEL":
        return Promise.resolve(togglePanelDrawer());
      case "UPDATE_SETTINGS":
        settings = { ...settings, ...(message.settings || {}) };
        if (!settings.showPanel) {
          isDrawerOpen = false;
        } else if (typeof settings.panelOpen === "boolean") {
          isDrawerOpen = settings.panelOpen;
        }
        if (settings.autoTheater) {
          isTheater = true;
        }
        applyLayoutClasses();
        renderPanel();
        scheduleRankLayout();
        return Promise.resolve(getState());
      default:
        return undefined;
    }
  });

  initReplayBridge();
  ensureFab();
  ensureInfoDrawer();
  ensureRankOverlay();
  loadSettings();
  startDomWatcher();
})();
