# ColonistCoach (Firefox Extension v5.0)

Play [Colonist.io](https://colonist.io) in ad-free fullscreen with a pop-out **Ranks & Unplayed Dev Cards** drawer and automatic game replay recording for coaching analysis (no card counting or resource tracking).

## Features
- **Ad-Free True Fullscreen & Theater Mode**: Hides ad containers (`#in_game_ad_*`, banner wrappers) cleanly and provides native Fullscreen (`Alt+Shift+F`) plus Theater Mode.
- **Pop-Out 4P Ranks & Unplayed Dev Cards Drawer**: Tucked neatly on the left edge (`RANKS` handle or `Alt+Shift+C`), styled in **Meta Astryx** dark mode:
  - **4P Ranked Tier & MMR**: Automatically looks up each human player's current-season 4P Ranked division, MMR, Global rank, games played, and win rate from Colonist's public profile API (plus an optional preference to dock compact rank badges beside player cards).
  - **Unplayed Dev Cards**: Displays the exact remaining copies out of the 25-card development deck (`Knight 14`, `Road Building 2`, `Year of Plenty 2`, `Monopoly 2`, `Victory Point 5`) as cards are played.
- **Agentic Game Recorder & Visual Replay Hub**: Automatically records matches via live WebSocket state diffs (`REC` badge when active). Open **Replays & Coach** (from the drawer footer or extension popup) to scrub any game turn-by-turn on the reconstructed hex board.
- **LLM Coaching Dossier Export (`.md` & `.json`)**: Export any match as a structured **LLM Coaching Markdown** prompt (initial placement draft vs. legal open alternatives, starting pip profile, robber block values, trades, 7-card discards, key moments, and turn-by-turn events) or full **Agentic Replay JSON**.

## Install in Firefox
### Temporary (for testing / local use)
1. Open Firefox and go to `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Select `manifest.json` inside `colonistcoach/`.

### Permanent (Firefox Developer Edition / Nightly, or signed `.xpi`)
- Standard Firefox Release requires extensions to be signed by Mozilla (`addons.mozilla.org` or `web-ext sign`).
- In Firefox Developer Edition / Nightly, set `xpinstall.signatures.required` to `false` in `about:config`, then install `colonistcoach.xpi` via `about:addons` → **Install Add-on From File…**.

## Automatic Firefox Updates via GitHub + Mozilla AMO (Unlisted)
Once you push this folder to a **public GitHub repository**:
1. Point `manifest.json` at your GitHub repo:
   ```bash
   node scripts/set-github-repo.js <your-github-username> <repo-name>
   ```
2. On [addons.mozilla.org/developers/addon/api/key/](https://addons.mozilla.org/developers/addon/api/key/), generate API credentials and save them in your GitHub repo **Settings → Secrets and variables → Actions** as:
   - `AMO_JWT_ISSUER`
   - `AMO_JWT_SECRET`
3. Trigger a release (or edit `"version"` in `manifest.json` right on GitHub!). The workflow in `.github/workflows/release.yml` automatically signs an unlisted `.xpi`, publishes a GitHub Release, and updates `updates.json` so Firefox auto-updates whenever you bump the version.
