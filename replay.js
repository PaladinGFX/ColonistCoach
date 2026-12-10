(function () {
  "use strict";

  const extApi = globalThis.browser || globalThis.chrome;
  const Engine = globalThis.ColonistReplayEngine;
  const LocalDb = globalThis.ColonistReplayDB;

  const SVG_NS = "http://www.w3.org/2000/svg";
  const HEX_RADIUS = 52;

  const TILE_FILLS = {
    lumber: "#246636",
    brick: "#9f412b",
    wool: "#6b9c35",
    grain: "#bd8d14",
    ore: "#5a6370",
    desert: "#917d56",
    gold: "#b45309",
    fog: "#1f2937",
    sea: "#153654"
  };

  let allSummaries = [];
  let activeFilter = "all";
  let currentReplay = null;
  let currentStepIdx = 0;
  let activeTab = "timeline";
  let playTimer = null;
  let playSpeed = 1;

  const libraryStatusEl = document.getElementById("library-status");
  const replayListEl = document.getElementById("replay-list");
  const importInputEl = document.getElementById("import-json-input");
  const refreshBtnEl = document.getElementById("btn-refresh-lib");
  const matchTitleEl = document.getElementById("match-title");
  const matchMetaEl = document.getElementById("match-meta");
  const boardSvgEl = document.getElementById("replay-board-svg");
  const hoverPillEl = document.getElementById("board-hover-pill");
  const scrubberEl = document.getElementById("replay-scrubber");
  const stepCounterEl = document.getElementById("step-counter");
  const inspectorBodyEl = document.getElementById("inspector-body");

  const btnStepFirst = document.getElementById("btn-step-first");
  const btnStepPrev = document.getElementById("btn-step-prev");
  const btnPlayPause = document.getElementById("btn-play-pause");
  const btnStepNext = document.getElementById("btn-step-next");
  const btnStepLast = document.getElementById("btn-step-last");
  const btnSpeed = document.getElementById("btn-speed");
  const btnJumpStart = document.getElementById("btn-jump-start");
  const btnJumpDraft = document.getElementById("btn-jump-draft");
  const btnJumpEnd = document.getElementById("btn-jump-end");

  const btnCopyMd = document.getElementById("btn-copy-md");
  const btnDlMd = document.getElementById("btn-dl-md");
  const btnDlJson = document.getElementById("btn-dl-json");

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function showHover(text) {
    if (!hoverPillEl) return;
    if (!text) {
      hoverPillEl.classList.add("hidden");
      return;
    }
    hoverPillEl.textContent = text;
    hoverPillEl.classList.remove("hidden");
  }

  async function dbListReplays() {
    try {
      const res = await extApi.runtime.sendMessage({ type: "LIST_REPLAYS" });
      if (res && res.ok) return res.replays || [];
    } catch (_err) {}
    if (LocalDb) return LocalDb.listReplays();
    return [];
  }

  async function dbGetReplay(gameId) {
    try {
      const res = await extApi.runtime.sendMessage({ type: "GET_REPLAY", gameId });
      if (res && res.ok) return res.replay || null;
    } catch (_err) {}
    if (LocalDb) return LocalDb.getReplay(gameId);
    return null;
  }

  async function dbSaveReplay(replay) {
    try {
      const res = await extApi.runtime.sendMessage({ type: "SAVE_REPLAY", replay });
      if (res && res.ok) return res.gameId;
    } catch (_err) {}
    if (LocalDb) return LocalDb.saveReplay(replay);
    return replay.gameId;
  }

  async function dbDeleteReplay(gameId) {
    try {
      const res = await extApi.runtime.sendMessage({ type: "DELETE_REPLAY", gameId });
      if (res && res.ok) return true;
    } catch (_err) {}
    if (LocalDb) return LocalDb.deleteReplay(gameId);
    return false;
  }

  function formatDate(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function renderLibrary() {
    const filtered = allSummaries.filter((item) => {
      if (activeFilter === "all") return true;
      if (activeFilter === "ranked") return item.isRanked || item.mode === "ranked";
      return item.mode === activeFilter;
    });

    libraryStatusEl.textContent = `${allSummaries.length} saved match${allSummaries.length === 1 ? "" : "es"}`;

    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent =
        allSummaries.length === 0
          ? "No games recorded yet. Play any match on Colonist.io or click Import .json."
          : "No games match this filter.";
      replayListEl.replaceChildren(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const item of filtered) {
      const card = document.createElement("div");
      card.className = "replay-item";
      if (currentReplay && currentReplay.gameId === item.gameId) {
        card.classList.add("selected");
      }

      const top = document.createElement("div");
      top.className = "replay-item-top";

      const leftMeta = document.createElement("div");
      leftMeta.style.display = "flex";
      leftMeta.style.alignItems = "center";
      leftMeta.style.gap = "6px";

      const modePill = document.createElement("span");
      const modeName = item.isRanked ? "ranked" : item.mode || "game";
      modePill.className = `replay-mode-pill mode-${modeName}`;
      modePill.textContent = modeName;

      const dateEl = document.createElement("span");
      dateEl.className = "replay-item-date";
      dateEl.textContent = formatDate(item.recordedAt);

      leftMeta.append(modePill, dateEl);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "replay-delete-btn";
      delBtn.textContent = "×";
      delBtn.title = "Delete replay";
      delBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        await dbDeleteReplay(item.gameId);
        if (currentReplay && currentReplay.gameId === item.gameId) {
          currentReplay = null;
          renderAll();
        }
        await refreshLibrary(false);
      });

      top.append(leftMeta, delBtn);

      const title = document.createElement("div");
      title.className = "replay-item-title";
      const finishStr = item.localFinishRank ? `#${item.localFinishRank}` : "";
      const winStr = item.completed ? `Winner: ${item.winner || "?"}` : "In progress / Partial";
      title.textContent = `${finishStr ? `${finishStr} • ` : ""}${winStr} (${item.totalTurns || 0}T)`;

      const playersRow = document.createElement("div");
      playersRow.className = "replay-item-players";
      for (const p of item.playersSummary || []) {
        const chip = document.createElement("span");
        chip.className = "player-chip";
        const dot = document.createElement("span");
        dot.className = "color-dot";
        dot.style.backgroundColor = p.colorHex || "#94a3b8";
        const label = document.createElement("span");
        label.textContent = `${p.username} (${p.finalVP})`;
        chip.append(dot, label);
        playersRow.appendChild(chip);
      }

      card.append(top, title, playersRow);
      card.addEventListener("click", () => selectReplay(item.gameId));
      frag.appendChild(card);
    }

    replayListEl.replaceChildren(frag);
  }

  async function selectReplay(gameId) {
    stopPlayback();
    const loaded = await dbGetReplay(gameId);
    if (!loaded) return;
    currentReplay = loaded;
    currentStepIdx = 0;
    renderLibrary();
    renderAll();
  }

  async function refreshLibrary(autoSelectFirst = true) {
    allSummaries = await dbListReplays();
    const params = new URLSearchParams(window.location.search);
    const requestedId = params.get("gameId");

    if (requestedId && (!currentReplay || currentReplay.gameId !== requestedId)) {
      const exists = allSummaries.some((s) => s.gameId === requestedId);
      if (exists) {
        await selectReplay(requestedId);
        return;
      }
    }

    if (autoSelectFirst && !currentReplay && allSummaries.length > 0) {
      await selectReplay(allSummaries[0].gameId);
      return;
    }

    renderLibrary();
    renderAll();
  }

  function renderBoard() {
    boardSvgEl.replaceChildren();
    if (!currentReplay || !currentReplay.board) {
      boardSvgEl.setAttribute("viewBox", "-260 -240 520 480");
      return;
    }

    const board = currentReplay.board;
    const step = currentReplay.steps && currentReplay.steps[currentStepIdx]
      ? currentReplay.steps[currentStepIdx]
      : null;

    const hexes = board.hexes || [];
    const corners = board.corners || [];
    const edges = board.edges || [];
    const ports = board.ports || [];

    const hexByIndex = new Map(hexes.map((h) => [h.index, h]));
    const cornerByIndex = new Map(corners.map((c) => [c.index, c]));

    // Auto-compute SVG viewBox
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const c of corners) {
      const px = c.px * HEX_RADIUS;
      const py = c.py * HEX_RADIUS;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    if (!Number.isFinite(minX)) {
      minX = -220;
      maxX = 220;
      minY = -200;
      maxY = 200;
    }
    const pad = HEX_RADIUS * 1.15;
    boardSvgEl.setAttribute(
      "viewBox",
      `${(minX - pad).toFixed(1)} ${(minY - pad).toFixed(1)} ${(maxX - minX + pad * 2).toFixed(1)} ${(maxY - minY + pad * 2).toFixed(1)}`
    );

    const playerColorById = new Map((currentReplay.players || []).map((p) => [p.color, p.colorHex]));

    // 1. Hex tiles
    const hexGroup = svgEl("g");
    for (const hex of hexes) {
      const cx = hex.px * HEX_RADIUS;
      const cy = hex.py * HEX_RADIUS;
      const pts = [];
      for (let i = 0; i < 6; i++) {
        const ang = ((-90 + i * 60) * Math.PI) / 180;
        pts.push(`${(cx + (HEX_RADIUS - 1.2) * Math.cos(ang)).toFixed(2)},${(cy + (HEX_RADIUS - 1.2) * Math.sin(ang)).toFixed(2)}`);
      }
      const isRobbed = step && step.robberTileIndex === hex.index;
      const poly = svgEl("polygon", {
        points: pts.join(" "),
        fill: TILE_FILLS[hex.resource] || "#374151",
        stroke: isRobbed ? "#f59e0b" : "#0b0b0c",
        "stroke-width": isRobbed ? 3 : 2
      });
      poly.style.cursor = "pointer";
      poly.addEventListener("mouseenter", () => showHover(`${hex.id} • ${hex.label}${hex.pips ? ` (${hex.pips} pips)` : ""}${isRobbed ? " [ROBBED]" : ""}`));
      poly.addEventListener("mouseleave", () => showHover(""));
      hexGroup.appendChild(poly);

      if (hex.diceNumber > 0) {
        const isHot = hex.diceNumber === 6 || hex.diceNumber === 8;
        const disc = svgEl("circle", {
          cx,
          cy,
          r: 15,
          fill: "#ebe2cf",
          stroke: isRobbed ? "#f59e0b" : "rgba(0,0,0,0.45)",
          "stroke-width": isRobbed ? 2.4 : 1.2
        });
        const numText = svgEl("text", {
          x: cx,
          y: cy + 3,
          "text-anchor": "middle",
          "font-size": isHot ? 14 : 13,
          "font-weight": 800,
          fill: isHot ? "#dc2626" : "#18181b"
        });
        numText.textContent = String(hex.diceNumber);

        const pipDots = svgEl("text", {
          x: cx,
          y: cy + 11.5,
          "text-anchor": "middle",
          "font-size": 7,
          "letter-spacing": 1,
          fill: isHot ? "#dc2626" : "#3f3f46"
        });
        pipDots.textContent = "•".repeat(hex.pips || 0);
        hexGroup.append(disc, numText, pipDots);
      }

      if (isRobbed) {
        const ring = svgEl("circle", {
          cx: cx + 17,
          cy: cy - 17,
          r: 10,
          fill: "#18181b",
          stroke: "#f59e0b",
          "stroke-width": 2
        });
        const rTxt = svgEl("text", {
          x: cx + 17,
          y: cy - 13.5,
          "text-anchor": "middle",
          "font-size": 10,
          "font-weight": 800,
          fill: "#fbbf24"
        });
        rTxt.textContent = "R";
        hexGroup.append(ring, rTxt);
      }
    }
    boardSvgEl.appendChild(hexGroup);

    // 2. Ports
    const portGroup = svgEl("g");
    for (const pt of ports) {
      if (!pt.cornerIndices || pt.cornerIndices.length < 2) continue;
      const c1 = cornerByIndex.get(pt.cornerIndices[0]);
      const c2 = cornerByIndex.get(pt.cornerIndices[1]);
      if (!c1 || !c2) continue;
      const mx = ((c1.px + c2.px) / 2) * HEX_RADIUS;
      const my = ((c1.py + c2.py) / 2) * HEX_RADIUS;
      const dist = Math.hypot(mx, my) || 1;
      const ox = mx + (mx / dist) * 24;
      const oy = my + (my / dist) * 24;

      for (const c of [c1, c2]) {
        portGroup.appendChild(
          svgEl("line", {
            x1: c.px * HEX_RADIUS,
            y1: c.py * HEX_RADIUS,
            x2: ox,
            y2: oy,
            stroke: "rgba(255,255,255,0.28)",
            "stroke-width": 1.5,
            "stroke-dasharray": "3 2"
          })
        );
      }

      const badge = svgEl("rect", {
        x: ox - 24,
        y: oy - 10,
        width: 48,
        height: 20,
        rx: 10,
        fill: "#18181b",
        stroke: "rgba(255,255,255,0.25)",
        "stroke-width": 1.2
      });
      const label = svgEl("text", {
        x: ox,
        y: oy + 3.5,
        "text-anchor": "middle",
        "font-size": 9.5,
        "font-weight": 700,
        fill: "#e4e4e7"
      });
      label.textContent = pt.label;
      portGroup.append(badge, label);
    }
    boardSvgEl.appendChild(portGroup);

    // 3. Roads / Edges
    const edgeGroup = svgEl("g");
    const stepEdges = (step && step.board && step.board.edges) || {};
    for (const edge of edges) {
      const st = stepEdges[edge.index] || stepEdges[String(edge.index)];
      if (!st || !st.owner) continue;
      if (!edge.cornerIndices || edge.cornerIndices.length < 2) continue;
      const c1 = cornerByIndex.get(edge.cornerIndices[0]);
      const c2 = cornerByIndex.get(edge.cornerIndices[1]);
      if (!c1 || !c2) continue;

      const x1 = c1.px * HEX_RADIUS;
      const y1 = c1.py * HEX_RADIUS;
      const x2 = c2.px * HEX_RADIUS;
      const y2 = c2.py * HEX_RADIUS;
      const col = playerColorById.get(st.owner) || "#f4f4f6";

      edgeGroup.appendChild(
        svgEl("line", {
          x1,
          y1,
          x2,
          y2,
          stroke: "#09090b",
          "stroke-width": 8.5,
          "stroke-linecap": "round"
        })
      );
      edgeGroup.appendChild(
        svgEl("line", {
          x1,
          y1,
          x2,
          y2,
          stroke: col,
          "stroke-width": 5.2,
          "stroke-linecap": "round"
        })
      );
    }
    boardSvgEl.appendChild(edgeGroup);

    // 4. Draft alternatives hint (when viewing an initial settlement pick)
    const draftGroup = svgEl("g");
    if (step && Array.isArray(currentReplay.initialDraft)) {
      const matchingPick = currentReplay.initialDraft.find((d) => d.step === step.step);
      if (matchingPick && Array.isArray(matchingPick.topOpenAlternatives)) {
        matchingPick.topOpenAlternatives.slice(0, 3).forEach((alt, idx) => {
          const c = cornerByIndex.get(alt.cornerIndex);
          if (!c) return;
          const ax = c.px * HEX_RADIUS;
          const ay = c.py * HEX_RADIUS;
          const ring = svgEl("circle", {
            cx: ax,
            cy: ay,
            r: 10,
            fill: "rgba(38,148,254,0.16)",
            stroke: "#4ea8ff",
            "stroke-width": 1.6,
            "stroke-dasharray": "3 2"
          });
          const num = svgEl("text", {
            x: ax,
            y: ay + 3.5,
            "text-anchor": "middle",
            "font-size": 9.5,
            "font-weight": 800,
            fill: "#93c5fd"
          });
          num.textContent = String(idx + 1);
          ring.addEventListener("mouseenter", () => showHover(`Alt #${idx + 1}: ${alt.label}`));
          ring.addEventListener("mouseleave", () => showHover(""));
          draftGroup.append(ring, num);
        });
      }
    }
    boardSvgEl.appendChild(draftGroup);

    // 5. Buildings / Corners
    const cornerGroup = svgEl("g");
    const stepCorners = (step && step.board && step.board.corners) || {};
    for (const corner of corners) {
      const st = stepCorners[corner.index] || stepCorners[String(corner.index)];
      if (!st || !st.owner) continue;
      const cx = corner.px * HEX_RADIUS;
      const cy = corner.py * HEX_RADIUS;
      const col = playerColorById.get(st.owner) || "#f4f4f6";

      if (st.type === "city") {
        const pts = [
          `${cx - 10},${cy + 8}`,
          `${cx - 10},${cy - 3}`,
          `${cx - 4},${cy - 9}`,
          `${cx + 2},${cy - 3}`,
          `${cx + 2},${cy - 1}`,
          `${cx + 10},${cy - 1}`,
          `${cx + 10},${cy + 8}`
        ].join(" ");
        const poly = svgEl("polygon", {
          points: pts,
          fill: col,
          stroke: "#09090b",
          "stroke-width": 2.2,
          "stroke-linejoin": "round"
        });
        poly.addEventListener("mouseenter", () => showHover(`City • ${corner.label}`));
        poly.addEventListener("mouseleave", () => showHover(""));
        cornerGroup.appendChild(poly);
      } else {
        const pts = [
          `${cx},${cy - 9}`,
          `${cx + 8},${cy - 2}`,
          `${cx + 8},${cy + 7}`,
          `${cx - 8},${cy + 7}`,
          `${cx - 8},${cy - 2}`
        ].join(" ");
        const poly = svgEl("polygon", {
          points: pts,
          fill: col,
          stroke: "#09090b",
          "stroke-width": 2.2,
          "stroke-linejoin": "round"
        });
        poly.addEventListener("mouseenter", () => showHover(`Settlement • ${corner.label}`));
        poly.addEventListener("mouseleave", () => showHover(""));
        cornerGroup.appendChild(poly);
      }
    }
    boardSvgEl.appendChild(cornerGroup);
  }

  function renderTimelineTab(step) {
    const frag = document.createDocumentFragment();

    // Events at this step
    const evCard = document.createElement("div");
    evCard.className = "section-card";
    const evHead = document.createElement("div");
    evHead.className = "section-heading";
    const diceTag = step.dice ? ` • Dice: ${step.dice[0]}+${step.dice[1]} = ${step.dice[0] + step.dice[1]}` : "";
    evHead.textContent = `Turn ${step.turn} (${step.phase})${diceTag}`;
    evCard.appendChild(evHead);

    const evList = document.createElement("div");
    evList.className = "event-list";
    for (const ev of step.events || []) {
      const line = document.createElement("div");
      line.className = "event-line";
      line.textContent = Engine.formatEventForMarkdown(ev).replace(/\*\*/g, "");
      evList.appendChild(line);
    }
    if (!step.events || step.events.length === 0) {
      const line = document.createElement("div");
      line.className = "event-line";
      line.textContent = `Turn state update (${step.activeName || "Game"})`;
      evList.appendChild(line);
    }
    evCard.appendChild(evList);
    frag.appendChild(evCard);

    // Local Player Hand
    const localColor = currentReplay.meta.localPlayerColor;
    const localStepRow = (step.players || []).find((p) => p.color === localColor);
    if (localStepRow && localStepRow.hand) {
      const handCard = document.createElement("div");
      handCard.className = "section-card";
      const hHead = document.createElement("div");
      hHead.className = "section-heading";
      hHead.textContent = `${currentReplay.meta.localPlayer || "Your"} Hand (${localStepRow.resCount} cards)`;
      const chips = document.createElement("div");
      chips.className = "hand-chips";
      const entries = Object.entries(localStepRow.hand).filter(([, n]) => n > 0);
      if (entries.length === 0) {
        const emptyChip = document.createElement("span");
        emptyChip.className = "res-chip";
        emptyChip.textContent = "Empty hand";
        chips.appendChild(emptyChip);
      } else {
        for (const [res, count] of entries) {
          const chip = document.createElement("span");
          chip.className = "res-chip";
          chip.textContent = `${count} ${Engine.RESOURCE_LABELS[res] || res}`;
          chips.appendChild(chip);
        }
      }
      handCard.append(hHead, chips);
      frag.appendChild(handCard);
    }

    // Scoreboard
    const sbCard = document.createElement("div");
    sbCard.className = "section-card";
    const sbHead = document.createElement("div");
    sbHead.className = "section-heading";
    sbHead.textContent = "Table State";

    const table = document.createElement("table");
    table.className = "scoreboard-table";
    const thead = document.createElement("thead");
    const trH = document.createElement("tr");
    for (const label of ["Player", "VP", "Res", "Dev", "Kn", "Rd", "Win%"]) {
      const th = document.createElement("th");
      th.textContent = label;
      trH.appendChild(th);
    }
    thead.appendChild(trH);

    const tbody = document.createElement("tbody");
    for (const sp of step.players || []) {
      const pMeta = (currentReplay.players || []).find((p) => p.color === sp.color);
      const tr = document.createElement("tr");
      if (sp.color === step.activeColor) tr.classList.add("row-active");
      if (pMeta && pMeta.isLocal) tr.classList.add("row-local");

      const tdName = document.createElement("td");
      tdName.style.display = "flex";
      tdName.style.alignItems = "center";
      tdName.style.gap = "5px";
      const dot = document.createElement("span");
      dot.className = "color-dot";
      dot.style.backgroundColor = pMeta ? pMeta.colorHex : "#94a3b8";
      const nm = document.createElement("span");
      nm.textContent = pMeta ? pMeta.username : `P${sp.color}`;
      tdName.append(dot, nm);

      const vals = [
        sp.vp,
        sp.resCount,
        sp.devCount,
        sp.knights,
        sp.roadLen,
        typeof sp.winProb === "number" ? `${sp.winProb}%` : "—"
      ];
      tr.appendChild(tdName);
      for (const v of vals) {
        const td = document.createElement("td");
        td.textContent = String(v);
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.append(thead, tbody);
    sbCard.append(sbHead, table);
    frag.appendChild(sbCard);

    if (step.activeOffers && step.activeOffers.length > 0) {
      const trCard = document.createElement("div");
      trCard.className = "section-card";
      const trHead = document.createElement("div");
      trHead.className = "section-heading";
      trHead.textContent = "Open Trade Offers";
      trCard.appendChild(trHead);
      for (const off of step.activeOffers) {
        const pMeta = (currentReplay.players || []).find((p) => p.color === off.creator);
        const line = document.createElement("div");
        line.className = "event-line";
        line.textContent = `${pMeta ? pMeta.username : `P${off.creator}`}: [${Engine.formatCardCountString(off.offered)}] → [${Engine.formatCardCountString(off.wanted)}]`;
        trCard.appendChild(line);
      }
      frag.appendChild(trCard);
    }

    return frag;
  }

  function renderDraftTab() {
    const frag = document.createDocumentFragment();
    const picks = currentReplay.initialDraft || [];
    if (picks.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No initial placement draft picks captured (match may have joined mid-game).";
      frag.appendChild(empty);
      return frag;
    }

    for (const pick of picks) {
      const card = document.createElement("div");
      card.className = "draft-pick-card";
      if (pick.isLocal) card.classList.add("is-local");

      const top = document.createElement("div");
      top.style.fontWeight = "700";
      top.textContent = `#${pick.pickNumber} ${pick.playerName}${pick.isLocal ? " (You)" : ""} — ${pick.decisionSec}s`;

      const loc = document.createElement("div");
      loc.textContent = `Settled: ${pick.label}${pick.roadPointingToward ? ` • Road → ${pick.roadPointingToward}` : ""}`;

      card.append(top, loc);

      if (pick.topOpenAlternatives && pick.topOpenAlternatives.length > 0) {
        const alt = document.createElement("div");
        alt.className = "draft-alt-list";
        alt.textContent = `Open alts: ${pick.topOpenAlternatives.slice(0, 3).map((a) => a.label).join(" | ")}`;
        card.appendChild(alt);
      }

      card.style.cursor = "pointer";
      card.addEventListener("click", () => goToStep(pick.step));
      frag.appendChild(card);
    }

    // Starting production table
    const prodCard = document.createElement("div");
    prodCard.className = "section-card";
    const prodHead = document.createElement("div");
    prodHead.className = "section-heading";
    prodHead.textContent = "Draft Production Pips";
    const table = document.createElement("table");
    table.className = "scoreboard-table";
    const thead = document.createElement("thead");
    const trH = document.createElement("tr");
    for (const lbl of ["Player", "W", "B", "S", "Wh", "O", "Tot"]) {
      const th = document.createElement("th");
      th.textContent = lbl;
      trH.appendChild(th);
    }
    thead.appendChild(trH);
    const tbody = document.createElement("tbody");
    for (const p of currentReplay.players || []) {
      const sp = p.startingProduction;
      if (!sp) continue;
      const tr = document.createElement("tr");
      if (p.isLocal) tr.classList.add("row-local");
      const pb = sp.pipsByResource;
      const cells = [p.username, pb.lumber, pb.brick, pb.wool, pb.grain, pb.ore, sp.totalPips];
      for (const c of cells) {
        const td = document.createElement("td");
        td.textContent = String(c);
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.append(thead, tbody);
    prodCard.append(prodHead, table);
    frag.appendChild(prodCard);

    return frag;
  }

  function renderMomentsTab() {
    const frag = document.createDocumentFragment();
    const moments = currentReplay.keyMoments || [];
    if (moments.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No high-impact key moments flagged in this match yet.";
      frag.appendChild(empty);
      return frag;
    }

    for (const km of moments) {
      const card = document.createElement("div");
      card.className = "moment-card";
      const meta = document.createElement("div");
      meta.className = "moment-meta";
      const left = document.createElement("span");
      left.textContent = `Turn ${km.turn} • Step ${km.step + 1}`;
      const right = document.createElement("span");
      right.className = `impact-${km.impact || "medium"}`;
      right.textContent = String(km.impact || "medium").toUpperCase();
      meta.append(left, right);

      const summary = document.createElement("div");
      summary.textContent = km.summary;
      card.append(meta, summary);
      card.addEventListener("click", () => goToStep(km.step));
      frag.appendChild(card);
    }
    return frag;
  }

  function renderPromptTab() {
    const pre = document.createElement("pre");
    pre.className = "prompt-pre";
    pre.textContent = Engine.formatCoachingMarkdown(currentReplay);
    return pre;
  }

  function renderInspector() {
    inspectorBodyEl.replaceChildren();
    if (!currentReplay) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "Select a recorded game on the left to inspect its timeline, draft analysis, key moments, and LLM coaching dossier.";
      inspectorBodyEl.appendChild(empty);
      return;
    }

    const step = currentReplay.steps && currentReplay.steps[currentStepIdx]
      ? currentReplay.steps[currentStepIdx]
      : { turn: 0, phase: "unknown", events: [], players: [] };

    if (activeTab === "timeline") {
      inspectorBodyEl.appendChild(renderTimelineTab(step));
    } else if (activeTab === "draft") {
      inspectorBodyEl.appendChild(renderDraftTab());
    } else if (activeTab === "moments") {
      inspectorBodyEl.appendChild(renderMomentsTab());
    } else {
      inspectorBodyEl.appendChild(renderPromptTab());
    }
  }

  function renderAll() {
    const hasReplay = Boolean(currentReplay && Array.isArray(currentReplay.steps) && currentReplay.steps.length > 0);
    btnCopyMd.disabled = !hasReplay;
    btnDlMd.disabled = !hasReplay;
    btnDlJson.disabled = !hasReplay;

    const total = hasReplay ? currentReplay.steps.length : 0;
    scrubberEl.max = String(Math.max(0, total - 1));
    scrubberEl.value = String(currentStepIdx);
    stepCounterEl.textContent = hasReplay ? `Step ${currentStepIdx + 1} / ${total}` : "Step 0 / 0";

    if (hasReplay) {
      const m = currentReplay.meta || {};
      const modeText = m.isRanked ? "Ranked 4P" : `${(m.mode || "Game").toUpperCase()} 4P`;
      matchTitleEl.textContent = `${modeText} — ${m.completed ? `Winner: ${m.winner}` : "Partial / In Progress"}`;
      matchMetaEl.textContent = `${formatDate(currentReplay.recordedAt)} • ${m.totalTurns} turns • ${currentReplay.diceStats ? currentReplay.diceStats.totalRolls : 0} rolls${m.localPlayer ? ` • Playing as ${m.localPlayer}` : ""}`;
    } else {
      matchTitleEl.textContent = "Select or import a recorded game";
      matchMetaEl.textContent = "Games played on Colonist.io are recorded automatically via WebSocket capture.";
    }

    renderBoard();
    renderInspector();
  }

  function goToStep(idx) {
    if (!currentReplay || !Array.isArray(currentReplay.steps) || currentReplay.steps.length === 0) return;
    currentStepIdx = Math.max(0, Math.min(currentReplay.steps.length - 1, idx));
    renderAll();
  }

  function stopPlayback() {
    if (playTimer) {
      clearInterval(playTimer);
      playTimer = null;
    }
    btnPlayPause.textContent = "▶ Play";
  }

  function togglePlayback() {
    if (!currentReplay || !currentReplay.steps || currentReplay.steps.length === 0) return;
    if (playTimer) {
      stopPlayback();
      return;
    }
    if (currentStepIdx >= currentReplay.steps.length - 1) {
      currentStepIdx = 0;
    }
    btnPlayPause.textContent = "⏸ Pause";
    const intervalMs = Math.round(900 / playSpeed);
    playTimer = setInterval(() => {
      if (!currentReplay || currentStepIdx >= currentReplay.steps.length - 1) {
        stopPlayback();
        return;
      }
      goToStep(currentStepIdx + 1);
    }, intervalMs);
  }

  function downloadText(filename, text, mime) {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Event bindings
  document.querySelectorAll(".filter-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll(".filter-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      activeFilter = chip.getAttribute("data-filter") || "all";
      renderLibrary();
    });
  });

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeTab = btn.getAttribute("data-tab") || "timeline";
      renderInspector();
    });
  });

  scrubberEl.addEventListener("input", () => {
    stopPlayback();
    goToStep(Number.parseInt(scrubberEl.value, 10) || 0);
  });

  btnStepFirst.addEventListener("click", () => {
    stopPlayback();
    goToStep(0);
  });
  btnStepPrev.addEventListener("click", () => {
    stopPlayback();
    goToStep(currentStepIdx - 1);
  });
  btnStepNext.addEventListener("click", () => {
    stopPlayback();
    goToStep(currentStepIdx + 1);
  });
  btnStepLast.addEventListener("click", () => {
    stopPlayback();
    if (currentReplay && currentReplay.steps) goToStep(currentReplay.steps.length - 1);
  });
  btnPlayPause.addEventListener("click", togglePlayback);

  btnSpeed.addEventListener("click", () => {
    playSpeed = playSpeed === 1 ? 2 : playSpeed === 2 ? 4 : 1;
    btnSpeed.textContent = `${playSpeed}x`;
    if (playTimer) {
      stopPlayback();
      togglePlayback();
    }
  });

  btnJumpStart.addEventListener("click", () => {
    stopPlayback();
    goToStep(0);
  });
  btnJumpDraft.addEventListener("click", () => {
    if (!currentReplay || !currentReplay.steps) return;
    stopPlayback();
    const idx = currentReplay.steps.findIndex((s) => s.phase !== "initial_placement");
    goToStep(idx >= 0 ? idx : currentReplay.steps.length - 1);
  });
  btnJumpEnd.addEventListener("click", () => {
    if (!currentReplay || !currentReplay.steps) return;
    stopPlayback();
    goToStep(currentReplay.steps.length - 1);
  });

  btnCopyMd.addEventListener("click", async () => {
    if (!currentReplay) return;
    const md = Engine.formatCoachingMarkdown(currentReplay);
    try {
      await navigator.clipboard.writeText(md);
      btnCopyMd.textContent = "Copied Coaching Prompt!";
      setTimeout(() => {
        btnCopyMd.textContent = "Copy LLM Coach Prompt";
      }, 1800);
    } catch (_err) {
      downloadText(`${currentReplay.gameId}-coach.md`, md, "text/markdown");
    }
  });

  btnDlMd.addEventListener("click", () => {
    if (!currentReplay) return;
    const md = Engine.formatCoachingMarkdown(currentReplay);
    downloadText(`${currentReplay.gameId}-coach.md`, md, "text/markdown");
  });

  btnDlJson.addEventListener("click", () => {
    if (!currentReplay) return;
    downloadText(
      `${currentReplay.gameId}.colonist-replay.json`,
      JSON.stringify(currentReplay, null, 2),
      "application/json"
    );
  });

  refreshBtnEl.addEventListener("click", () => refreshLibrary(false));

  importInputEl.addEventListener("change", async () => {
    const file = importInputEl.files && importInputEl.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || !parsed.board || !Array.isArray(parsed.steps)) {
        throw new Error("Invalid Colonist replay JSON structure");
      }
      if (!parsed.gameId) {
        parsed.gameId = `imported_${Date.now()}`;
      }
      await dbSaveReplay(parsed);
      currentReplay = parsed;
      currentStepIdx = 0;
      await refreshLibrary(false);
    } catch (err) {
      matchMetaEl.textContent = `Import failed: ${err ? err.message : "invalid JSON"}`;
    } finally {
      importInputEl.value = "";
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
    if (e.code === "ArrowLeft") {
      e.preventDefault();
      stopPlayback();
      goToStep(currentStepIdx - 1);
    } else if (e.code === "ArrowRight") {
      e.preventDefault();
      stopPlayback();
      goToStep(currentStepIdx + 1);
    } else if (e.code === "Space") {
      e.preventDefault();
      togglePlayback();
    }
  });

  refreshLibrary(true);
})();
