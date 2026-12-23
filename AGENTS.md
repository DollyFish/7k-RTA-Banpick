# AGENTS.md — 7K RTA Draft

Instructions for coding agents (Codex, etc.) working in this repository.

## What this project is

A single-page ban/pick draft tool for **Seven Knights Rebirth RTA**, hosted as a static site (GitHub Pages).
The project is organized into three static files: **`index.html`** (structure), **`style.css`** (styling), and **`main.js`** (draft logic & networking) (no build step, no framework, no backend).

Roles (`seat`):

| `seat` | Role | Can do |
|---|---|---|
| `-1` | Local mode ("เล่นเครื่องเดียว") | One device plays both sides (`playerSide()` not used; direct turn control). No network. |
| `2` (`HOST`) | Spectator / room owner | Creates the room, owns the authoritative state, configures room rules/presets/Global Ban, sets player names, assigns which invite slot plays Blue/Red (`sideSlots`), starts/resets drafts, selects round winner & adjusts Best-of series scores, renews invite links. **Never picks heroes.** |
| `0` | Participant invite slot 0 | Joins only via link `#join=<CODE>.0.<token>`. Plays whichever team side (`playerSide() = sideSlots.indexOf(0)`, Blue `0` or Red `1`) the host assigned to slot `0`. |
| `1` | Participant invite slot 1 | Joins only via link `#join=<CODE>.1.<token>`. Plays whichever team side (`playerSide() = sideSlots.indexOf(1)`, Blue `0` or Red `1`) the host assigned to slot `1`. |

The user-facing UI text is **Thai**. Keep all new UI strings in Thai and match the existing tone.

## Hard requirements (do not break)

1. **Only 2 players can join, and only via invite links.** There is no join-by-room-code UI. Each link carries a secret token for one participant slot (`0` or `1`).
2. **One link = one person.** The first client (`cid`) to use a slot's token is bound to that slot (`bound[slot]`). Any other `cid` using the same link is rejected with a `denied` message.
3. **The spectator is authoritative.** Players only send intents (`preview`, `move`); the host validates everything (including turn ownership via `sideSlots.indexOf(channel.slot)`) and broadcasts the full state. Never let a player mutate state directly.
4. **Draft turn timer pauses when either player is disconnected** (`networkReady` is false on the host → `deadline = null`). Once the draft finishes (`!current()`), the optional post-draft **Match Up countdown (`matchDeadline`) continues running** even if players switch away or disconnect.
5. **Draft phase structure stays consistent** inside `computeDraftPlan(raw)`: 6 fixed hero Pick phases (`Pick 1`..`Pick 6`: `1`, `2-2`, `1`, `1`, `2`, `1`), configurable alternating 1-by-1 Ban phases (`banGroups(cfg.ban1)` and `banGroups(cfg.ban2)`), and optional alternating Pet Ban (`banGroups(cfg.petBan)` either `"after-ban2"` or `"end"`). Built-in preset `"เสนนท์ คัพ"` (`DEFAULT_CONFIG`) defaults to `ban1: 2, ban2: 1, banSeconds: 60, pickSeconds: 60, matchSeconds: 300, bestOf: 1, petBan: 0, petBanTiming: "after-ban2", playerGlobalBan: false, globalBans: ["fai"]`.
6. Keep it as **clean static files** that work on GitHub Pages. No bundlers, no npm runtime deps, no server code.

## Architecture overview (inside `index.html`, `main.js`, and `style.css`)

### Draft core & room configuration (`main.js`)
- Config & Presets:
  - `DEFAULT_PRESET_ID = "sennon-cup"` (`"เสนนท์ คัพ"`), `DEFAULT_CONFIG`, `sanitizeConfig(raw)`, `isValidConfigPayload(raw)`, `normalizeBestOf(rawVal)`, `configsEqual(a, b)`.
  - Custom presets persisted read-only in `localStorage` (`presetStoreKey = "7k-rta-presets"`, loaded into `customPresets`); saving new presets and deleting existing presets is disabled in the UI, leaving `"เสนนท์ คัพ"` (`DEFAULT_PRESET_ID`) as the standard default (`#preset-reset-btn` restores defaults).
  - `computeDraftPlan(raw)` / `applyConfig(raw)` expands `roomConfig` into `phases` and `turns` (`{side, action, phase, count, entity}`, where `entity` is `"hero"` or `"pet"`), plus `turnEnds` (valid history lengths), `totalBans`, `totalPetBans`, `heroTurnsCount`, `petTurnsCount`.
- Series & Competitor state:
  - `competitors`: `[{ name, score, globalBans }, { name, score, globalBans }]` keyed by invite slot (`0` / `1`), validated by `sanitizeCompetitors()` and `isValidCompetitorsPayload()`.
  - `sideSlots`: `[blueSlot, redSlot]` permutation (`validPermutation()`), synced into `playerNames` via `syncPlayerNames()`. Swapping sides moves the player's name, score, invite slot binding, and personal `globalBans` together.
  - `roundNumber`, `roundWinner`, `winsNeeded()`, `seriesWinnerSlot()`, `assignSide(side, slot)`, `adjustScore(side, delta)`, `pickRoundWinner(side)`, `prepareNextRound()`, `resetSeries()`.
- Global Ban:
  - Room-wide: `isGlobalBanned(heroOrId, cfg)` checks `globalBans` (hero IDs), `globalBanClasses` (`heroTypes`), and `globalBanTiers` (`rarity`). Blocks both Ban and Pick for those heroes.
  - Per-player (`roomConfig.playerGlobalBan`): `isPersonalGlobalBanned(heroOrId, slot)` blocks only Pick (`action === "เลือก"`) for that specific competitor (`isHeroBannedForTurn(...)`). `prepareNextRound()` automatically appends heroes picked by each player in the finished round into their `competitors[slot].globalBans`.
- Draft state & timers:
  - `moves` (ordered array of hero/pet IDs matching `turns[i].entity`), `revision` (incremented on every state change), `started`, `selected` (local turn selection), `remoteSelected[2]` (host live preview indexed by side `0|1`).
  - `current()` = the turn at `moves.length`; `presentedMoves()` = `reveal?.from ?? moves.length`.
  - Draft turn timer: `durationForTurn(turn)` (`banSeconds` / `pickSeconds` * 1000), `setCountdown(ms)`, `timeLeft()`, `deadline`, `pausedTime`. Keep `#timer` (`renderCountdown()`) in `MM:SS` for players/local and seconds for `HOST` (`spectator-draft`).
  - Post-draft Match Up timer: `roomConfig.matchSeconds` (`0..5999`, `0` hides it), `setMatchCountdown(ms)`, `matchTimeLeft()`, `matchDeadline`, `matchPausedTime`, formatted strictly as `MM:SS` in `renderMatchCountdown()` (`#match-timer`).
  - Pop-ups: `showReveal(revealDuration)` (`revealDuration = 2000`, `#draft-reveal`) after each confirmed move; `showTurnPopup(turn, moveIndex, turnPopupDuration)` (`turnPopupDuration = 3000`, `#turn-popup`) for non-spectator draft turns showing both sides' current task (`announcedTurn` prevents duplicate triggers).
  - On turn timeout (`tick()`), the host (or local mode) locks the current selection and **randomly fills** missing slots (excluding used, room Global Ban, and per-player Pick bans), then calls `advanceTurn()`.
  - `advanceTurn(ids)` appends `moves`, bumps `revision`, calls `showReveal(revealDuration)`, resets turn countdown (`setCountdown`), and starts Match Up countdown (`setMatchCountdown`) once `!current()`.
- Rendering:
  - `render()` → `renderLobby()`, `renderGlobalBanControls()`, `renderPhases()`, `panel(side)` (includes `.panel-turn-timer` on active non-spectator side and `.name-score` when `bestOf > 1`), `updatePool()`, `renderSelection()`, `renderCountdown()`, `renderBarBans()` (spectator top ban slots + `.bar-score` beside 1st ban slot when `bestOf > 1`), `renderSpectatorLive()`, `showMatch()` (Blue on top, Red on bottom, 9:16 portrait cards, non-scrolling viewport fit, `.match-head` with `#match-timer` + `#match-title`).
- Validation helpers: `validSelection(ids, turn, complete)`, `validHistory(history, targetTurns, targetEnds, cfg, slotMap, compList)`, `availableHeroCount()`, `availableHeroCountForSlot()`.

### Hero & Pet roster
- Loaded at runtime from **7K Atlas** inside a sandboxed hidden iframe (`loadAtlasRoster(isManual)` with cache-busting `?t=` query):
  - Heroes: `https://7katlas.com/COMBINE/codex_lite_heroes.js` (`HEROES`) → `putRoster(items, petItems, typeIcons)`.
  - Pets: `https://7katlas.com/COMBINE/pets-L.js` (`PETS_L`) and `https://7katlas.com/COMBINE/pets-R.js` (`PETS_R`) → `putPetRoster(petItems)`.
  - Role & frame metadata: `https://7katlas.com/hero-panel.js` (`HeroPanel.TYPE_ICON_FILE` mapped to `https://7katlas.com/images/classification/`, plus `HeroPanel.rarityBadgePath(tier)` mapped to `https://7katlas.com/images/heroes/frame/` for pool card top-right rarity frames; `#draft-reveal` and `#match-up` omit frames/type icons).
- `putRoster` / `putPetRoster` filters out `unreleased`, validates fields, sorts by rarity (`L++`, `L+`, `L`, `R`), assigns hero type (with `atlasFallbackTypes`), refreshes `#hero-types`, and builds pool buttons.
- Images must stay restricted to `https://7katlas.com/images/heroes/` (heroes & `frame/` rarity overlays), `https://7katlas.com/images/pets/` (pets), and `https://7katlas.com/images/classification/` (hero type icons).
- Players auto-join **after** rosters load (`putRoster` calls `joinRoom()`), because state/history validation needs `roster` and `petRoster`.

### Networking (PeerJS / WebRTC, public broker `0.peerjs.com`)
- PeerJS loaded from `cdn.jsdelivr.net/npm/peerjs@1.5.5`. Options in `peerOptions`.
- Room peer id = `roomPrefix + roomCode` (`"7k-rta-"` + 16 hex chars). Only the host registers this id.
- Invite link format: `<page-url>#join=<ROOMCODE>.<slot>.<token>.<hostPubB64>` — parsed by `joinPattern`. Built by `inviteLink(slot)`. `<hostPubB64>` carries the host's ECDSA P-256 public key so players can authenticate the real room owner via per-connection nonce challenge (`host-auth`).
- Host identity & room storage: each room generates a secret `hostKey` and ECDSA P-256 keypair (`ensureHostIdentity()`, fallback SHA-256 proof if `crypto.subtle` is absent). The copyable Owner ID (`encodeHostId()`, parsed by `hostIdPattern` / `parseHostIdInput()`) allows only the room owner to reopen/resume the room, and saved rooms are persisted in `localStorage` (`hostStoreKey` + `hostRoomsStoreKey`, up to 10 rooms).
- Client identity: `cid`, random per browser tab, stored in `sessionStorage` (survives reload in the same tab → seamless rejoin).

**Host-side functions:** `createRoom(saved)`, `openHostPeer()`, `hostData(channel, payload)`, `hostDropped(channel)`, `hostNetworkChanged()`, `sendState()`, `saveHost()`, `loadSavedRooms()`, `renderSavedRoomsBox()`, `resumeByHostId()`, `copyInvite(slot)`, `renewInvite(slot)`, `closeRoom()`, `deny(channel, text)`.
Host keeps: `roomCode`, `hostKey`, `hostPrivKey`, `hostPrivJwk`, `hostPubB64`, `tokens[2]`, `bound[2]` (cid per invite slot), `seatLinks[2]` (open DataConnection per invite slot), `remoteSelected[2]` (live previews indexed by draft side `0|1`), `online[2]` (indexed by invite slot).

**Player-side functions:** `joinRoom()`, `connectPlayer(channel)`, `handlePlayerPacket(channel, payload)`, `retryJoin(message)`. Player keeps `joinInfo` (`code`, `side`, `token`, `auth`), `link`, `stopped` (true after verified `denied`/`closed` → no more retries), `playerSide()`.

**Shared:** `closeEverything()`, `localMode(message)`, `isPlayer()`, `sha256Hex()`, `deriveSlotToken()`, `signHostChallenge()`, `verifyHostChallenge()`.

### Message protocol (JSON over PeerJS DataConnection, `serialization: "json"`)

Player → Host:
| kind | fields | meaning |
|---|---|---|
| `hello` | `cid, side, token, nonce` | first message (`side` carries invite slot `0|1`, `nonce` is per-channel random challenge); host checks token + slot binding and replies with signed `host-auth` |
| `preview` | `ids, revision` | current tentative selection (host maps `channel.slot` → `sideSlots.indexOf(slot)`, shows to spectator only, also used for timeout lock) |
| `move` | `ids, revision` | confirm selection for the current turn |
| `ping` | — | heartbeat |

Host → Player:
| kind | fields | meaning |
|---|---|---|
| `host-auth` | `nonce, sig` | ECDSA P-256 signature over `<roomCode>:<slot>:<nonce>`; player rejects `state`/`denied`/`closed` until `hostVerified === true` |
| `state` | `moves, revision, playerNames, competitors, sideSlots, roundNumber, roundWinner, started, remaining, matchRemaining, revealRemaining, notice, online, running, config` | full authoritative snapshot; `running:false` = draft turn timer paused (`deadline = null`) |
| `denied` | `text` | rejected (bad/renewed token, link already used, kicked); client stops retrying |
| `closed` | — | host closed the room |
| `ping` | — | heartbeat |

Rules when touching the protocol:
- Every incoming payload is untrusted. Validate types, ranges, `revision`, turn ownership (`turn?.side === sideSlots.indexOf(channel.slot)`), config (`isValidConfigPayload`), competitors (`isValidCompetitorsPayload`), permutation (`validPermutation`), and history (`validHistory`) against `roster` and `petRoster`.
- A move is accepted only if: draft started, both players online (`networkReady`), no reveal in progress, time left > 0, `payload.revision === revision`, and `validSelection(...)` passes.
- Always send full state (not diffs). Late joiners / reconnects must be able to render from one `state` message.

### Disconnect handling
- WebRTC often does not fire `close` when the other side closes the tab, so there is a **heartbeat**: both sides `ping` every 2 s; silence > 8 s = dropped (`hostDropped` on host, `retryJoin` on player).
- Players retry every 3 s while not `stopped`. Host retries opening its peer id (e.g. `unavailable-id` after a refresh) up to 15 times.
- Host persists rooms + series + config + host credentials (`hostKey`, `privJwk`, `pubB64`) to `localStorage` (`hostStoreKey = "7k-rta-host-room"` and `hostRoomsStoreKey = "7k-rta-host-rooms"`) on every `sendState()`; the lobby shows **"กลับเข้าห้องเดิม"**, **"ID ห้องที่บันทึกไว้ในเครื่องนี้"**, and **"กลับเข้าห้องด้วย ID ของตัวเอง"** (`resumeByHostId()`). `closeRoom()` clears the closed room. On `unavailable-id` for a brand-new room (`roomIsNew`), host automatically regenerates a fresh `roomCode` to avoid room ID collisions.

## Coding conventions

- Plain modern JS (`"use strict"`, `const`/`let`, arrow functions), no dependencies besides PeerJS.
- DOM helper: `$ = id => document.getElementById(id)`, element factory `node(tag, className, text)`. Use `textContent` / `node()` — **never inject untrusted strings with `innerHTML`** (names, hero data, and pet data come from other peers / 7K Atlas).
- Call `render()` after any state change; host must call `sendState()` after any change players should see.
- Keep CSS in `style.css`, reuse existing CSS variables (`--gold`, `--blue`, `--red`, `--edge`, `--panel`, …).
- Keep Match Up countdown `MM:SS` formatting scoped to `#match-timer` (`renderMatchCountdown()`) without altering `#timer`'s draft timer rules.
- Responsive layouts exist at `max-width: 780px`, `660px`, and `max-height: 720px` — check mobile and spectator heights when changing layout.
- Respect `prefers-reduced-motion` for any new animation.

## Testing

There is no automated test suite committed in the repo. To verify networking changes locally:

1. Run a local PeerJS server (Node):
   ```bash
   npm i peer
   node -e "require('peer').PeerServer({port:9000,path:'/',host:'127.0.0.1'})"
   ```
2. Make a **temporary local test copy** of the three static files (`index.html`, `style.css`, `main.js` — do not commit test edits) where in `main.js`:
   - `peerOptions` → `{host:"127.0.0.1",port:9000,path:"/",secure:false,config:{iceServers:[]}}`
   - optionally replace the 7K Atlas iframe load with a fake roster, e.g.
     `putRoster(Array.from({length:40},(_,i)=>({id:"h"+i,name:"ฮีโร่ "+i,en:"Hero "+i,tier:["L++","L+","L","R"][i%4],type:"attack",image:""})), Array.from({length:10},(_,i)=>({id:"p"+i,name:"สัตว์ "+i,en:"Pet "+i,tier:["L","R"][i%2],image:""})))`
3. Serve the folder over HTTP (`python3 -m http.server 8080`) — invite links only work reliably when opened via `http(s)`, not `file://`.
4. Open 3 **separate browser profiles/contexts** (sessionStorage must differ): host creates the room, copies both links, each player opens one.

Checklist to run after changes:
- [ ] Both players join via links; host shows both online; start enables.
- [ ] Only the side whose turn it is (mapped via `sideSlots`) can select/confirm; host can never act.
- [ ] Players see the prominent turn timer (`#timer` + `#timer-side-badge` + `.panel-turn-timer`) and `#turn-popup` showing both sides' tasks.
- [ ] Host sees the active player's preview in `#spectator-live`; opponent does not.
- [ ] A third person opening an already-used link gets "ลิงก์นี้มีผู้เล่นใช้เข้าห้องแล้ว".
- [ ] A link with a wrong/renewed token gets "ลิงก์ไม่ถูกต้องหรือถูกยกเลิกแล้ว…".
- [ ] Closing a player tab → within ~8 s host marks them offline and draft turn timer pauses; Match Up countdown (`#match-timer`) keeps running after draft ends.
- [ ] Reloading a player tab rejoins the same slot (`seat`), mapped side, series score, and `moves`.
- [ ] "สร้างลิงก์ใหม่" kicks the current player of that slot and invalidates the old link.
- [ ] Timeout locks the preview selection and random-fills missing slots (respecting Global Ban / Personal Global Ban).
- [ ] Best of series: winner button increments score, `+`/`−` adjusts scores, "เตรียมรอบถัดไป" preserves connections and side swap moves player identity/score/personal bans correctly.
- [ ] Host refresh → "กลับเข้าห้องเดิม" restores room, config, series state, and players reconnect.
- [ ] Local mode (`seat -1`) works with no network.

## Known limitations

- Depends on the free public PeerJS broker and on direct WebRTC connectivity (no TURN server). Some strict NAT / mobile carrier networks may fail to connect.
- The spectator's tab **is** the room: if it is closed, the room is gone until resumed from the same browser.
- Hero and pet lists depend on 7K Atlas availability and their globals (`HEROES` in `codex_lite_heroes.js`, `PETS_L` / `PETS_R` in `pets-L.js` / `pets-R.js`).
