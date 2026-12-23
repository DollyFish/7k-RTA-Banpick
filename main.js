"use strict";
const $ = id => document.getElementById(id);
const sides = ["ทีมน้ำเงิน", "ทีมแดง"];
const sideLabels = ["น้ำเงิน", "แดง"];
const actionLabels = { "แบน": "Ban", "เลือก": "Pick" };
const DEFAULT_PRESET_ID = "sennon-cup";
const DEFAULT_PRESET_NAME = "เสนนท์ คัพ";
const DEFAULT_CONFIG = {
  ban1: 2,
  ban2: 1,
  banSeconds: 60,
  pickSeconds: 60,
  matchSeconds: 300,
  bestOf: 1,
  petBan: 0,
  petBanTiming: "after-ban2",
  playerGlobalBan: false,
  globalBans: ["fai"],
  globalBanClasses: [],
  globalBanTiers: []
};
const presetStoreKey = "7k-rta-presets";
const revealDuration = 2000;
const turnPopupDuration = 3000;
let roomConfig = { ...DEFAULT_CONFIG };
let phases = [];
let turnEnds = new Set([0]);
let turns = [];
let totalBans = 2;
let totalPetBans = 0;
let heroTurnsCount = 14;
let petTurnsCount = 0;

function uniqueStrings(list, filterFn = () => true) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  for (const item of list) {
    if (typeof item === "string" && item.length <= 80 && filterFn(item)) seen.add(item);
  }
  return [...seen].sort();
}
function normalizeBestOf(rawVal, fallback = DEFAULT_CONFIG.bestOf) {
  if (!Number.isSafeInteger(rawVal) || rawVal < 1 || rawVal > 99) return fallback;
  return rawVal % 2 === 0 ? Math.min(99, rawVal + 1) : rawVal;
}
function sanitizeConfig(raw) {
  const ban1 = Number.isSafeInteger(raw?.ban1) && raw.ban1 >= 0 && raw.ban1 <= 10000 ? raw.ban1 : DEFAULT_CONFIG.ban1;
  const ban2 = Number.isSafeInteger(raw?.ban2) && raw.ban2 >= 0 && raw.ban2 <= 10000 ? raw.ban2 : DEFAULT_CONFIG.ban2;
  const banSeconds = Number.isSafeInteger(raw?.banSeconds) && raw.banSeconds >= 1 && raw.banSeconds <= 999 ? raw.banSeconds : DEFAULT_CONFIG.banSeconds;
  const pickSeconds = Number.isSafeInteger(raw?.pickSeconds) && raw.pickSeconds >= 1 && raw.pickSeconds <= 999 ? raw.pickSeconds : DEFAULT_CONFIG.pickSeconds;
  const matchSeconds = Number.isSafeInteger(raw?.matchSeconds) && raw.matchSeconds >= 0 && raw.matchSeconds <= 5999 ? raw.matchSeconds : DEFAULT_CONFIG.matchSeconds;
  const bestOf = normalizeBestOf(raw?.bestOf, DEFAULT_CONFIG.bestOf);
  const petBan = Number.isSafeInteger(raw?.petBan) && raw.petBan >= 0 && raw.petBan <= 1000 ? raw.petBan : DEFAULT_CONFIG.petBan;
  const petBanTiming = raw?.petBanTiming === "end" ? "end" : "after-ban2";
  const playerGlobalBan = Boolean(raw?.playerGlobalBan);
  const globalBans = uniqueStrings(raw?.globalBans);
  const globalBanClasses = uniqueStrings(raw?.globalBanClasses, t => t !== "all" && Object.hasOwn(heroTypes, t));
  const globalBanTiers = uniqueStrings(raw?.globalBanTiers, r => rarity.includes(r));
  return { ban1, ban2, banSeconds, pickSeconds, matchSeconds, bestOf, petBan, petBanTiming, playerGlobalBan, globalBans, globalBanClasses, globalBanTiers };
}
function isValidConfigPayload(raw) {
  return raw && typeof raw === "object" &&
    Number.isSafeInteger(raw.ban1) && raw.ban1 >= 0 && raw.ban1 <= 10000 &&
    Number.isSafeInteger(raw.ban2) && raw.ban2 >= 0 && raw.ban2 <= 10000 &&
    Number.isSafeInteger(raw.banSeconds) && raw.banSeconds >= 1 && raw.banSeconds <= 999 &&
    Number.isSafeInteger(raw.pickSeconds) && raw.pickSeconds >= 1 && raw.pickSeconds <= 999 &&
    (raw.matchSeconds === undefined || (Number.isSafeInteger(raw.matchSeconds) && raw.matchSeconds >= 0 && raw.matchSeconds <= 5999)) &&
    (raw.bestOf === undefined || (Number.isSafeInteger(raw.bestOf) && raw.bestOf >= 1 && raw.bestOf <= 99 && raw.bestOf % 2 === 1)) &&
    Number.isSafeInteger(raw.petBan) && raw.petBan >= 0 && raw.petBan <= 1000 &&
    (raw.petBanTiming === "after-ban2" || raw.petBanTiming === "end") &&
    (raw.playerGlobalBan === undefined || typeof raw.playerGlobalBan === "boolean") &&
    Array.isArray(raw.globalBans) && raw.globalBans.length <= 5000 &&
    raw.globalBans.every(id => typeof id === "string" && id.length <= 80) &&
    Array.isArray(raw.globalBanClasses) && raw.globalBanClasses.every(t => typeof t === "string" && t !== "all" && Object.hasOwn(heroTypes, t)) &&
    Array.isArray(raw.globalBanTiers) && raw.globalBanTiers.every(r => typeof r === "string" && rarity.includes(r));
}
function banGroups(count) {
  return Array.from({ length: count }, () => [[0, 1], [1, 1]]).flat();
}
function computeDraftPlan(raw) {
  const cfg = sanitizeConfig(raw);
  const list = [];
  if (cfg.ban1 > 0) list.push(["Ban 1", "แบน", banGroups(cfg.ban1), "hero"]);
  list.push(
    ["Pick 1", "เลือก", [[0, 1]], "hero"],
    ["Pick 2", "เลือก", [[1, 2], [0, 2]], "hero"],
    ["Pick 3", "เลือก", [[1, 1]], "hero"]
  );
  if (cfg.ban2 > 0) list.push(["Ban 2", "แบน", banGroups(cfg.ban2), "hero"]);
  if (cfg.petBan > 0 && cfg.petBanTiming === "after-ban2") {
    list.push(["Ban สัตว์เลี้ยง", "แบน", banGroups(cfg.petBan), "pet"]);
  }
  list.push(
    ["Pick 4", "เลือก", [[1, 1]], "hero"],
    ["Pick 5", "เลือก", [[0, 2]], "hero"],
    ["Pick 6", "เลือก", [[1, 1]], "hero"]
  );
  if (cfg.petBan > 0 && cfg.petBanTiming === "end") {
    list.push(["Ban สัตว์เลี้ยง", "แบน", banGroups(cfg.petBan), "pet"]);
  }
  const nextTurns = list.flatMap(([, action, groups, entity], phase) => groups.flatMap(([side, count]) =>
    Array.from({ length: count }, () => ({ side, action, phase, count, entity }))
  ));
  const ends = new Set([0]);
  let offset = 0;
  while (offset < nextTurns.length) {
    offset += nextTurns[offset].count;
    ends.add(offset);
  }
  const heroTurns = nextTurns.filter(t => t.entity === "hero").length;
  const petTurns = nextTurns.length - heroTurns;
  return {
    config: cfg,
    phases: list,
    turns: nextTurns,
    turnEnds: ends,
    totalBans: cfg.ban1 + cfg.ban2,
    totalPetBans: cfg.petBan,
    heroTurnsCount: heroTurns,
    petTurnsCount: petTurns
  };
}
function applyConfig(raw) {
  const plan = computeDraftPlan(raw);
  roomConfig = plan.config;
  phases = plan.phases;
  turns = plan.turns;
  turnEnds = plan.turnEnds;
  totalBans = plan.totalBans;
  totalPetBans = plan.totalPetBans;
  heroTurnsCount = plan.heroTurnsCount;
  petTurnsCount = plan.petTurnsCount;
}
const heroTypes = {
  all: ["ทั้งหมด", "", ""],
  attack: ["โจมตี", "⚔", "Attack"],
  magic: ["เวท", "✦", "Magic"],
  defense: ["ป้องกัน", "⬟", "Defense"],
  support: ["สนับสนุน", "✚", "Support"],
  universal: ["สมดุล", "✧", "Universal"],
  chaos: ["เคออส", "❖", "Chaos"]
};
const atlasClassificationPrefix = "https://7katlas.com/images/classification/";
const defaultTypeIcons = {
  attack: atlasClassificationPrefix + "RoleIcon_Type01_Attack.webp",
  magic: atlasClassificationPrefix + "RoleIcon_Type02_Magic.webp",
  defense: atlasClassificationPrefix + "RoleIcon_Type03_Defense.webp",
  support: atlasClassificationPrefix + "RoleIcon_Type04_Support.webp",
  universal: atlasClassificationPrefix + "RoleIcon_Type05_Universal.webp"
};
let heroTypeIcons = { ...defaultTypeIcons };
const atlasFramePrefix = "https://7katlas.com/images/heroes/frame/";
const defaultRarityFrames = {
  "L++": atlasFramePrefix + "Atl_UI-List_SPBG03.webp",
  "L+": atlasFramePrefix + "Atl_UI-List_SPBG01.webp"
};
let heroRarityFrames = { ...defaultRarityFrames };
// Codex type names for roster entries that lack a usable type field.
const atlasFallbackTypes = new Map(Object.entries({
  attack: [
    "Amelia", "Bai Long", "Ballista", "Bi Dam", "Black Rose", "Branze & Bransel", "Catty", "Cha Hae-in",
    "Colt", "Dellons", "Deo", "Eve", "Fai", "Feng Yan", "Heavenia", "Hokin",
    "Jane", "Jin", "Jupy", "Kagura", "Karl Heron", "Klahan", "Kyle", "Leo",
    "Lu Bu", "May", "Orkah", "Randgrid", "Rei", "Ryan", "Shane", "Snipper",
    "Soi", "Sunran", "Taka", "Tanjiro Kamado", "Teo", "Xiao", "Zenitsu Agatsuma", "Zhao Yun"
  ],
  magic: [
    "Ariel", "Bane", "Cleo", "Daisy", "Dongyoung", "Espada", "Freyja", "Joker",
    "Juri", "Kyrielle", "Ling Ling", "Melia", "Mercure", "Miho", "Nezha", "Noho",
    "O'Mok", "Pascal", "Reginleif", "Rin", "Ruri", "Sera", "Shinobu Kocho", "Silvesta",
    "Skuld", "Sung Jinwoo", "Sylvia", "Vanessa", "Velika", "Xiao Qiao", "Yeonhee", "Yoongun",
    "Yu Shin", "Yuri"
  ],
  defense: [
    "Aquila", "Aragon", "Evan", "Hellenia", "Knox", "Li", "Radgrid", "Rahkun",
    "Rook", "Rudy", "Yoo Jinho"
  ],
  support: [
    "Alice", "Biscuit", "Chloe", "Clemyth", "Diaochan", "Hayeon", "Karin", "Karon",
    "Lee Joohee", "Lina", "Lucy", "Orly", "Platin", "Rosie", "Sarah", "Yui"
  ],
  universal: [
    "Ace", "Aris", "Asura", "Bai Jiao", "Chancellor", "Eileene", "Elysia", "Gelidus",
    "Giyu Tomioka", "Guan Yu", "Jave", "Judas", "Karma", "Kris", "Lania", "Mist",
    "Nia", "Pallanus", "Rachel", "Sieg", "Spike", "Sun Wukong", "Trude", "Victoria"
  ],
  chaos: []
}).flatMap(([type, names]) => names.map(name => [name, type])));
const rarity = ["L++", "L+", "L", "R"];
applyConfig(DEFAULT_CONFIG);
const roomPrefix = "7k-rta-";
const codePattern = /^[A-F0-9]{16}$/;
const HOST = 2;              // seat: -1 เล่นเครื่องเดียว · 0 น้ำเงิน · 1 แดง · 2 ผู้ชม/เจ้าของห้อง
const joinPattern = /^#join=([A-F0-9]{16})\.([01])\.([a-z0-9]{16,40})(?:\.([A-Za-z0-9_-]{40,120}))?$/;
const hostIdPattern = /^([A-F0-9]{16})\.([a-z0-9]{16,40})(?:\.([A-Za-z0-9_-]{40,46})\.([A-Za-z0-9_-]{40,46})\.([A-Za-z0-9_-]{40,46}))?$/i;
const hostStoreKey = "7k-rta-host-room";
const hostRoomsStoreKey = "7k-rta-host-rooms";
const peerOptions = { host: "0.peerjs.com", port: 443, secure: true };
let roster = new Map(), petRoster = new Map(), moves = [], selected = [], remoteSelected = [[], []];
let playerNames = ["", ""], started = false, revision = 0, seat = -1;
let competitors = [{ name: "", score: 0, globalBans: [] }, { name: "", score: 0, globalBans: [] }];
let sideSlots = [0, 1];
let roundNumber = 1;
let roundWinner = null;
let peer = null, link = null, networkReady = false, pending = false, clock;
// ผู้ชม (host)
let roomCode = "", hostKey = "", hostPrivKey = null, hostPrivJwk = null, hostPubB64 = "";
let tokens = ["", ""], bound = [null, null], seatLinks = [null, null], peerOpen = false, hostRetry = 0, roomIsNew = false;
let hostIdRevealed = false;
// ผู้เล่น (player)
let online = [false, false], joinInfo = null, stopped = false, retryTimer = null;
const cid = (() => {
  try {
    let id = sessionStorage.getItem("7k-rta-cid");
    if (!id) { id = randomToken(); sessionStorage.setItem("7k-rta-cid", id); }
    return id;
  } catch { return randomToken(); }
})();
function randomToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(20)), b => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
}
function sha256Hex(str) {
  const bytes = new TextEncoder().encode(str);
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  const W = new Uint32Array(64);
  const rotr = (n, x) => (x >>> n) | (x << (32 - n));
  for (let i = 0; i < paddedLen; i += 64) {
    for (let t = 0; t < 16; t++) W[t] = view.getUint32(i + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(7, W[t - 15]) ^ rotr(18, W[t - 15]) ^ (W[t - 15] >>> 3);
      const s1 = rotr(17, W[t - 2]) ^ rotr(19, W[t - 2]) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return H.map(n => n.toString(16).padStart(8, "0")).join("");
}
function b64uEncode(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = "";
  for (const b of arr) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64uDecode(str) {
  const norm = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(norm);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function deriveSlotToken(code, key, slot) {
  return sha256Hex("7k-rta:slot:" + slot + ":" + code + ":" + key).slice(0, 24);
}
async function ensureHostIdentity(savedPrivJwk = null) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    hostPrivKey = null; hostPrivJwk = null;
    hostPubB64 = sha256Hex("7k-rta:fbauth:" + roomCode + ":" + hostKey).slice(0, 44);
    return;
  }
  if (savedPrivJwk && typeof savedPrivJwk === "object" && savedPrivJwk.d && savedPrivJwk.x && savedPrivJwk.y) {
    try {
      const priv = await subtle.importKey("jwk", { kty: "EC", crv: "P-256", d: savedPrivJwk.d, x: savedPrivJwk.x, y: savedPrivJwk.y, ext: true },
        { name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
      const xBytes = b64uDecode(savedPrivJwk.x);
      const yBytes = b64uDecode(savedPrivJwk.y);
      if (xBytes.length === 32 && yBytes.length === 32) {
        const rawPub = new Uint8Array(65);
        rawPub[0] = 4; rawPub.set(xBytes, 1); rawPub.set(yBytes, 33);
        hostPrivKey = priv;
        hostPrivJwk = { d: savedPrivJwk.d, x: savedPrivJwk.x, y: savedPrivJwk.y };
        hostPubB64 = b64uEncode(rawPub);
        return;
      }
    } catch { }
  }
  const pair = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await subtle.exportKey("jwk", pair.privateKey);
  const rawPub = await subtle.exportKey("raw", pair.publicKey);
  hostPrivKey = pair.privateKey;
  hostPrivJwk = { d: jwk.d, x: jwk.x, y: jwk.y };
  hostPubB64 = b64uEncode(new Uint8Array(rawPub));
}
async function signHostChallenge(message) {
  if (hostPrivKey && globalThis.crypto?.subtle) {
    const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, hostPrivKey, new TextEncoder().encode(message));
    return b64uEncode(new Uint8Array(sig));
  }
  return sha256Hex("7k-rta:fbsig:" + roomCode + ":" + hostKey + ":" + message);
}
async function verifyHostChallenge(authB64, message, sigB64) {
  if (!authB64) return true;
  if (typeof sigB64 !== "string" || !sigB64 || sigB64.length > 160) return false;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || authB64.length < 60) return false;
  try {
    const pubBytes = b64uDecode(authB64);
    const sigBytes = b64uDecode(sigB64);
    const key = await subtle.importKey("raw", pubBytes, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return await subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, sigBytes, new TextEncoder().encode(message));
  } catch { return false; }
}
function encodeHostId() {
  if (!roomCode || !hostKey) return "";
  if (hostPrivJwk?.d && hostPrivJwk?.x && hostPrivJwk?.y) {
    return roomCode + "." + hostKey + "." + hostPrivJwk.d + "." + hostPrivJwk.x + "." + hostPrivJwk.y;
  }
  return roomCode + "." + hostKey;
}
function isPlayer() { return seat === 0 || seat === 1; }
let lobbyMode = "local";
let globalBanPickerOpen = false;
let personalBanPickerSlot = null;
let personalBanQueries = ["", ""];
let selectedPresetId = DEFAULT_PRESET_ID;
let customPresets = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(presetStoreKey) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter(p => p && typeof p.id === "string" && typeof p.name === "string" && p.id !== DEFAULT_PRESET_ID && p.name.trim())
      .map(p => ({ id: p.id.slice(0, 40), name: p.name.trim().slice(0, 32), config: sanitizeConfig(p.config) }));
  } catch { return []; }
})();
function allPresets() {
  return [{ id: DEFAULT_PRESET_ID, name: DEFAULT_PRESET_NAME, builtin: true, config: sanitizeConfig(DEFAULT_CONFIG) }, ...customPresets];
}
function arraysEqual(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
function configsEqual(a, b) {
  return a.ban1 === b.ban1 && a.ban2 === b.ban2 && a.banSeconds === b.banSeconds && a.pickSeconds === b.pickSeconds &&
    a.matchSeconds === b.matchSeconds && a.bestOf === b.bestOf && a.petBan === b.petBan && a.petBanTiming === b.petBanTiming &&
    Boolean(a.playerGlobalBan) === Boolean(b.playerGlobalBan) &&
    arraysEqual(a.globalBans, b.globalBans) && arraysEqual(a.globalBanClasses, b.globalBanClasses) &&
    arraysEqual(a.globalBanTiers, b.globalBanTiers);
}
function validPermutation(arr) {
  return Array.isArray(arr) && arr.length === 2 &&
    ((arr[0] === 0 && arr[1] === 1) || (arr[0] === 1 && arr[1] === 0));
}
function sanitizeCompetitors(rawList, fallbackNames = ["", ""]) {
  if (!Array.isArray(rawList) || rawList.length !== 2) {
    return [
      { name: typeof fallbackNames?.[0] === "string" ? fallbackNames[0].slice(0, 32) : "", score: 0, globalBans: [] },
      { name: typeof fallbackNames?.[1] === "string" ? fallbackNames[1].slice(0, 32) : "", score: 0, globalBans: [] }
    ];
  }
  return rawList.map((c, idx) => ({
    name: typeof c?.name === "string" ? c.name.slice(0, 32) : (typeof fallbackNames?.[idx] === "string" ? fallbackNames[idx].slice(0, 32) : ""),
    score: Number.isSafeInteger(c?.score) && c.score >= 0 && c.score <= 99 ? c.score : 0,
    globalBans: uniqueStrings(c?.globalBans)
  }));
}
function isValidCompetitorsPayload(rawList) {
  return Array.isArray(rawList) && rawList.length === 2 && rawList.every(c =>
    c && typeof c === "object" &&
    typeof c.name === "string" && c.name.length <= 32 &&
    Number.isSafeInteger(c.score) && c.score >= 0 && c.score <= 99 &&
    (c.globalBans === undefined || (Array.isArray(c.globalBans) && c.globalBans.length <= 5000 &&
      c.globalBans.every(id => typeof id === "string" && id.length <= 80)))
  );
}
function syncPlayerNames() {
  playerNames = [competitors[sideSlots[0]].name, competitors[sideSlots[1]].name];
}
function playerSide(slot = seat) {
  return slot === 0 || slot === 1 ? sideSlots.indexOf(slot) : -1;
}
function onlineForSide(side) {
  return Boolean(online[sideSlots[side]]);
}
function slotLabel(slot) {
  const custom = competitors[slot]?.name?.trim();
  return custom || ("ผู้เล่น " + (slot + 1));
}
function winsNeeded(cfg = roomConfig) {
  return Math.ceil((cfg.bestOf || 1) / 2);
}
function seriesWinnerSlot(cfg = roomConfig) {
  const target = winsNeeded(cfg);
  const s0 = competitors[0].score, s1 = competitors[1].score;
  if (s0 >= target && s0 > s1) return 0;
  if (s1 >= target && s1 > s0) return 1;
  return null;
}
function isGlobalBanned(heroOrId, cfg = roomConfig) {
  const hero = typeof heroOrId === "string" ? roster.get(heroOrId) : heroOrId;
  if (!hero) return false;
  return cfg.globalBans.includes(hero.id) ||
    cfg.globalBanClasses.includes(hero.type) ||
    cfg.globalBanTiers.includes(hero.tier);
}
function isPersonalGlobalBanned(heroOrId, slot, compList = competitors, cfg = roomConfig) {
  if (!cfg.playerGlobalBan || (slot !== 0 && slot !== 1)) return false;
  const id = typeof heroOrId === "string" ? heroOrId : heroOrId?.id;
  if (!id) return false;
  return Boolean(compList[slot]?.globalBans?.includes(id));
}
function isHeroBannedForTurn(heroOrId, turn, slotMap = sideSlots, compList = competitors, cfg = roomConfig) {
  if (!turn || turn.entity !== "hero") return false;
  if (isGlobalBanned(heroOrId, cfg)) return true;
  if (turn.action === "เลือก") {
    return isPersonalGlobalBanned(heroOrId, slotMap[turn.side], compList, cfg);
  }
  return false;
}
function availableHeroCount(cfg = roomConfig) {
  let count = 0;
  for (const hero of roster.values()) {
    if (!isGlobalBanned(hero, cfg)) count++;
  }
  return count;
}
function availableHeroCountForSlot(slot, cfg = roomConfig, compList = competitors) {
  let count = 0;
  for (const hero of roster.values()) {
    if (!isGlobalBanned(hero, cfg) && !isPersonalGlobalBanned(hero, slot, compList, cfg)) count++;
  }
  return count;
}
let deadline = null, pausedTime = 0, matchDeadline = null, matchPausedTime = 0, completionShown = false, heroType = "all";
let reveal = null, turnPopup = null, announcedTurn = -1;
let lastStatus = "กำลังโหลดฮีโร่จาก 7K Atlas";
let atlasFrame, atlasTimer = null;

function node(tag, css, words) {
  const el = document.createElement(tag);
  if (css) el.className = css;
  if (words != null) el.textContent = words;
  return el;
}
function setStatus(message) { lastStatus = message; $("status").textContent = message; }
function current() { return turns[moves.length]; }
function presentedMoves() { return reveal?.from ?? moves.length; }
function playerName(side) { return playerNames[side].trim() || sides[side]; }
function turnSide(turn) {
  const name = playerNames[turn.side].trim();
  return sideLabels[turn.side] + (name ? " · " + name : "");
}
function describeTurn(turn) {
  const what = turn.entity === "pet" ? "แบนสัตว์เลี้ยง" : actionLabels[turn.action];
  return turnSide(turn) + " · " + what + " " + turn.count + " ตัว";
}
function durationForTurn(turn) {
  if (!turn) return 0;
  return (turn.action === "แบน" ? roomConfig.banSeconds : roomConfig.pickSeconds) * 1000;
}
function maxTurnDurationMs(cfg = roomConfig) {
  return Math.max(cfg.banSeconds, cfg.pickSeconds, 1) * 1000;
}
function revealTimeLeft() { return reveal ? Math.max(0, reveal.endsAt - performance.now()) : 0; }
function timeLeft() {
  const now = Math.max(performance.now(), reveal?.endsAt ?? 0);
  return deadline === null ? pausedTime : Math.max(0, deadline - now);
}
function setCountdown(duration) {
  pausedTime = started && current() ? duration : 0;
  const start = Math.max(performance.now(), reveal?.endsAt ?? 0);
  deadline = started && current() && (seat === -1 || networkReady) ? start + pausedTime : null;
}
function matchTimeLeft() {
  const now = Math.max(performance.now(), reveal?.endsAt ?? 0);
  return matchDeadline === null ? matchPausedTime : Math.max(0, matchDeadline - now);
}
function setMatchCountdown(duration) {
  matchPausedTime = started && !current() && roomConfig.matchSeconds > 0 ? duration : 0;
  const start = Math.max(performance.now(), reveal?.endsAt ?? 0);
  matchDeadline = started && !current() && roomConfig.matchSeconds > 0 ?
    start + matchPausedTime : null;
}
function renderMatchCountdown() {
  const timer = $("match-timer");
  if (!timer) return;
  const active = started && !current() && roomConfig.matchSeconds > 0;
  timer.hidden = !active;
  if (!active) return;
  const seconds = Math.ceil(matchTimeLeft() / 1000);
  const text = String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
  if (timer.textContent !== text) timer.textContent = text;
  timer.classList.toggle("urgent", seconds > 0 && seconds <= 10);
  timer.classList.toggle("done", seconds === 0);
}
function mayAct() {
  const turn = current();
  return Boolean(started && turn && !reveal && deadline !== null && timeLeft() > 0 && !pending &&
    (seat === -1 || (isPlayer() && networkReady && link?.open && turn.side === playerSide())));
}
function usedMovesByEntity(entity, count = moves.length) {
  return moves.slice(0, count).filter((_, i) => turns[i]?.entity === entity);
}
function usedIndexForEntity(entity, id, count = moves.length) {
  for (let i = 0; i < count; i++) {
    if (turns[i]?.entity === entity && moves[i] === id) return i;
  }
  return -1;
}
function validSelection(ids, turn, complete) {
  if (!turn || !Array.isArray(ids) || ids.length > turn.count) return false;
  if (complete && ids.length !== turn.count) return false;
  if (new Set(ids).size !== ids.length) return false;
  const srcRoster = turn.entity === "pet" ? petRoster : roster;
  const used = usedMovesByEntity(turn.entity);
  return ids.every(id => typeof id === "string" && srcRoster.has(id) && !used.includes(id) &&
    !isHeroBannedForTurn(id, turn));
}
function validHistory(history, targetTurns = turns, targetEnds = turnEnds, cfg = roomConfig, slotMap = sideSlots, compList = competitors) {
  if (!Array.isArray(history) || !targetEnds.has(history.length) || history.length > targetTurns.length) return false;
  const seenHero = new Set(), seenPet = new Set();
  for (let i = 0; i < history.length; i++) {
    const id = history[i];
    const turn = targetTurns[i];
    if (typeof id !== "string") return false;
    if (turn.entity === "pet") {
      if (!petRoster.has(id) || seenPet.has(id)) return false;
      seenPet.add(id);
    } else {
      if (!roster.has(id) || seenHero.has(id) || isHeroBannedForTurn(id, turn, slotMap, compList, cfg)) return false;
      seenHero.add(id);
    }
  }
  return true;
}
function teamItems(side, action, entity, count = moves.length) {
  const srcRoster = entity === "pet" ? petRoster : roster;
  return moves.slice(0, count).flatMap((id, i) =>
    turns[i]?.side === side && turns[i]?.action === action && turns[i]?.entity === entity ? [srcRoster.get(id)] : []
  );
}
function teamHeroes(side, action, count = moves.length) {
  return teamItems(side, action, "hero", count);
}
function imageOf(hero, css) {
  const image = node("img", css);
  image.alt = "";
  image.loading = "lazy";
  image.referrerPolicy = "no-referrer";
  if (hero.image) image.src = hero.image;
  else image.hidden = true;
  image.onerror = () => { image.hidden = true; };
  return image;
}
function portraitOf(hero, loading = "lazy") {
  const portrait = node("span", "draft-portrait");
  const image = imageOf(hero);
  image.loading = loading;
  portrait.append(image);
  return portrait;
}
function typeIconNode(type, extraClass = "type-symbol", loading = "lazy") {
  const [, symbol] = heroTypes[type] || ["", ""];
  const url = heroTypeIcons[type];
  if (typeof url === "string" && url.startsWith(atlasClassificationPrefix)) {
    const img = document.createElement("img");
    img.className = extraClass + " type-icon-img";
    img.src = url;
    img.alt = "";
    img.loading = loading;
    img.decoding = "async";
    img.setAttribute("aria-hidden", "true");
    img.onerror = () => {
      img.onerror = null;
      if (symbol) {
        const fb = node("span", extraClass, symbol);
        fb.setAttribute("aria-hidden", "true");
        img.replaceWith(fb);
      } else img.remove();
    };
    return img;
  }
  if (!symbol) return null;
  const span = node("span", extraClass, symbol);
  span.setAttribute("aria-hidden", "true");
  return span;
}
function rarityFrameNode(tier) {
  const url = heroRarityFrames[tier];
  if (typeof url === "string" && url.startsWith(atlasFramePrefix)) {
    const img = document.createElement("img");
    img.className = "rarity-frame";
    img.src = url;
    img.alt = tier;
    img.title = tier;
    img.loading = "lazy";
    img.decoding = "async";
    img.onerror = () => {
      img.onerror = null;
      img.replaceWith(node("small", "tier", tier));
    };
    return img;
  }
  return null;
}
function buildTeamHeading(tag, side) {
  const heading = node(tag, "team-title");
  if (roomConfig.bestOf > 1) {
    heading.append(node("span", "name-score", String(competitors[sideSlots[side]].score)));
  }
  heading.append(node("span", "team-title-name", playerName(side)));
  return heading;
}
function panel(side) {
  const team = $(side ? "red" : "blue");
  const active = started && turns[presentedMoves()]?.side === side && (seat === -1 || networkReady);
  team.classList.toggle("active", active);
  const header = node("header", "team-head");
  team.setAttribute("aria-label", playerName(side));
  const mySide = playerSide();
  const note = node("span", "", mySide === side ? "ฝั่งของคุณ" : "");
  if (seat !== -1 && mySide !== side) {
    const sOnline = onlineForSide(side);
    note.replaceChildren(node("span", "online-dot" + (sOnline ? " on" : "")), sOnline ? "ออนไลน์" : "ยังไม่เข้าห้อง");
  }
  header.append(buildTeamHeading("h2", side), note);
  team.replaceChildren(header);

  const personalBans = roomConfig.playerGlobalBan ? competitors[sideSlots[side]].globalBans : [];
  if (personalBans.length > 0) {
    const names = personalBans.map(id => roster.get(id)?.name || id);
    const pNote = node("p", "personal-ban-summary", "🔒 Global รายคน (" + personalBans.length + "): " + names.join(", "));
    pNote.title = names.join(", ");
    team.append(pNote);
  }

  const countMoves = presentedMoves();
  const activeTurn = turns[countMoves];
  if (active && !(seat === HOST && started) && activeTurn) {
    const turnBox = node("div", "panel-turn-timer");
    turnBox.dataset.side = String(side);
    const what = activeTurn.entity === "pet" ? "แบนสัตว์เลี้ยง" : actionLabels[activeTurn.action];
    const seconds = Math.ceil(timeLeft() / 1000);
    const timeStr = String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
    const clockEl = node("strong", "panel-timer-val", deadline === null ? "⏸ " + timeStr : timeStr);
    clockEl.classList.toggle("urgent", seconds <= 10);
    clockEl.classList.toggle("paused", deadline === null);
    turnBox.append(node("span", "panel-turn-label", "กำลัง" + what + " ×" + activeTurn.count), clockEl);
    team.append(turnBox);
  }
  const pickedHeroes = teamItems(side, "เลือก", "hero", countMoves);
  team.append(node("p", "count pick-count", "เลือก  " + pickedHeroes.length + " / 5"));
  const pickList = node("ol", "slots pick-slots");
  for (let i = 0; i < 5; i++) {
    const hero = pickedHeroes[i];
    const slot = node("li", hero ? "filled" : "");
    if (hero) {
      slot.append(portraitOf(hero), node("span", "slot-name", hero.name));
    } else slot.append(node("span", "empty", String(i + 1)));
    slot.title = hero?.name || "เลือก " + (i + 1);
    pickList.append(slot);
  }
  team.append(pickList);

  const totalAllBans = totalBans + totalPetBans;
  if (totalAllBans > 0) {
    const bannedHeroes = teamItems(side, "แบน", "hero", countMoves);
    const bannedPets = teamItems(side, "แบน", "pet", countMoves);
    const banCountText = "แบน  " + (bannedHeroes.length + bannedPets.length) + " / " + totalAllBans +
      (totalPetBans > 0 ? " (สัตว์เลี้ยง " + bannedPets.length + "/" + totalPetBans + ")" : "");
    team.append(node("p", "count ban-count", banCountText));
    const banList = node("ol", "slots ban-slots");
    for (let i = 0; i < totalBans; i++) {
      const hero = bannedHeroes[i];
      const slot = node("li", hero ? "filled banned" : "");
      if (hero) {
        slot.append(portraitOf(hero), node("span", "slot-name", hero.name));
      } else slot.append(node("span", "empty", "⊘"));
      slot.title = hero?.name || "แบน " + (i + 1);
      banList.append(slot);
    }
    for (let i = 0; i < totalPetBans; i++) {
      const pet = bannedPets[i];
      const slot = node("li", "pet-ban-slot" + (pet ? " filled banned" : ""));
      if (pet) {
        slot.append(portraitOf(pet), node("span", "slot-name", pet.name), node("span", "pet-tag", "🐾"));
      } else {
        slot.append(node("span", "empty", "🐾"));
      }
      slot.title = pet ? "แบนสัตว์เลี้ยง: " + pet.name : "แบนสัตว์เลี้ยง " + (i + 1);
      banList.append(slot);
    }
    team.append(banList);
  }
}
function renderSpectatorLive() {
  if (!started || isPlayer()) return;
  const container = $("spectator-live");
  if (!container) return;
  const moveCount = presentedMoves();
  const turn = turns[moveCount];

  if (!turn) {
    container.replaceChildren();
    const doneBox = node("div", "spectator-done-box");
    const viewBtn = node("button", "gold spectator-view-match-btn", "ดู Match Up");
    viewBtn.type = "button";
    viewBtn.onclick = showMatch;
    const subText = roomConfig.bestOf > 1 ?
      "ครบทีมละ 5 ตัวแล้ว · รอบที่ " + roundNumber + " · Best of " + roomConfig.bestOf + " (ชนะ " + winsNeeded() + " เกม)" :
      "ครบทีมละ 5 ตัวแล้ว";
    const scoreBoard = node("div", "done-score-board");
    const blueBlock = node("div", "done-score-side blue");
    blueBlock.append(node("span", "done-score-name", playerName(0)), buildScoreStepGroup(0, true));
    const redBlock = node("div", "done-score-side red");
    redBlock.append(buildScoreStepGroup(1, true), node("span", "done-score-name", playerName(1)));
    scoreBoard.append(blueBlock, node("span", "done-score-vs", "VS"), redBlock);
    doneBox.append(
      node("div", "spectator-done-icon", "⚔"),
      node("h3", "spectator-done-title", "การดราฟเสร็จสิ้น"),
      node("p", "spectator-done-sub", subText),
      scoreBoard,
      buildSeriesActionRow(true),
      viewBtn
    );
    container.append(doneBox);
    return;
  }
  if (seat !== HOST) return;

  const side = turn.side;
  const action = turn.action;
  const count = turn.count;
  const isPetTurn = turn.entity === "pet";
  const srcRoster = isPetTurn ? petRoster : roster;
  const activeIds = Array.isArray(remoteSelected[side]) ? remoteSelected[side] : [];

  const head = node("div", "spectator-live-head");
  head.dataset.side = String(side);
  const pill = node("div", "spectator-action-pill");
  pill.dataset.action = actionLabels[action].toLowerCase();
  pill.dataset.side = String(side);
  const liveDot = node("span", "spectator-live-dot");
  const actionText = isPetTurn ? "แบนสัตว์เลี้ยง " : action;
  pill.append(liveDot, node("span", "", playerName(side) + " · กำลัง" + actionText + " " + count + " ตัว"));

  const hintText = !networkReady ? "ผู้เล่นหลุดจากการเชื่อมต่อ · หยุดเวลาไว้" :
    activeIds.length === count ? "เลือกครบแล้ว · รอผู้เล่นกดยืนยัน" :
      "กำลังทำการเลือกแบบ Real-time (" + activeIds.length + "/" + count + ")";
  const hint = node("div", "spectator-turn-hint", hintText);
  head.append(pill, hint);

  const cardsBox = node("div", "spectator-cards");
  if (count === 2) cardsBox.classList.add("double");
  else if (count >= 3) cardsBox.classList.add("multi");

  for (let i = 0; i < count; i++) {
    const itemId = activeIds[i];
    const item = itemId ? srcRoster.get(itemId) : null;

    if (item) {
      const card = node("div", "spectator-card hero-active");
      card.dataset.side = String(side);
      card.dataset.action = actionLabels[action].toLowerCase();
      card.dataset.tier = item.tier;

      const cardBadge = node("div", "spectator-card-badge", isPetTurn ? "PET BAN" : actionLabels[action].toUpperCase());

      const portraitWrap = node("div", "spectator-portrait-wrap");
      if (action === "แบน") portraitWrap.classList.add("banned");
      const img = imageOf(item, "spectator-hero-img");
      img.loading = "eager";
      portraitWrap.append(img);

      const info = node("div", "spectator-hero-info");
      const name = node("div", "spectator-hero-name", item.name);
      const enName = node("div", "spectator-hero-en", item.en);

      const meta = node("div", "spectator-hero-meta");
      const tierBadge = node("span", "spectator-tier-badge", item.tier);
      tierBadge.dataset.tier = item.tier;
      meta.append(tierBadge);

      if (!isPetTurn && item.type && item.type !== "all") {
        const [typeLabel] = heroTypes[item.type] || [""];
        const typeBadge = node("span", "spectator-type-badge");
        typeBadge.dataset.type = item.type;
        const tIcon = typeIconNode(item.type, "type-symbol", "eager");
        if (tIcon) typeBadge.append(tIcon);
        typeBadge.append(node("span", "", typeLabel));
        meta.append(typeBadge);
      } else if (isPetTurn) {
        const petBadge = node("span", "spectator-type-badge", "🐾 สัตว์เลี้ยง");
        meta.append(petBadge);
      }

      info.append(name, enName, meta);
      card.append(cardBadge, portraitWrap, info);
      cardsBox.append(card);
    } else {
      const card = node("div", "spectator-card waiting-slot");
      card.dataset.side = String(side);

      const box = node("div", "spectator-waiting-box");
      const slotNum = node("div", "spectator-slot-num", "ช่องที่ " + (i + 1));
      const icon = node("div", "spectator-waiting-pulse", isPetTurn ? "🐾" : "?");
      const text = node("div", "spectator-waiting-text", isPetTurn ? "กำลังแบนสัตว์เลี้ยง..." : "กำลัง" + action + "...");
      const sub = node("div", "spectator-waiting-sub", "รอ " + playerName(side) + (isPetTurn ? " เลือกสัตว์เลี้ยง" : " เลือกฮีโร่"));

      box.append(slotNum, icon, text, sub);
      card.append(box);
      cardsBox.append(card);
    }
  }

  const foot = node("div", "spectator-live-foot");
  const note = node("div", "spectator-live-note");
  if (!networkReady) {
    note.className = "spectator-live-note warn";
    note.textContent = "⚠ ผู้เล่นยังไม่พร้อมหรือหลุดการเชื่อมต่อ";
  } else if (activeIds.length === count) {
    note.className = "spectator-live-note ready";
    note.textContent = "✓ เลือกแล้ว " + activeIds.map(id => srcRoster.get(id)?.name || id).join(" + ") + " · รอกดยืนยัน";
  } else {
    note.className = "spectator-live-note live";
    note.textContent = isPetTurn ? "⚡ ถ่ายทอดการแบนสัตว์เลี้ยงแบบ Real-time" : "⚡ ถ่ายทอดการเลือกฮีโร่แบบ Real-time";
  }
  foot.append(note);

  container.replaceChildren(head, cardsBox, foot);
}
function updatePool() {
  const isSpectatorDraft = seat === HOST && started;
  const revealedCount = presentedMoves();
  const activeTurn = turns[revealedCount];
  const hideCenterPool = isSpectatorDraft || (started && !activeTurn && !isPlayer());
  if (hideCenterPool) {
    renderSpectatorLive();
    if (isSpectatorDraft) renderBarBans();
    $("hero-types").hidden = true;
    $("pool").hidden = true;
    if ($("pet-pool")) $("pet-pool").hidden = true;
    $("empty").hidden = true;
    return;
  }
  const query = $("search").value.trim().toLowerCase();
  const tier = $("tier").value;
  const hideUsed = $("hide").checked;
  const canAct = mayAct();
  const isPetTurn = activeTurn?.entity === "pet";
  const peekSide = activeTurn?.side;

  const rosterLabel = $("roster-label");
  if (rosterLabel) rosterLabel.textContent = isPetTurn ? "คลังสัตว์เลี้ยง" : "คลังฮีโร่";
  $("hero-types").hidden = isPetTurn;
  $("pool").hidden = isPetTurn;
  $("pet-pool").hidden = !isPetTurn;

  let visible = 0;
  if (isPetTurn) {
    for (const button of $("pet-pool").querySelectorAll("button[data-id]")) {
      const pet = petRoster.get(button.dataset.id);
      const i = usedIndexForEntity("pet", pet.id, revealedCount);
      button.hidden = (hideUsed && i >= 0) || (tier !== "all" && pet.tier !== tier) ||
        ![pet.name, pet.en].some(name => name.toLowerCase().includes(query));
      if (!button.hidden) visible++;
      button.disabled = i >= 0 || !canAct;
      button.classList.toggle("used", i >= 0);
      button.classList.toggle("banned", i >= 0);
      button.setAttribute("aria-pressed", String(selected.includes(pet.id)));
      button.classList.toggle("peek", seat === HOST && i < 0 && peekSide !== undefined && remoteSelected[peekSide].includes(pet.id));
      button.lastElementChild.textContent = i < 0 ? "" : "แบน";
    }
    $("hero-count").textContent = petRoster.size ? visible + " ตัว" : "";
    $("empty").hidden = !petRoster.size || visible > 0;
  } else {
    for (const button of $("pool").querySelectorAll("button[data-id]")) {
      const hero = roster.get(button.dataset.id);
      const i = usedIndexForEntity("hero", hero.id, revealedCount);
      const gBan = isGlobalBanned(hero);
      const pBan = activeTurn && activeTurn.entity === "hero" && activeTurn.action === "เลือก" &&
        isPersonalGlobalBanned(hero, sideSlots[activeTurn.side]);
      const anyBan = gBan || pBan;
      button.hidden = (hideUsed && (i >= 0 || anyBan)) || (tier !== "all" && hero.tier !== tier) ||
        (heroType !== "all" && hero.type !== heroType) ||
        ![hero.name, hero.en].some(name => name.toLowerCase().includes(query));
      if (!button.hidden) visible++;
      button.disabled = i >= 0 || anyBan || !canAct;
      button.classList.toggle("used", i >= 0 || anyBan);
      button.classList.toggle("banned", (i >= 0 && turns[i].action === "แบน") || anyBan);
      button.classList.toggle("global-banned", anyBan);
      button.classList.toggle("personal-banned", pBan && !gBan);
      button.setAttribute("aria-pressed", String(selected.includes(hero.id)));
      button.classList.toggle("peek", seat === HOST && i < 0 && !anyBan && peekSide !== undefined && remoteSelected[peekSide].includes(hero.id));
      button.lastElementChild.textContent = i >= 0 ? turns[i].action : gBan ? "Global" : pBan ? "ล็อกรายคน" : "";
    }
    $("hero-count").textContent = roster.size ? visible + " ตัว" : "";
    $("empty").hidden = !roster.size || visible > 0;
  }
}
function renderCountdown() {
  const timer = $("timer");
  const badge = $("timer-side-badge");
  const turn = current();
  timer.hidden = !started || !turn;
  const isSpectatorDraft = seat === HOST && started;
  if (badge) badge.hidden = isSpectatorDraft || timer.hidden;
  if (timer.hidden) return;
  const seconds = Math.ceil(timeLeft() / 1000);
  const time = isSpectatorDraft ?
    String(seconds) :
    String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
  const isPaused = !isSpectatorDraft && deadline === null;
  if (timer.textContent !== time) timer.textContent = time;
  timer.dataset.side = String(turn.side);
  timer.classList.toggle("urgent", seconds <= 10);
  timer.classList.toggle("paused", isPaused);
  if (badge && !badge.hidden) {
    badge.dataset.side = String(turn.side);
    badge.textContent = isPaused ? "⏸ หยุดเวลา · " + playerName(turn.side) : "⏱ เวลาของ " + playerName(turn.side);
  }
  if (!isSpectatorDraft) {
    const panelClock = document.querySelector(".panel-turn-timer .panel-timer-val");
    if (panelClock) {
      const panelText = isPaused ? "⏸ " + time : time;
      if (panelClock.textContent !== panelText) panelClock.textContent = panelText;
      panelClock.classList.toggle("urgent", seconds <= 10);
      panelClock.classList.toggle("paused", isPaused);
    }
  }
}
function renderBarBans() {
  const isSpectatorDraft = seat === HOST && started;
  const blueBarBans = $("blue-bans");
  const redBarBans = $("red-bans");
  if (!blueBarBans || !redBarBans) return;

  blueBarBans.hidden = !isSpectatorDraft;
  redBarBans.hidden = !isSpectatorDraft;
  if (!isSpectatorDraft) {
    blueBarBans.replaceChildren();
    redBarBans.replaceChildren();
    return;
  }

  const moveCount = presentedMoves();
  const totalSlots = totalBans + totalPetBans;
  const showBarScore = roomConfig.bestOf > 1;
  for (const side of [0, 1]) {
    const container = side === 0 ? blueBarBans : redBarBans;
    container.style.setProperty("--ban-count", String(Math.max(1, totalSlots + (showBarScore ? 1 : 0))));
    container.dataset.empty = (totalSlots === 0 && !showBarScore) ? "1" : "0";
    const heroes = teamItems(side, "แบน", "hero", moveCount);
    const pets = teamItems(side, "แบน", "pet", moveCount);
    const slots = [];
    if (showBarScore) {
      const score = competitors[sideSlots[side]].score;
      const scoreBox = node("div", "bar-score", String(score));
      scoreBox.dataset.side = String(side);
      scoreBox.title = playerName(side) + " · คะแนน " + score + " / " + winsNeeded();
      scoreBox.setAttribute("aria-label", "คะแนน " + playerName(side) + ": " + score);
      slots.push(scoreBox);
    }
    for (let i = 0; i < totalBans; i++) {
      const hero = heroes[i];
      const slot = node("div", "bar-ban-slot" + (hero ? " filled banned" : ""));
      if (hero) {
        slot.append(portraitOf(hero, "eager"));
        slot.title = hero.name;
      } else {
        slot.append(node("span", "empty", "⊘"));
        slot.title = "แบน " + (i + 1);
      }
      slots.push(slot);
    }
    for (let i = 0; i < totalPetBans; i++) {
      const pet = pets[i];
      const slot = node("div", "bar-ban-slot pet-ban-slot" + (pet ? " filled banned" : ""));
      if (pet) {
        slot.append(portraitOf(pet, "eager"), node("span", "bar-pet-badge", "🐾"));
        slot.title = "แบนสัตว์เลี้ยง: " + pet.name;
      } else {
        slot.append(node("span", "empty", "🐾"));
        slot.title = "แบนสัตว์เลี้ยง " + (i + 1);
      }
      slots.push(slot);
    }
    container.replaceChildren(...slots);
  }
}
function renderSelection() {
  const turn = turns[presentedMoves()];
  const button = $("confirm");
  const canAct = mayAct();
  const srcRoster = turn?.entity === "pet" ? petRoster : roster;
  const itemWord = turn?.entity === "pet" ? "สัตว์เลี้ยง" : "ฮีโร่";
  $("selection").textContent = selected.length && turn ?
    selected.map(id => srcRoster.get(id)?.name || id).join(" · ") + " (" + selected.length + "/" + turn.count + ")" :
    canAct ? "เลือก" + itemWord + " " + turn.count + " ตัว แล้วกดยืนยัน" : "";
  button.textContent = turn ?
    "ยืนยัน " + (turn.entity === "pet" ? "Ban สัตว์เลี้ยง" : actionLabels[turn.action]) + " " + turn.count + " ตัว" :
    "จบการดราฟ";
  button.dataset.action = turn ? actionLabels[turn.action].toLowerCase() : "";
  button.dataset.side = String(turn?.side ?? "");
  button.disabled = !canAct || selected.length !== turn?.count;
}
function clearReveal() {
  if (!reveal) return;
  clearTimeout(reveal.timer);
  reveal = null;
  $("draft-reveal").hidden = true;
}
function showReveal(duration) {
  clearReveal();
  const turn = turns[moves.length - 1];
  const from = moves.length - turn.count;
  const popup = $("draft-reveal");
  popup.dataset.side = String(turn.side);
  popup.style.setProperty("--reveal-time", duration + "ms");
  const panelEl = popup.querySelector(".reveal-panel");
  const revealed = moves.slice(from);
  if (panelEl) panelEl.classList.toggle("multi", revealed.length > 2);
  const srcRoster = turn.entity === "pet" ? petRoster : roster;
  $("reveal-title").textContent = turnSide(turn) + " · " + (turn.entity === "pet" ? "Ban สัตว์เลี้ยง" : actionLabels[turn.action]);
  $("reveal-heroes").replaceChildren(...revealed.map(id => {
    const item = srcRoster.get(id);
    const card = node("li", "reveal-card");
    card.classList.toggle("banned", turn.action === "แบน");
    card.append(portraitOf(item, "eager"), node("span", "hero-name", item.name));
    return card;
  }));
  reveal = {
    from, endsAt: performance.now() + duration, timer: setTimeout(() => {
      clearReveal();
      render();
    }, duration)
  };
  popup.hidden = false;
}
function clearTurnPopup() {
  if (!turnPopup) return;
  clearTimeout(turnPopup.timer);
  turnPopup = null;
  const popup = $("turn-popup");
  if (popup) popup.hidden = true;
}
function turnActionSentence(turn) {
  if (!turn) return "";
  return turn.entity === "pet" ?
    "แบนสัตว์เลี้ยง " + turn.count + " ตัว" :
    actionLabels[turn.action] + "ฮีโร่ " + turn.count + " ตัว";
}
function showTurnPopup(turn, moveIndex, duration = turnPopupDuration) {
  const popup = $("turn-popup");
  if (!popup || !turn) return;
  clearTurnPopup();
  const mySide = playerSide();
  const phaseName = phases[turn.phase]?.[0] || "";
  const actionText = turnActionSentence(turn);
  const turnSecs = Math.round(durationForTurn(turn) / 1000);
  popup.dataset.side = String(turn.side);
  popup.style.setProperty("--turn-popup-time", duration + "ms");
  $("turn-popup-phase").textContent = (phaseName ? phaseName + " · " : "") + "เทิร์น " + (moveIndex + 1) + " / " + turns.length;
  $("turn-popup-title").textContent = isPlayer() ?
    (mySide === turn.side ? "ตาของคุณแล้ว!" : "ตาของ " + playerName(turn.side)) :
    "ถึงคิว " + playerName(turn.side);
  $("turn-popup-action").textContent = sides[turn.side] + " ต้อง" + actionText + " (เวลา " + turnSecs + " วิ)";

  const sidesBox = $("turn-popup-sides");
  sidesBox.replaceChildren(...[0, 1].map(s => {
    const isActive = s === turn.side;
    const isMe = mySide === s;
    const box = node("div", "turn-side-box" + (isActive ? " active" : ""));
    box.dataset.side = String(s);
    const top = node("div", "turn-side-top");
    top.append(node("span", "turn-side-tag", sides[s] + (isMe ? " (คุณ)" : "")));
    const nameEl = node("strong", "turn-side-name", playerName(s));
    const taskEl = node("span", "turn-side-task", isActive ? "ต้อง" + actionText : "รออีกฝั่งดำเนินการ");
    box.append(top, nameEl, taskEl);
    return box;
  }));

  $("turn-popup-hint").textContent = (isPlayer() && mySide !== turn.side) ?
    "กรุณารอ " + playerName(turn.side) + " เลือกตัวละคร (แตะที่กล่องเพื่อปิด)" :
    "เลือกตัวละครจากคลังด้านล่างแล้วกดยืนยัน (เลือกหรือแตะเพื่อปิดทันที)";

  turnPopup = {
    turnIndex: moveIndex,
    endsAt: performance.now() + duration,
    timer: setTimeout(() => { clearTurnPopup(); }, duration)
  };
  popup.hidden = false;
}
function assignSide(side, slot) {
  if (isPlayer() || started) return;
  if (slot !== 0 && slot !== 1) return;
  const other = 1 - slot;
  sideSlots = side === 0 ? [slot, other] : [other, slot];
  syncPlayerNames();
  if (seat === HOST) revision++;
  sendState();
  render();
}
function adjustScore(side, delta) {
  if (isPlayer()) return;
  const slot = sideSlots[side];
  if (slot !== 0 && slot !== 1) return;
  const next = Math.max(0, Math.min(99, competitors[slot].score + delta));
  if (next === competitors[slot].score) return;
  competitors[slot].score = next;
  if (seat === HOST) revision++;
  sendState();
  render();
}
function pickRoundWinner(side) {
  if (isPlayer() || !started || current() || roundWinner !== null) return;
  const slot = sideSlots[side];
  if (slot !== 0 && slot !== 1) return;
  competitors[slot].score = Math.min(99, competitors[slot].score + 1);
  roundWinner = slot;
  const champion = seriesWinnerSlot();
  setStatus(champion !== null ?
    "🏆 " + slotLabel(champion) + " ชนะซีรีส์ Best of " + roomConfig.bestOf + "!" :
    "ผู้ชนะรอบที่ " + roundNumber + " คือ " + playerName(side));
  if (seat === HOST) revision++;
  sendState();
  render();
}
function prepareNextRound() {
  if (isPlayer() || !started || current()) return;
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => { });
  }
  if ($("match-up").open) $("match-up").close();
  if (roomConfig.playerGlobalBan) {
    for (const side of [0, 1]) {
      const slot = sideSlots[side];
      const pickedIds = moves.filter((_, i) => turns[i]?.side === side && turns[i]?.action === "เลือก" && turns[i]?.entity === "hero");
      competitors[slot].globalBans = uniqueStrings([...competitors[slot].globalBans, ...pickedIds]);
    }
  }
  if (roundWinner !== null) roundNumber = Math.min(999, roundNumber + 1);
  roundWinner = null;
  started = false; moves = []; selected = []; remoteSelected = [[], []]; pending = false;
  clearReveal();
  setCountdown(0);
  setMatchCountdown(0);
  setStatus("เตรียมรอบที่ " + roundNumber + " · กดเลือกชื่อผู้เล่นเพื่อจัดฝั่งทีมแล้วเริ่มดราฟ");
  if (seat === HOST) revision++;
  sendState();
  render();
}
function resetSeries() {
  if (isPlayer()) return;
  if ((competitors[0].score > 0 || competitors[1].score > 0 || roundNumber > 1 ||
    competitors[0].globalBans.length > 0 || competitors[1].globalBans.length > 0) &&
    !confirm("รีเซ็ตคะแนนซีรีส์ทั้งหมดกลับเป็น 0 - 0?")) return;
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => { });
  }
  if ($("match-up").open) $("match-up").close();
  competitors[0].score = 0;
  competitors[1].score = 0;
  competitors[0].globalBans = [];
  competitors[1].globalBans = [];
  roundNumber = 1;
  roundWinner = null;
  if (started && !current()) {
    started = false; moves = []; selected = []; remoteSelected = [[], []]; pending = false;
    clearReveal(); setCountdown(0); setMatchCountdown(0);
  }
  setStatus("รีเซ็ตคะแนนซีรีส์เป็น 0 - 0 แล้ว");
  if (seat === HOST) revision++;
  sendState();
  render();
}
function buildScoreStepGroup(side, compact = false) {
  const wrap = node("div", "series-score-ctrl" + (compact ? " compact" : ""));
  const slot = sideSlots[side];
  const score = competitors[slot].score;
  if (!isPlayer()) {
    const minus = node("button", "score-step-btn", "−");
    minus.type = "button";
    minus.disabled = score <= 0;
    minus.setAttribute("aria-label", "ลดคะแนน " + playerName(side));
    minus.onclick = () => adjustScore(side, -1);
    const val = node("span", "series-score-num", String(score));
    const plus = node("button", "score-step-btn", "+");
    plus.type = "button";
    plus.disabled = score >= 99;
    plus.setAttribute("aria-label", "เพิ่มคะแนน " + playerName(side));
    plus.onclick = () => adjustScore(side, 1);
    wrap.append(minus, val, plus);
  } else {
    wrap.append(node("span", "series-score-num", String(score)));
  }
  return wrap;
}
function buildSeriesActionRow(includeReset = false) {
  const row = node("div", "series-action-row");
  if (isPlayer() || !started || current()) return row;
  const champion = seriesWinnerSlot();
  if (roundWinner === null) {
    for (const side of [0, 1]) {
      const btn = node("button", "winner-btn " + (side === 0 ? "blue" : "red"), "🏆 " + playerName(side) + " ชนะ (+1)");
      btn.type = "button";
      btn.onclick = () => pickRoundWinner(side);
      row.append(btn);
    }
  } else {
    const winName = slotLabel(roundWinner);
    const noteText = champion !== null ?
      "🏆 " + slotLabel(champion) + " ชนะซีรีส์ Best of " + roomConfig.bestOf + "!" :
      "✓ ผู้ชนะรอบที่ " + roundNumber + ": " + winName;
    row.append(node("span", "series-result-badge" + (champion !== null ? " champion" : ""), noteText));
  }
  const nextBtn = node("button", roundWinner !== null ? "gold next-round-btn" : "next-round-btn",
    roundWinner !== null ? "เตรียมรอบถัดไป (เลือกฝั่ง / เริ่มดราฟ)" : "เริ่มรอบนี้ใหม่ / เลือกฝั่ง");
  nextBtn.type = "button";
  nextBtn.onclick = prepareNextRound;
  row.append(nextBtn);
  if (includeReset && (champion !== null || competitors[0].score > 0 || competitors[1].score > 0 || roundNumber > 1)) {
    const resetBtn = node("button", "series-reset-inline", "รีเซ็ตซีรีส์ (0-0)");
    resetBtn.type = "button";
    resetBtn.onclick = resetSeries;
    row.append(resetBtn);
  }
  return row;
}
function showMatch() {
  const view = $("match-up");
  if (current() || reveal || view.open) return;
  for (const [side, id] of ["match-blue", "match-red"].entries()) {
    const team = $(id);
    const list = node("ol", "match-lineup");
    for (const hero of teamHeroes(side, "เลือก")) {
      const portrait = node("div", "match-portrait");
      const image = imageOf(hero);
      image.loading = "eager";
      portrait.append(image);
      const card = node("li");
      card.append(portrait, node("span", "", hero.name));
      list.append(card);
    }
    team.replaceChildren(buildTeamHeading("h3", side), list);
  }
  renderMatchCountdown();
  view.showModal();
}
function renderPhases(moveCount) {
  const active = started ? moveCount : -1;
  let offset = 0;
  const list = $("phase-list");
  list.style.setProperty("--phase-cols", String(Math.max(1, phases.length)));
  list.replaceChildren(...phases.map(([name, action, groups, entity]) => {
    const end = offset + groups.reduce((total, [, count]) => total + count, 0);
    const item = node("li", active >= end ? "done" : active >= offset ? "now" : "");
    item.append(node("span", "phase-name", name));
    for (const [side, count] of groups) {
      const row = node("div", "phase-turn");
      row.dataset.side = String(side);
      row.classList.toggle("now-turn", offset === active);
      row.classList.toggle("done-turn", offset < active);
      if (offset === active) row.setAttribute("aria-current", "step");
      row.setAttribute("aria-label", describeTurn({ side, action, count, entity }));
      row.append(node("span", "", sideLabels[side]), node("span", "", "×" + count));
      item.append(row);
      offset += count;
    }
    return item;
  }));
}
function renderGlobalBanControls() {
  const classWrap = $("global-ban-classes");
  classWrap.replaceChildren(...Object.entries(heroTypes)
    .filter(([type]) => type !== "all")
    .map(([type, [label]]) => {
      const on = roomConfig.globalBanClasses.includes(type);
      const btn = node("button", "gb-chip" + (on ? " active" : ""));
      btn.type = "button";
      btn.dataset.type = type;
      btn.setAttribute("aria-pressed", String(on));
      const tIcon = typeIconNode(type, "type-symbol");
      if (tIcon) btn.append(tIcon, " ");
      btn.append(node("span", "", label));
      btn.onclick = () => {
        if (isPlayer() || started) return;
        const nextClasses = on ?
          roomConfig.globalBanClasses.filter(t => t !== type) :
          [...roomConfig.globalBanClasses, type];
        applyConfig({ ...roomConfig, globalBanClasses: nextClasses });
        if (seat === HOST) revision++;
        sendState();
        render();
      };
      return btn;
    }));

  const tierWrap = $("global-ban-tiers");
  tierWrap.replaceChildren(...rarity.map(tier => {
    const on = roomConfig.globalBanTiers.includes(tier);
    const btn = node("button", "gb-chip tier-chip" + (on ? " active" : ""));
    btn.type = "button";
    btn.dataset.tier = tier;
    btn.setAttribute("aria-pressed", String(on));
    btn.textContent = tier;
    btn.onclick = () => {
      if (isPlayer() || started) return;
      const nextTiers = on ?
        roomConfig.globalBanTiers.filter(r => r !== tier) :
        [...roomConfig.globalBanTiers, tier];
      applyConfig({ ...roomConfig, globalBanTiers: nextTiers });
      if (seat === HOST) revision++;
      sendState();
      render();
    };
    return btn;
  }));

  const bannedTotal = roster.size - availableHeroCount();
  $("global-ban-count").textContent = "แบนแล้ว " + bannedTotal + " ตัว";
  const hasAnyRule = roomConfig.globalBans.length > 0 || roomConfig.globalBanClasses.length > 0 || roomConfig.globalBanTiers.length > 0;
  $("global-ban-clear").hidden = !hasAnyRule;

  const chipsWrap = $("global-ban-chips");
  chipsWrap.hidden = roomConfig.globalBans.length === 0;
  chipsWrap.replaceChildren(...roomConfig.globalBans.map(id => {
    const hero = roster.get(id);
    const chip = node("button", "gb-selected-chip");
    chip.type = "button";
    chip.title = "คลิกเพื่อนำออกจาก Global Ban";
    chip.append(node("span", "", hero ? hero.name : id), node("span", "gb-x", "×"));
    chip.onclick = () => {
      if (isPlayer() || started) return;
      applyConfig({ ...roomConfig, globalBans: roomConfig.globalBans.filter(x => x !== id) });
      if (seat === HOST) revision++;
      sendState();
      render();
    };
    return chip;
  }));

  const query = $("global-ban-search").value.trim().toLowerCase();
  const showPicker = globalBanPickerOpen || query.length > 0;
  const picker = $("global-ban-picker");
  picker.hidden = !showPicker;
  $("global-ban-toggle").textContent = globalBanPickerOpen ? "ซ่อนรายการ" : "เลือกจากรายการ";
  if (showPicker) {
    const matched = [...roster.values()].filter(h =>
      !query || h.name.toLowerCase().includes(query) || h.en.toLowerCase().includes(query)
    );
    if (!matched.length) {
      picker.replaceChildren(node("p", "gb-picker-empty", "ไม่พบฮีโร่ที่ค้นหา"));
    } else {
      picker.replaceChildren(...matched.map(hero => {
        const directBanned = roomConfig.globalBans.includes(hero.id);
        const ruleBanned = roomConfig.globalBanClasses.includes(hero.type) || roomConfig.globalBanTiers.includes(hero.tier);
        const btn = node("button", "gb-pick-btn" + (directBanned ? " active" : "") + (ruleBanned ? " rule-banned" : ""));
        btn.type = "button";
        btn.setAttribute("aria-pressed", String(directBanned));
        btn.title = hero.name + " (" + hero.en + ")";
        btn.append(portraitOf(hero), node("span", "", hero.name));
        btn.onclick = () => {
          if (isPlayer() || started) return;
          const nextBans = directBanned ?
            roomConfig.globalBans.filter(x => x !== hero.id) :
            [...roomConfig.globalBans, hero.id];
          applyConfig({ ...roomConfig, globalBans: nextBans });
          if (seat === HOST) revision++;
          sendState();
          render();
        };
        return btn;
      }));
    }
  }

  const pEnabled = Boolean(roomConfig.playerGlobalBan);
  $("player-global-ban-enabled").checked = pEnabled;
  $("player-global-ban-box").hidden = !pEnabled;
  $("player-global-ban-hint").textContent = pEnabled ?
    "เปิดอยู่ · ฮีโร่ที่ล็อคจะห้ามเฉพาะคนนั้น Pick (ฮีโร่ที่ Pick ในรอบก่อนจะถูกเพิ่มให้อัตโนมัติเมื่อเริ่มรอบถัดไป และย้ายตามชื่อเมื่อสลับฝั่ง)" :
    "ปิดอยู่ · เปิดเพื่อล็อคฮีโร่เฉพาะรายคน (และล็อคฮีโร่ที่ Pick แล้วจากรอบก่อนให้อัตโนมัติ)";
  if (pEnabled) {
    $("player-global-ban-box").replaceChildren(...[0, 1].map(slot => {
      const assignedSide = sideSlots.indexOf(slot);
      const list = competitors[slot].globalBans;
      const card = node("div", "gb-person-card");
      card.dataset.side = String(assignedSide);

      const head = node("div", "gb-person-head");
      const titleGroup = node("div", "gb-person-title");
      titleGroup.append(
        node("strong", "", slotLabel(slot)),
        node("span", "gb-person-side", sides[assignedSide] + " · ล็อค " + list.length + " ตัว")
      );
      const actions = node("div", "gb-person-actions");
      if (list.length > 0) {
        const clearBtn = node("button", "mini-btn", "ล้าง");
        clearBtn.type = "button";
        clearBtn.onclick = () => {
          if (isPlayer() || started) return;
          competitors[slot].globalBans = [];
          if (seat === HOST) revision++;
          sendState();
          render();
        };
        actions.append(clearBtn);
      }
      const pickToggle = node("button", "mini-btn", personalBanPickerSlot === slot ? "ซ่อนรายการ" : "+ เลือกฮีโร่");
      pickToggle.type = "button";
      pickToggle.onclick = () => {
        personalBanPickerSlot = personalBanPickerSlot === slot ? null : slot;
        renderGlobalBanControls();
      };
      actions.append(pickToggle);
      head.append(titleGroup, actions);
      card.append(head);

      if (list.length > 0) {
        const chips = node("div", "gb-selected-chips");
        for (const id of list) {
          const hero = roster.get(id);
          const chip = node("button", "gb-selected-chip");
          chip.type = "button";
          chip.title = "คลิกเพื่อปลดล็อคออกจาก " + slotLabel(slot);
          chip.append(node("span", "", hero ? hero.name : id), node("span", "gb-x", "×"));
          chip.onclick = () => {
            if (isPlayer() || started) return;
            competitors[slot].globalBans = competitors[slot].globalBans.filter(x => x !== id);
            if (seat === HOST) revision++;
            sendState();
            render();
          };
          chips.append(chip);
        }
        card.append(chips);
      } else {
        card.append(node("p", "gb-person-empty", "ยังไม่มีฮีโร่ที่ถูกล็อคสำหรับ " + slotLabel(slot)));
      }

      if (personalBanPickerSlot === slot) {
        const searchInput = document.createElement("input");
        searchInput.type = "search";
        searchInput.className = "gb-person-search";
        searchInput.placeholder = "ค้นหาฮีโร่เพื่อล็อคให้ " + slotLabel(slot) + "…";
        searchInput.value = personalBanQueries[slot];
        searchInput.autocomplete = "off";
        searchInput.oninput = event => {
          personalBanQueries[slot] = event.target.value;
          const pickerBox = card.querySelector(".gb-picker");
          if (pickerBox) fillPersonalBanPicker(pickerBox, slot);
        };
        const pickerBox = node("div", "gb-picker gb-person-picker");
        fillPersonalBanPicker(pickerBox, slot);
        card.append(searchInput, pickerBox);
      }
      return card;
    }));
  }
}
function fillPersonalBanPicker(pickerBox, slot) {
  const q = personalBanQueries[slot].trim().toLowerCase();
  const matched = [...roster.values()].filter(h =>
    !q || h.name.toLowerCase().includes(q) || h.en.toLowerCase().includes(q)
  );
  if (!matched.length) {
    pickerBox.replaceChildren(node("p", "gb-picker-empty", "ไม่พบฮีโร่ที่ค้นหา"));
    return;
  }
  pickerBox.replaceChildren(...matched.map(hero => {
    const active = competitors[slot].globalBans.includes(hero.id);
    const roomBanned = isGlobalBanned(hero);
    const btn = node("button", "gb-pick-btn" + (active ? " active" : "") + (roomBanned ? " rule-banned" : ""));
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(active));
    btn.title = hero.name + " (" + hero.en + ")";
    btn.append(portraitOf(hero), node("span", "", hero.name));
    btn.onclick = () => {
      if (isPlayer() || started) return;
      competitors[slot].globalBans = active ?
        competitors[slot].globalBans.filter(x => x !== hero.id) :
        uniqueStrings([...competitors[slot].globalBans, hero.id]);
      if (seat === HOST) revision++;
      sendState();
      render();
    };
    return btn;
  }));
}
function renderLobby(saved, savedRooms, waiting) {
  if (seat === HOST) lobbyMode = "host";
  const showLobby = !started && !isPlayer();
  $("lobby-panel").hidden = !showLobby;
  if (!showLobby) return;

  const isHostTab = lobbyMode === "host";
  $("mode-local").classList.toggle("active", !isHostTab);
  $("mode-local").setAttribute("aria-selected", String(!isHostTab));
  $("mode-spectator").classList.toggle("active", isHostTab);
  $("mode-spectator").setAttribute("aria-selected", String(isHostTab));
  $("mode-local").disabled = seat === HOST && started;

  $("spectator-room-box").hidden = !isHostTab;
  $("resume-hint").hidden = isHostTab || seat !== -1 || (!saved?.code && !savedRooms.length);
  $("resume-quick").disabled = !roster.size;

  const presets = allPresets();
  const select = $("preset-select");
  select.replaceChildren(...presets.map(p => {
    const opt = node("option", "", p.name);
    opt.value = p.id;
    return opt;
  }));
  const matchedPreset = presets.find(p => p.id === selectedPresetId) || presets[0];
  select.value = matchedPreset.id;
  const isExactMatch = configsEqual(matchedPreset.config, roomConfig);
  const badge = $("preset-badge");
  badge.textContent = isExactMatch ?
    (matchedPreset.builtin ? "ค่าเริ่มต้น" : "กำลังใช้งาน") :
    "ปรับแต่งเอง";
  badge.classList.toggle("modified", !isExactMatch);
  $("preset-reset-btn").hidden = isExactMatch && matchedPreset.id === DEFAULT_PRESET_ID;

  for (const [id, val] of [
    ["best-of", roomConfig.bestOf],
    ["ban1-count", roomConfig.ban1],
    ["ban2-count", roomConfig.ban2],
    ["ban-seconds", roomConfig.banSeconds],
    ["pick-seconds", roomConfig.pickSeconds],
    ["match-minutes", Math.floor(roomConfig.matchSeconds / 60)],
    ["match-seconds", roomConfig.matchSeconds % 60],
    ["pet-ban-count", Math.max(1, roomConfig.petBan)]
  ]) {
    const el = $(id);
    if (el && document.activeElement !== el && el.value !== String(val)) el.value = String(val);
  }
  $("best-of-target").textContent = roomConfig.bestOf === 1 ? "ชนะ 1 เกม (เกมเดียว)" : "ชนะ " + winsNeeded() + " เกม";
  for (const btn of document.querySelectorAll(".best-of-preset")) {
    btn.setAttribute("aria-pressed", String(Number(btn.dataset.bo) === roomConfig.bestOf));
  }
  syncPlayerNames();
  const hasSeriesProgress = roomConfig.bestOf > 1 || roundNumber > 1 || competitors[0].score > 0 || competitors[1].score > 0;
  $("swap-sides-btn").disabled = isPlayer() || started;
  $("series-reset-btn").hidden = !(competitors[0].score > 0 || competitors[1].score > 0 || roundNumber > 1);
  const banner = $("series-lobby-banner");
  banner.hidden = !hasSeriesProgress;
  if (hasSeriesProgress) {
    const champion = seriesWinnerSlot();
    const scoreSummary = slotLabel(sideSlots[0]) + " " + competitors[sideSlots[0]].score + " - " + competitors[sideSlots[1]].score + " " + slotLabel(sideSlots[1]);
    banner.textContent = champion !== null ?
      "🏆 " + slotLabel(champion) + " ชนะซีรีส์ Best of " + roomConfig.bestOf + " (" + scoreSummary + ") · กดรีเซ็ตคะแนนหรือปรับฝั่งเพื่อเริ่มต่อ" :
      "รอบที่ " + roundNumber + " · Best of " + roomConfig.bestOf + " (ชนะ " + winsNeeded() + " เกม) · คะแนนรวม " + scoreSummary;
  }
  for (const [side, picksId, minusId, valId, plusId] of [
    [0, "blue-slot-picks", "blue-score-minus", "blue-score-val", "blue-score-plus"],
    [1, "red-slot-picks", "red-score-minus", "red-score-val", "red-score-plus"]
  ]) {
    const activeSlot = sideSlots[side];
    const score = competitors[activeSlot].score;
    $(valId).textContent = String(score);
    $(minusId).disabled = isPlayer() || score <= 0;
    $(plusId).disabled = isPlayer() || score >= 99;
    $(picksId).replaceChildren(...[0, 1].map(slot => {
      const selectedHere = activeSlot === slot;
      const btn = node("button", "slot-pick-btn" + (selectedHere ? " active" : ""));
      btn.type = "button";
      btn.dataset.side = String(side);
      btn.dataset.slot = String(slot);
      btn.setAttribute("aria-pressed", String(selectedHere));
      if (seat === HOST) {
        const dot = node("span", "online-dot" + (online[slot] ? " on" : ""));
        btn.append(dot);
      }
      const label = slotLabel(slot) + (hasSeriesProgress ? " (" + competitors[slot].score + ")" : "");
      btn.append(node("span", "", label));
      btn.onclick = () => assignSide(side, slot);
      return btn;
    }));
  }
  $("start").textContent = hasSeriesProgress ? "เริ่มดราฟ (รอบที่ " + roundNumber + ")" : "เริ่มดราฟ";
  $("pet-ban-enabled").checked = roomConfig.petBan > 0;
  $("pet-ban-options").hidden = roomConfig.petBan === 0;
  $("pet-ban-timing").value = roomConfig.petBanTiming;

  renderGlobalBanControls();

  const summary = $("lobby-summary");
  const chips = node("div", "lobby-phase-chips");
  for (const [name, action, groups, entity] of phases) {
    const perSide = groups.reduce((sum, [side, c]) => sum + (side === 0 ? c : 0), 0);
    const label = entity === "pet" ?
      name + (perSide > 1 ? " (สลับแบนฝั่งละ " + perSide + ")" : " (ฝั่งละ 1)") :
      action === "แบน" ?
        name + (perSide > 1 ? " (สลับแบนฝั่งละ " + perSide + ")" : " (แบนฝั่งละ 1)") :
        name;
    const chip = node("span", "phase-chip " + (entity === "pet" ? "pet" : action === "แบน" ? "ban" : "pick"), label);
    chips.append(chip);
  }
  const availHeroes = availableHeroCount();
  const globalRemoved = roster.size - availHeroes;
  const metaParts = [
    "Best of " + roomConfig.bestOf,
    "แบนฮีโร่ฝั่งละ " + totalBans + " ตัว",
    totalPetBans > 0 ? "แบนสัตว์เลี้ยงฝั่งละ " + totalPetBans + " ตัว" : "ไม่แบนสัตว์เลี้ยง",
    "เลือกฝั่งละ 5 ตัว",
    "รวม " + turns.length + " เทิร์น",
    "เวลาแบน " + roomConfig.banSeconds + " วิ / Pick " + roomConfig.pickSeconds + " วิ"
  ];
  if (roomConfig.matchSeconds > 0) {
    const mm = String(Math.floor(roomConfig.matchSeconds / 60)).padStart(2, "0");
    const ss = String(roomConfig.matchSeconds % 60).padStart(2, "0");
    metaParts.push("จับเวลาหน้า Match Up " + mm + ":" + ss);
  }
  if (globalRemoved > 0) metaParts.push("Global Ban กลาง " + globalRemoved + " ตัว (เหลือฮีโร่ " + availHeroes + " ตัว)");
  if (roomConfig.playerGlobalBan) {
    metaParts.push("Global Ban รายบุคคล (เปิด: " + slotLabel(0) + " " + competitors[0].globalBans.length + " / " + slotLabel(1) + " " + competitors[1].globalBans.length + ")");
  }
  const meta = node("p", "lobby-meta", metaParts.join(" · "));
  summary.replaceChildren(chips, meta);

  let hint = "";
  const badSlot = roomConfig.playerGlobalBan ? [0, 1].find(s => availableHeroCountForSlot(s) < 5) : undefined;
  if (!roster.size) hint = "กำลังโหลดคลังฮีโร่และสัตว์เลี้ยงจาก 7K Atlas…";
  else if (availHeroes < heroTurnsCount) hint = "ฮีโร่ที่เหลือหลัง Global Ban (" + availHeroes + " ตัว) ไม่พอสำหรับดราฟ (" + heroTurnsCount + " ตัว)";
  else if (badSlot !== undefined) hint = "ฮีโร่ที่เหลือสำหรับ " + slotLabel(badSlot) + " (" + availableHeroCountForSlot(badSlot) + " ตัว) ไม่พอสำหรับ Pick 5 ตัว";
  else if (petRoster.size < petTurnsCount) hint = "จำนวนสัตว์เลี้ยง (" + petRoster.size + " ตัว) ไม่พอสำหรับแบนสัตว์เลี้ยง (" + petTurnsCount + " ตัว)";
  else if (isHostTab && seat !== HOST) hint = "กด \"สร้างห้องออนไลน์\" ด้านบนเพื่อรับลิงก์เชิญผู้เล่น";
  else if (seat === HOST && !networkReady) hint = "รอผู้เล่นเข้าห้องครบ 2 ฝั่ง (" + waiting + "/2)";
  $("start-hint").textContent = hint;
}
function render() {
  const moveCount = presentedMoves();
  const turn = turns[moveCount];
  const isSpectatorDraft = seat === HOST && started;
  const showCenterDone = started && !turn && !isPlayer();
  const hideCenterPool = isSpectatorDraft || showCenterDone;
  const showDraftBoard = started || isPlayer();
  document.body.classList.toggle("spectator-draft", isSpectatorDraft);
  $("spectator-live").hidden = !hideCenterPool;
  $("roster-title").hidden = hideCenterPool;
  $("phase-list").hidden = isSpectatorDraft || !showDraftBoard;
  const barEl = document.querySelector(".bar");
  if (barEl) barEl.hidden = !showDraftBoard;
  const boardEl = document.querySelector(".board");
  if (boardEl) boardEl.hidden = !showDraftBoard;
  const filtersEl = document.querySelector(".filters");
  if (filtersEl) filtersEl.hidden = hideCenterPool;
  $("hero-types").hidden = hideCenterPool;
  $("pool").hidden = hideCenterPool;
  if ($("pet-pool")) $("pet-pool").hidden = true;
  const confirmEl = document.querySelector(".confirm");
  if (confirmEl) confirmEl.hidden = hideCenterPool;
  const footerEl = document.querySelector("footer");
  if (footerEl) footerEl.hidden = isSpectatorDraft;
  const refreshBtn = $("refresh-roster");
  if (refreshBtn) {
    refreshBtn.hidden = started || isPlayer();
    refreshBtn.disabled = started;
  }
  const atlasBadge = $("atlas-badge");
  if (atlasBadge) atlasBadge.hidden = isSpectatorDraft;

  const resetBtn = $("reset");
  const topHeader = document.querySelector(".top");
  const centerSection = document.querySelector(".center");
  if (isSpectatorDraft) {
    if (resetBtn && centerSection && resetBtn.parentElement !== centerSection) {
      centerSection.append(resetBtn);
    }
  } else {
    if (resetBtn && topHeader && resetBtn.parentElement !== topHeader) {
      topHeader.append(resetBtn);
    }
  }

  renderPhases(moveCount);
  const waiting = online.filter(Boolean).length;
  const title = !roster.size ? "กำลังโหลดคลังฮีโร่" : !turn ? "ดราฟเสร็จแล้ว · ครบทีมละ 5 ตัว" :
    seat === HOST && !peerOpen ? "กำลังเปิดห้อง…" :
      seat === HOST && !networkReady ? (started ? "ผู้เล่นหลุด · หยุดเวลาไว้จนกว่าจะกลับเข้าห้อง" : "รอผู้เล่นเข้าห้องจากลิงก์ (" + waiting + "/2)") :
        isPlayer() && stopped ? "เข้าห้องไม่ได้" :
          isPlayer() && !networkReady ? "กำลังเชื่อมต่อห้อง…" :
            isPlayer() && !(online[0] && online[1]) ? (started ? "อีกฝั่งหลุด · หยุดเวลาไว้" : "รอผู้เล่นอีกฝั่งเข้าห้อง") :
              !started ? (isPlayer() ? "รอผู้ชมเริ่มดราฟ" : "ตั้งค่าห้องแล้วกดเริ่มดราฟ") :
                "ตอนนี้ · " + describeTurn(turn);
  $("turn").textContent = title;
  $("turn").dataset.side = String(started ? turn?.side ?? "" : "");
  const next = started && turn ? turns[moveCount + turn.count] : turn;
  const nextLabel = $("next-turn");
  nextLabel.hidden = !turn;
  nextLabel.dataset.side = String(next?.side ?? "");
  nextLabel.textContent = next ? (started ? "ถัดไป · " : "เทิร์นแรก · ") + describeTurn(next) : "จบดราฟหลังเทิร์นนี้";
  $("step").textContent = moveCount + " / " + turns.length;
  $("setup").hidden = started || isPlayer();
  for (const [side, id] of ["blue-name", "red-name"].entries()) {
    const input = $(id);
    input.readOnly = isPlayer();
    if (input.value !== playerNames[side]) input.value = playerNames[side];
  }
  $("start").hidden = isPlayer();
  const insufficientPersonal = roomConfig.playerGlobalBan && (availableHeroCountForSlot(0) < 5 || availableHeroCountForSlot(1) < 5);
  $("start").disabled = !roster.size || availableHeroCount() < heroTurnsCount || insufficientPersonal || petRoster.size < petTurnsCount ||
    (lobbyMode === "host" && seat !== HOST) || (seat === HOST && !networkReady);
  $("reset").hidden = isPlayer() || !started;
  $("reset").disabled = !started || pending;
  const mySide = playerSide();
  $("connection").textContent = seat === -1 ? "เล่นเครื่องเดียว" :
    seat === HOST ? (started ? "โหมดผู้ชม (Live Draft)" : "ห้องออนไลน์ · คุณเป็นผู้ชม/คุมห้อง") :
      "ผู้เล่นฝั่ง" + sideLabels[mySide >= 0 ? mySide : seat] + (networkReady ? " · เชื่อมต่อแล้ว" : " · กำลังเชื่อมต่อ");
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(hostStoreKey) || "null"); } catch { }
  const savedRooms = loadSavedRooms();
  const activeSaved = saved && codePattern.test(saved.code) ? saved : (savedRooms[0] || null);
  renderLobby(activeSaved, savedRooms, waiting);
  $("create").hidden = seat !== -1;
  $("create").disabled = !roster.size;
  $("resume").hidden = seat !== -1 || !activeSaved?.code;
  $("resume").disabled = !roster.size;
  $("leave").hidden = seat !== HOST || isSpectatorDraft;
  $("room-code").hidden = seat === -1 || isSpectatorDraft;
  if (seat !== -1 && roomCode && !isSpectatorDraft) $("room-code").replaceChildren("ห้อง ", node("b", "", roomCode.slice(0, 4) + "…" + roomCode.slice(-4)));
  $("host-id-box").hidden = seat !== HOST || isSpectatorDraft || !hostKey;
  if (seat === HOST && !isSpectatorDraft && hostKey) {
    const fullId = encodeHostId();
    $("host-id-value").textContent = hostIdRevealed ? fullId : (roomCode + ".••••••••••••••••••••••••");
    $("host-id-toggle").textContent = hostIdRevealed ? "ซ่อน ID" : "แสดง ID";
  }
  $("host-join-box").hidden = seat !== -1 || isSpectatorDraft;
  $("host-id-btn").disabled = !roster.size;
  renderSavedRoomsBox(savedRooms);
  $("invites").hidden = seat !== HOST || isSpectatorDraft;
  if (seat === HOST && !isSpectatorDraft) {
    for (const box of $("invites").children) {
      const slot = Number(box.dataset.side);
      const assignedSide = sideSlots.indexOf(slot);
      box.style.setProperty("--side", assignedSide === 1 ? "var(--red)" : "var(--blue)");
      box.querySelector(".invite-label").textContent = "ลิงก์" + slotLabel(slot) + " (" + sides[assignedSide] + ")";
      const state = box.querySelector(".invite-state");
      state.textContent = online[slot] ? "● เข้าห้องแล้ว" : bound[slot] ? "○ หลุด รอกลับเข้า" : "○ ยังไม่มีคนเข้า";
      state.classList.toggle("on", online[slot]);
      box.querySelector(".copy-link").disabled = !peerOpen;
    }
  }
  $("show-match").hidden = Boolean(turn);
  panel(0); panel(1); updatePool(); renderSelection(); renderCountdown(); renderBarBans();
  if (hideCenterPool) renderSpectatorLive();
  $("status").textContent = lastStatus;
  if (!started || !turn || reveal || isSpectatorDraft || (isPlayer() && !networkReady)) {
    announcedTurn = -1;
    clearTurnPopup();
  } else if (announcedTurn !== moveCount) {
    announcedTurn = moveCount;
    showTurnPopup(turn, moveCount);
  }
  if (!turn && !completionShown) {
    completionShown = true;
    showMatch();
  } else if (!turn && $("match-up").open) {
    for (const [side, id] of ["match-blue", "match-red"].entries()) {
      const heading = $(id)?.querySelector(".team-title");
      if (heading) heading.replaceWith(buildTeamHeading("h3", side));
    }
    renderMatchCountdown();
  } else if (turn) {
    completionShown = false;
    if ($("match-up").open) $("match-up").close();
  }
}
function putPetRoster(petItems) {
  const usable = Array.isArray(petItems) ? petItems.filter(p => p && typeof p.id === "string" &&
    typeof p.name === "string" && typeof p.en === "string" && rarity.includes(p.tier) && typeof p.image === "string" &&
    (p.image === "" || p.image.startsWith("https://7katlas.com/images/pets/"))) : [];
  usable.sort((a, b) => rarity.indexOf(a.tier) - rarity.indexOf(b.tier) || a.en.localeCompare(b.en));
  petRoster = new Map(usable.map(p => [p.id, p]));
  $("pet-pool").replaceChildren(...[...petRoster.values()].map(pet => {
    const card = node("button", "card pet-card");
    card.type = "button";
    card.dataset.id = pet.id;
    card.dataset.tier = pet.tier;
    card.title = pet.en + " · สัตว์เลี้ยง";
    card.append(portraitOf(pet), node("small", "tier", pet.tier), node("span", "hero", pet.name), node("small", "tag"));
    return card;
  }));
}
function putRoster(items, petItems = [], typeIcons = null, rarityFrames = null) {
  if (typeIcons && typeof typeIcons === "object") {
    const merged = { ...defaultTypeIcons };
    for (const [key, url] of Object.entries(typeIcons)) {
      const norm = typeof key === "string" ? key.trim().toLowerCase() : "";
      if (norm && norm !== "all" && Object.hasOwn(heroTypes, norm) &&
        typeof url === "string" && url.startsWith(atlasClassificationPrefix)) {
        merged[norm] = url;
      }
    }
    heroTypeIcons = merged;
  }
  if (rarityFrames && typeof rarityFrames === "object") {
    const mergedFrames = { ...defaultRarityFrames };
    for (const tierKey of rarity) {
      const url = rarityFrames[tierKey];
      if (url === null) delete mergedFrames[tierKey];
      else if (typeof url === "string" && url.startsWith(atlasFramePrefix)) {
        mergedFrames[tierKey] = url;
      }
    }
    heroRarityFrames = mergedFrames;
  }
  const usable = items.filter(h => h && typeof h.id === "string" && typeof h.name === "string" &&
    typeof h.en === "string" && rarity.includes(h.tier) && typeof h.image === "string" &&
    (h.image === "" || h.image.startsWith("https://7katlas.com/images/heroes/")));
  usable.sort((a, b) => rarity.indexOf(a.tier) - rarity.indexOf(b.tier) || a.en.localeCompare(b.en));
  roster = new Map(usable.map(h => {
    const type = h.type !== "all" && Object.hasOwn(heroTypes, h.type) ?
      h.type : atlasFallbackTypes.get(h.en) ?? "all";
    return [h.id, { ...h, type }];
  }));
  renderTypeFilters();
  $("pool").replaceChildren(...[...roster.values()].map(hero => {
    const card = node("button", "card");
    card.type = "button";
    card.dataset.id = hero.id;
    card.dataset.tier = hero.tier;
    const [label] = heroTypes[hero.type];
    card.dataset.type = hero.type;
    card.title = [hero.en, hero.tier, hero.type === "all" ? "" : label].filter(Boolean).join(" · ");
    card.append(portraitOf(hero));
    const frameEl = rarityFrameNode(hero.tier);
    if (frameEl) card.append(frameEl);
    card.append(node("span", "hero", hero.name));
    const tIcon = typeIconNode(hero.type, "type-symbol");
    if (tIcon) card.append(tIcon);
    card.append(node("small", "tag"));
    return card;
  }));
  putPetRoster(petItems);
  const badge = $("atlas-badge");
  if (badge) {
    badge.textContent = roster.size ?
      "คลัง 7K Atlas: ฮีโร่ " + roster.size + " · สัตว์เลี้ยง " + petRoster.size :
      "โหลดคลังฮีโร่ไม่สำเร็จ";
  }
  const refreshBtn = $("refresh-roster");
  if (refreshBtn) refreshBtn.disabled = started;
  setStatus(!roster.size ? "โหลดคลังฮีโร่ไม่ได้ ลองรีเฟรชหน้า" :
    availableHeroCount() < heroTurnsCount ? "ฮีโร่ที่เหลือไม่พอสำหรับเริ่มดราฟ (" + availableHeroCount() + "/" + heroTurnsCount + " ตัว)" : "");
  render();
  if (roster.size && joinInfo && isPlayer() && !peer) joinRoom();
}
function advanceTurn(ids) {
  moves = [...moves, ...ids];
  revision++;
  selected = []; remoteSelected = [[], []]; pending = false;
  showReveal(revealDuration);
  setCountdown(durationForTurn(current()));
  setMatchCountdown(!current() && roomConfig.matchSeconds > 0 ? roomConfig.matchSeconds * 1000 : 0);
}
function sendState() {
  if (seat !== HOST) return;
  syncPlayerNames();
  const payload = {
    kind: "state", moves, revision, playerNames,
    competitors: competitors.map(c => ({ name: c.name, score: c.score, globalBans: c.globalBans.slice() })),
    sideSlots: sideSlots.slice(), roundNumber, roundWinner,
    started, remaining: timeLeft(),
    matchRemaining: matchTimeLeft(), revealRemaining: revealTimeLeft(), notice: lastStatus,
    online: online.slice(), running: deadline !== null,
    config: { ...roomConfig }
  };
  for (const channel of seatLinks) if (channel?.open) { try { channel.send(payload); } catch { } }
  saveHost();
}
function buildHostSnapshot() {
  return {
    code: roomCode,
    hostKey,
    privJwk: hostPrivJwk,
    pubB64: hostPubB64,
    tokens: tokens.slice(),
    bound: bound.slice(),
    moves: moves.slice(),
    revision,
    playerNames: playerNames.slice(),
    competitors: competitors.map(c => ({ name: c.name, score: c.score, globalBans: c.globalBans.slice() })),
    sideSlots: sideSlots.slice(),
    roundNumber,
    roundWinner,
    started,
    remaining: timeLeft(),
    matchRemaining: matchTimeLeft(),
    config: { ...roomConfig },
    updatedAt: Date.now()
  };
}
function loadSavedRooms() {
  try {
    const raw = JSON.parse(localStorage.getItem(hostRoomsStoreKey) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter(r => r && typeof r === "object" && codePattern.test(r.code) &&
      typeof r.hostKey === "string" && r.hostKey.length >= 16 &&
      Array.isArray(r.tokens) && r.tokens.length === 2)
      .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
      .slice(0, 10);
  } catch { return []; }
}
function writeSavedRooms(list) {
  try { localStorage.setItem(hostRoomsStoreKey, JSON.stringify(list.slice(0, 10))); } catch { }
}
function deleteSavedRoom(code) {
  const list = loadSavedRooms();
  const target = list.find(r => r.code === code);
  if (!target) return;
  const hasData = (target.moves && target.moves.length > 0) ||
    (target.competitors && (target.competitors[0]?.score > 0 || target.competitors[1]?.score > 0));
  if (hasData && !confirm("ลบข้อมูลห้อง " + code.slice(0, 6) + "… ออกจากเครื่องนี้?")) return;
  writeSavedRooms(list.filter(r => r.code !== code));
  try {
    const active = JSON.parse(localStorage.getItem(hostStoreKey) || "null");
    if (active?.code === code) localStorage.removeItem(hostStoreKey);
  } catch { }
  render();
}
function renderSavedRoomsBox(savedRooms) {
  const box = $("saved-rooms-box");
  const listEl = $("saved-rooms-list");
  if (!box || !listEl) return;
  const visible = seat === -1 && !(seat === HOST && started) && savedRooms.length > 0;
  box.hidden = !visible;
  if (!visible) return;
  listEl.replaceChildren(...savedRooms.map(room => {
    const row = node("div", "saved-room-item");
    const info = node("div", "saved-room-info");
    const slots = validPermutation(room.sideSlots) ? room.sideSlots : [0, 1];
    const comps = sanitizeCompetitors(room.competitors, room.playerNames);
    const blueName = comps[slots[0]].name.trim() || sides[0];
    const redName = comps[slots[1]].name.trim() || sides[1];
    const scoreText = (room.config?.bestOf > 1 || comps[0].score > 0 || comps[1].score > 0) ?
      " (" + comps[slots[0]].score + "-" + comps[slots[1]].score + ")" : "";
    const statusText = room.started ?
      "ดราฟ " + (room.moves?.length || 0) + " ตา" :
      "รอเริ่ม";
    info.append(
      node("strong", "saved-room-code", room.code.slice(0, 6) + "…" + room.code.slice(-4)),
      node("span", "saved-room-meta", blueName + " vs " + redName + scoreText + " · รอบ " + (room.roundNumber || 1) + " · " + statusText)
    );
    const actions = node("div", "saved-room-actions");
    const enterBtn = node("button", "mini-btn gold", "เข้าห้อง");
    enterBtn.type = "button";
    enterBtn.disabled = !roster.size;
    enterBtn.onclick = () => createRoom(room);
    const copyBtn = node("button", "mini-btn", "คัดลอก ID");
    copyBtn.type = "button";
    copyBtn.onclick = async () => {
      const fullId = room.code + "." + room.hostKey +
        (room.privJwk?.d && room.privJwk?.x && room.privJwk?.y ? "." + room.privJwk.d + "." + room.privJwk.x + "." + room.privJwk.y : "");
      try { await navigator.clipboard.writeText(fullId); setStatus("คัดลอก ID ห้อง " + room.code.slice(0, 6) + "… แล้ว"); }
      catch { window.prompt("คัดลอก ID ห้องนี้", fullId); }
    };
    const delBtn = node("button", "mini-btn saved-room-del", "ลบ");
    delBtn.type = "button";
    delBtn.onclick = () => deleteSavedRoom(room.code);
    actions.append(enterBtn, copyBtn, delBtn);
    row.append(info, actions);
    return row;
  }));
}
function saveHost() {
  if (seat !== HOST || !roomCode || !hostKey) return;
  syncPlayerNames();
  const snapshot = buildHostSnapshot();
  try {
    localStorage.setItem(hostStoreKey, JSON.stringify(snapshot));
    const existing = loadSavedRooms().filter(r => r.code !== roomCode);
    writeSavedRooms([snapshot, ...existing]);
  } catch { }
}
function tick() {
  if (reveal && revealTimeLeft() === 0) {
    clearReveal();
    render();
  }
  if (turnPopup && performance.now() >= turnPopup.endsAt) {
    clearTurnPopup();
  }
  renderCountdown();
  renderMatchCountdown();
  const turn = current();
  if (!turn || reveal || deadline === null || timeLeft() > 0 || isPlayer()) return;
  const choices = (seat === HOST ? remoteSelected[turn.side] : selected).slice();
  const needsFill = choices.length < turn.count;
  const isPet = turn.entity === "pet";
  const srcRoster = isPet ? petRoster : roster;
  const used = usedMovesByEntity(turn.entity);
  const available = [...srcRoster.keys()].filter(id => !used.includes(id) && !choices.includes(id) && !isHeroBannedForTurn(id, turn));
  while (choices.length < turn.count && available.length > 0) {
    const index = Math.floor(Math.random() * available.length);
    choices.push(available.splice(index, 1)[0]);
  }
  const noun = isPet ? "สัตว์เลี้ยง" : "ฮีโร่";
  const message = needsFill ? "ล็อก" + noun + "และสุ่มเติมช่องว่าง" : "ล็อก" + noun + "ที่เลือกไว้";
  setStatus("หมดเวลาของ " + playerName(turn.side) + " · " + message);
  advanceTurn(choices);
  sendState();
  render();
}
function resetDraft() {
  if (isPlayer() || !started || !confirm("ล้างการดราฟรอบนี้และเริ่มใหม่?")) return;
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => { });
  }
  started = false; moves = []; selected = []; remoteSelected = [[], []]; roundWinner = null; revision++;
  clearReveal();
  setCountdown(0);
  setMatchCountdown(0);
  setStatus("");
  sendState();
  render();
}
function startDraft(event) {
  event.preventDefault();
  if (started || isPlayer()) return;
  applyConfig(readConfigInputs());
  const insufficientPersonal = roomConfig.playerGlobalBan && (availableHeroCountForSlot(0) < 5 || availableHeroCountForSlot(1) < 5);
  if (availableHeroCount() < heroTurnsCount || insufficientPersonal || petRoster.size < petTurnsCount || (seat === HOST && !networkReady)) {
    render();
    return;
  }
  if (seat === HOST) {
    try {
      if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => { });
      } else if (document.documentElement.webkitRequestFullscreen) {
        document.documentElement.webkitRequestFullscreen();
      }
    } catch { }
  }
  for (const comp of competitors) comp.name = comp.name.trim();
  syncPlayerNames();
  roundWinner = null;
  started = true; revision++;
  setCountdown(durationForTurn(turns[0]));
  setStatus("");
  sendState();
  render();
}
function confirmMove() {
  tick();
  if (!mayAct() || !validSelection(selected, current(), true)) return;
  if (isPlayer()) {
    pending = true;
    link.send({ kind: "move", ids: selected, revision });
  } else {
    setStatus("");
    advanceTurn(selected);
    sendState();
  }
  render();
}
function closeEverything() {
  clearTimeout(clock); clearTimeout(retryTimer);
  const oldPeer = peer, oldLinks = [link, ...seatLinks];
  peer = null; link = null; seatLinks = [null, null];
  for (const channel of oldLinks) { try { channel?.close(); } catch { } }
  try { oldPeer?.destroy(); } catch { }
}
function localMode(message) {
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => { });
  }
  const remaining = timeLeft();
  const matchRem = matchTimeLeft();
  closeEverything();
  seat = -1; lobbyMode = "local"; networkReady = false; pending = false; peerOpen = false;
  online = [false, false]; roomCode = ""; hostKey = ""; hostPrivKey = null; hostPrivJwk = null; hostPubB64 = "";
  roomIsNew = false; hostIdRevealed = false; joinInfo = null; stopped = false;
  selected = []; remoteSelected = [[], []];
  setCountdown(remaining);
  setMatchCountdown(matchRem);
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  setStatus(message);
  render();
}

/* ======== ผู้ชม = เจ้าของห้อง (ตัวกลางของห้อง) ======== */
function hostNetworkChanged() {
  const remaining = timeLeft();
  const matchRem = matchTimeLeft();
  online = seatLinks.map(channel => Boolean(channel?.open));
  const ready = online[0] && online[1];
  if (ready !== networkReady) {
    networkReady = ready;
    setCountdown(remaining);   // ผู้เล่นไม่ครบ = หยุดเวลา, ครบ = เดินต่อ
    setMatchCountdown(matchRem);
  }
  sendState();
  render();
}
function deny(channel, text) {
  try { channel.send({ kind: "denied", text }); } catch { }
  setTimeout(() => { try { channel.close(); } catch { } }, 400);
}
async function hostData(channel, payload) {
  if (!payload || typeof payload !== "object") return;
  if (payload.kind === "hello") {
    const slot = payload.side;
    const who = typeof payload.cid === "string" ? payload.cid.slice(0, 40) : "";
    const nonce = typeof payload.nonce === "string" ? payload.nonce.slice(0, 64) : "";
    if ((slot !== 0 && slot !== 1) || !who || payload.token !== tokens[slot]) {
      if (nonce.length >= 8) {
        try {
          const sig = await signHostChallenge(roomCode + ":" + slot + ":" + nonce);
          if (channel.open) channel.send({ kind: "host-auth", nonce, sig });
        } catch { }
      }
      deny(channel, "ลิงก์ไม่ถูกต้องหรือถูกยกเลิกแล้ว ขอลิงก์ใหม่จากผู้ชม");
      return;
    }
    if (bound[slot] && bound[slot] !== who) {
      if (nonce.length >= 8) {
        try {
          const sig = await signHostChallenge(roomCode + ":" + slot + ":" + nonce);
          if (channel.open) channel.send({ kind: "host-auth", nonce, sig });
        } catch { }
      }
      deny(channel, "ลิงก์นี้มีผู้เล่นใช้เข้าห้องแล้ว (ลิงก์ละ 1 คน)");
      return;
    }
    let sig = "";
    if (nonce.length >= 8) {
      try { sig = await signHostChallenge(roomCode + ":" + slot + ":" + nonce); } catch { }
    }
    if (seat !== HOST || !channel.open || (bound[slot] && bound[slot] !== who) || payload.token !== tokens[slot]) return;
    if (nonce.length >= 8) {
      try { channel.send({ kind: "host-auth", nonce, sig }); } catch { }
    }
    const old = seatLinks[slot];
    bound[slot] = who;
    seatLinks[slot] = channel;
    channel.slot = slot;
    channel.lastSeen = performance.now();
    if (old && old !== channel) { old.replaced = true; try { old.close(); } catch { } }
    const assignedSide = sideSlots.indexOf(slot);
    setStatus(slotLabel(slot) + " (" + sides[assignedSide] + ") เข้าห้องแล้ว");
    hostNetworkChanged();
    return;
  }
  const slot = channel.slot;
  if (slot === undefined || seatLinks[slot] !== channel) return;
  const actingSide = sideSlots.indexOf(slot);
  if (payload.kind === "move" || payload.kind === "preview") {
    tick();
    const turn = current();
    const isCommit = payload.kind === "move";
    if (turn?.side === actingSide && started && networkReady && !reveal && timeLeft() > 0 &&
      payload.revision === revision && validSelection(payload.ids, turn, isCommit)) {
      if (!isCommit) {
        remoteSelected[actingSide] = payload.ids.slice();
        updatePool();
        return;
      }
      setStatus("");
      advanceTurn(payload.ids);
    }
    if (isCommit) {
      sendState();
      render();
    }
  }
}
function hostDropped(channel) {
  const slot = channel.slot;
  if (slot === undefined || seatLinks[slot] !== channel) return;
  seatLinks[slot] = null;
  const activeSide = sideSlots.indexOf(slot);
  if (activeSide >= 0) remoteSelected[activeSide] = [];
  if (!channel.replaced) setStatus(slotLabel(slot) + " หลุดจากห้อง · ลิงก์เดิมกลับเข้าได้");
  hostNetworkChanged();
}
function openHostPeer() {
  const Peer = globalThis.peerjs?.Peer || globalThis.Peer;
  if (!Peer) { localMode("โหลดระบบห้องไม่ได้ ลองรีเฟรชหน้า"); return; }
  let client;
  try { client = new Peer(roomPrefix + roomCode, peerOptions); }
  catch { localMode("เปิดห้องไม่ได้ ลองใช้ Chrome หรือ Edge"); return; }
  peer = client;
  client.on("open", () => {
    if (peer !== client) return;
    peerOpen = true; hostRetry = 0;
    setStatus(location.protocol.startsWith("http") ?
      "ห้องพร้อมแล้ว · คัดลอกลิงก์ส่งให้ผู้เล่นคนละลิงก์" :
      "ห้องพร้อมแล้ว · แต่หน้านี้เปิดจากไฟล์ในเครื่อง ลิงก์จะใช้ได้เมื่อเปิดจากเว็บ (เช่น GitHub Pages)");
    saveHost();
    render();
  });
  client.on("connection", channel => {
    if (peer !== client) { channel.close(); return; }
    channel.on("open", () => {
      setTimeout(() => { if (channel.slot === undefined && channel.open) deny(channel, "ไม่ได้รับอนุญาต"); }, 8000);
    });
    channel.on("data", payload => {
      channel.lastSeen = performance.now();
      if (peer !== client || payload?.kind === "ping") return;
      channel.rxQueue = (channel.rxQueue || Promise.resolve()).then(() => hostData(channel, payload));
    });
    channel.on("close", () => hostDropped(channel));
    channel.on("error", () => hostDropped(channel));
  });
  client.on("disconnected", () => {
    if (peer !== client) return;
    setTimeout(() => { try { if (peer === client && !client.destroyed) client.reconnect(); } catch { } }, 1500);
  });
  client.on("error", error => {
    if (peer !== client) return;
    if (error.type === "unavailable-id" && roomIsNew && hostRetry < 5) {
      peerOpen = false;
      hostRetry++;
      roomCode = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
      tokens = [deriveSlotToken(roomCode, hostKey, 0), deriveSlotToken(roomCode, hostKey, 1)];
      bound = [null, null];
      setStatus("รหัสห้องซ้ำ กำลังสุ่มรหัสห้องใหม่…");
      render();
      try { client.destroy(); } catch { }
      peer = null;
      retryTimer = setTimeout(() => { if (seat === HOST && !peer) openHostPeer(); }, 300);
      return;
    }
    if (error.type === "unavailable-id" || error.type === "network" || error.type === "server-error" ||
      error.type === "socket-error" || error.type === "socket-closed") {
      peerOpen = false;
      hostRetry++;
      if (hostRetry > 15) { localMode("เปิดห้องไม่สำเร็จ ลองสร้างห้องใหม่"); return; }
      setStatus(error.type === "unavailable-id" ?
        "กำลังกู้ห้องเดิม… (รอระบบปล่อยรหัสห้อง ครั้งที่ " + hostRetry + ")" :
        "การเชื่อมต่อมีปัญหา กำลังลองใหม่…");
      render();
      try { client.destroy(); } catch { }
      peer = null;
      retryTimer = setTimeout(() => { if (seat === HOST && !peer) openHostPeer(); }, 4000);
    } else if (error.type === "browser-incompatible") {
      localMode("เบราว์เซอร์นี้ไม่รองรับ ลองใช้ Chrome หรือ Edge");
    }
  });
}
async function createRoom(saved) {
  if (!roster.size || seat !== -1) return;
  closeEverything();
  seat = HOST; lobbyMode = "host"; peerOpen = false; hostRetry = 0; networkReady = false;
  online = [false, false]; seatLinks = [null, null]; remoteSelected = [[], []]; selected = []; pending = false;
  hostIdRevealed = false;
  clearReveal();
  const savedConfig = saved && saved.config && typeof saved.config === "object" ? sanitizeConfig(saved.config) : roomConfig;
  const savedPlan = computeDraftPlan(savedConfig);
  const savedCompetitors = saved ? sanitizeCompetitors(saved.competitors, saved.playerNames) : null;
  const savedSideSlots = saved && validPermutation(saved.sideSlots) ? saved.sideSlots.slice() : [0, 1];
  let savedJwk = null;
  if (saved && codePattern.test(saved.code) && validHistory(saved.moves, savedPlan.turns, savedPlan.turnEnds, savedPlan.config, savedSideSlots, savedCompetitors)) {
    roomIsNew = false;
    applyConfig(savedConfig);
    const matchingPreset = allPresets().find(p => configsEqual(p.config, roomConfig));
    if (matchingPreset) selectedPresetId = matchingPreset.id;
    roomCode = saved.code;
    hostKey = typeof saved.hostKey === "string" && saved.hostKey.length >= 16 ? saved.hostKey : randomToken();
    savedJwk = saved.privJwk || null;
    tokens = Array.isArray(saved.tokens) && saved.tokens.length === 2 ? saved.tokens.slice() :
      [deriveSlotToken(roomCode, hostKey, 0), deriveSlotToken(roomCode, hostKey, 1)];
    bound = Array.isArray(saved.bound) && saved.bound.length === 2 ? saved.bound.slice() : [null, null];
    moves = Array.isArray(saved.moves) ? saved.moves.slice() : [];
    revision = (saved.revision || 0) + 1;
    competitors = savedCompetitors;
    sideSlots = savedSideSlots;
    roundNumber = Number.isSafeInteger(saved.roundNumber) && saved.roundNumber >= 1 && saved.roundNumber <= 999 ? saved.roundNumber : 1;
    roundWinner = saved.roundWinner === 0 || saved.roundWinner === 1 ? saved.roundWinner : null;
    syncPlayerNames();
    started = Boolean(saved.started);
    const maxDur = maxTurnDurationMs();
    setCountdown(Math.min(maxDur, Math.max(0, Number(saved.remaining) || durationForTurn(current()) || maxDur)));
    const matchMax = (roomConfig.matchSeconds || 0) * 1000;
    const savedMatchRem = Number(saved.matchRemaining);
    setMatchCountdown(started && !current() && matchMax > 0 ?
      Math.min(matchMax, Math.max(0, Number.isFinite(savedMatchRem) ? savedMatchRem : matchMax)) : 0);
    setStatus("กำลังเปิดห้องเดิม…");
  } else {
    roomIsNew = true;
    roomCode = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    hostKey = randomToken();
    tokens = [deriveSlotToken(roomCode, hostKey, 0), deriveSlotToken(roomCode, hostKey, 1)];
    bound = [null, null];
    moves = []; revision = 0; started = false; roundNumber = 1; roundWinner = null;
    syncPlayerNames();
    setCountdown(0);
    setMatchCountdown(0);
    setStatus("กำลังสร้างห้อง…");
  }
  render();
  await ensureHostIdentity(savedJwk);
  if (seat !== HOST) return;
  saveHost();
  render();
  openHostPeer();
}
function inviteLink(side) {
  return location.href.split("#")[0] + "#join=" + roomCode + "." + side + "." + tokens[side] +
    (hostPubB64 ? "." + hostPubB64 : "");
}
async function copyInvite(slot) {
  const url = inviteLink(slot);
  const assignedSide = sideSlots.indexOf(slot);
  const targetText = slotLabel(slot) + " (" + sides[assignedSide] + ")";
  try { await navigator.clipboard.writeText(url); setStatus("คัดลอกลิงก์" + targetText + "แล้ว · ส่งให้ผู้เล่นได้เลย"); }
  catch { window.prompt("คัดลอกลิงก์นี้ส่งให้ " + targetText, url); }
}
function renewInvite(slot) {
  const assignedSide = sideSlots.indexOf(slot);
  const targetText = slotLabel(slot) + " (" + sides[assignedSide] + ")";
  if (!confirm("สร้างลิงก์ใหม่ให้ " + targetText + "? ลิงก์เก่าจะใช้ไม่ได้ และผู้เล่นที่อยู่ลิงก์นี้จะถูกนำออก")) return;
  tokens[slot] = randomToken();
  bound[slot] = null;
  const channel = seatLinks[slot];
  if (channel) { seatLinks[slot] = null; channel.replaced = true; deny(channel, "ผู้ชมนำคุณออกจากห้อง"); }
  if (assignedSide >= 0) remoteSelected[assignedSide] = [];
  setStatus("สร้างลิงก์ใหม่ให้ " + targetText + " แล้ว · ลิงก์เก่าใช้ไม่ได้อีก");
  hostNetworkChanged();
}
function closeRoom() {
  if (!confirm("ปิดห้องนี้? ผู้เล่นทั้งสองฝั่งจะหลุดออก")) return;
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => { });
  }
  const closedCode = roomCode;
  for (const channel of seatLinks) { try { channel?.send({ kind: "closed" }); } catch { } }
  try {
    localStorage.removeItem(hostStoreKey);
    if (closedCode) writeSavedRooms(loadSavedRooms().filter(r => r.code !== closedCode));
  } catch { }
  setTimeout(() => localMode("ปิดห้องแล้ว"), 150);
}

/* ======== ผู้เล่น (เข้าจากลิงก์เท่านั้น) ======== */
function joinRoom() {
  if (!joinInfo || stopped) return;
  const Peer = globalThis.peerjs?.Peer || globalThis.Peer;
  if (!Peer) { setStatus("โหลดระบบห้องไม่ได้ ลองรีเฟรชหน้า"); return; }
  closeEverything();
  seat = joinInfo.side; roomCode = joinInfo.code;
  networkReady = false; pending = false;
  let client;
  try { client = new Peer(peerOptions); }
  catch { setStatus("เข้าห้องไม่ได้ ลองใช้ Chrome หรือ Edge"); return; }
  peer = client;
  if (!networkReady) setStatus("กำลังเข้าห้อง…");
  render();
  clock = setTimeout(() => { if (peer === client && !networkReady) retryJoin("ยังเชื่อมต่อห้องไม่ได้ กำลังลองใหม่…"); }, 15000);
  client.on("open", () => {
    if (peer !== client) return;
    const channel = client.connect(roomPrefix + roomCode, { reliable: true, serialization: "json" });
    connectPlayer(channel);
  });
  client.on("error", error => {
    if (peer !== client) return;
    if (error.type === "peer-unavailable") retryJoin("ยังไม่พบห้อง · ผู้ชมต้องเปิดหน้าห้องค้างไว้ กำลังลองใหม่…");
    else if (error.type === "browser-incompatible") { stopped = true; setStatus("เบราว์เซอร์นี้ไม่รองรับ ลองใช้ Chrome หรือ Edge"); render(); }
    else retryJoin("การเชื่อมต่อมีปัญหา กำลังลองใหม่…");
  });
}
function retryJoin(message) {
  if (stopped || !isPlayer()) return;
  const remaining = timeLeft();
  const matchRem = matchTimeLeft();
  closeEverything();
  networkReady = false; pending = false; selected = [];
  setCountdown(remaining);
  setMatchCountdown(matchRem);
  setStatus(message);
  render();
  retryTimer = setTimeout(joinRoom, 3000);
}
function connectPlayer(channel) {
  link = channel;
  channel.on("open", () => {
    if (link !== channel) return;
    channel.lastSeen = performance.now();
    channel.hostNonce = randomToken();
    channel.hostVerified = !joinInfo.auth;
    channel.send({ kind: "hello", cid, side: joinInfo.side, token: joinInfo.token, nonce: channel.hostNonce });
  });
  channel.on("data", payload => {
    if (link !== channel || !payload || typeof payload !== "object") return;
    channel.lastSeen = performance.now();
    if (payload.kind === "ping") return;
    channel.rxQueue = (channel.rxQueue || Promise.resolve()).then(() => handlePlayerPacket(channel, payload));
  });
  const dropped = () => {
    if (link !== channel || stopped) return;
    retryJoin("หลุดจากห้อง กำลังเชื่อมต่อใหม่…");
  };
  channel.on("close", dropped);
  channel.on("error", dropped);
}
async function handlePlayerPacket(channel, payload) {
  if (link !== channel || !payload || typeof payload !== "object") return;
  if (payload.kind === "host-auth") {
    if (!joinInfo.auth) { channel.hostVerified = true; return; }
    const ok = payload.nonce === channel.hostNonce &&
      await verifyHostChallenge(joinInfo.auth, joinInfo.code + ":" + joinInfo.side + ":" + channel.hostNonce, payload.sig);
    if (link !== channel) return;
    if (ok) { channel.hostVerified = true; return; }
    try { channel.close(); } catch { }
    retryJoin("พบผู้แอบอ้างห้อง กำลังรอเจ้าของห้องตัวจริง…");
    return;
  }
  if (joinInfo.auth && !channel.hostVerified) {
    try { channel.close(); } catch { }
    retryJoin("พบผู้แอบอ้างห้อง กำลังรอเจ้าของห้องตัวจริง…");
    return;
  }
  if (payload.kind === "denied") {
      stopped = true; networkReady = false;
      setCountdown(0);
      setMatchCountdown(0);
      setStatus(typeof payload.text === "string" ? payload.text.slice(0, 160) : "เข้าห้องไม่ได้");
      closeEverything();
      render();
      return;
    }
    if (payload.kind === "closed") {
      stopped = true; networkReady = false;
      setCountdown(0);
      setMatchCountdown(0);
      setStatus("ผู้ชมปิดห้องแล้ว");
      closeEverything();
      render();
      return;
    }
    if (payload.kind !== "state") return;
    const delay = payload.revealRemaining ?? 0;
    const nextConfig = payload.config === undefined ? DEFAULT_CONFIG : payload.config;
    if (!isValidConfigPayload(nextConfig)) return;
    const nextPlan = computeDraftPlan(nextConfig);
    const maxDur = Math.max(nextConfig.banSeconds, nextConfig.pickSeconds, 1) * 1000;
    const matchMax = (nextPlan.config.matchSeconds || 0) * 1000;
    const matchRem = payload.matchRemaining ?? 0;
    const nextCompetitors = payload.competitors === undefined ?
      sanitizeCompetitors(null, payload.playerNames) : payload.competitors;
    const nextSideSlots = payload.sideSlots === undefined ? [0, 1] : payload.sideSlots;
    const nextRoundNumber = payload.roundNumber === undefined ? 1 : payload.roundNumber;
    const nextRoundWinner = payload.roundWinner === undefined ? null : payload.roundWinner;
    if (!isValidCompetitorsPayload(nextCompetitors) || !validPermutation(nextSideSlots)) return;
    const sanitizedNextComp = sanitizeCompetitors(nextCompetitors);
    if (!validHistory(payload.moves, nextPlan.turns, nextPlan.turnEnds, nextPlan.config, nextSideSlots, sanitizedNextComp) ||
      !Number.isSafeInteger(payload.revision) || payload.revision < 0 ||
      (networkReady && payload.revision < revision) || typeof payload.started !== "boolean" ||
      (!payload.started && payload.moves.length) || !Number.isFinite(payload.remaining) ||
      payload.remaining < 0 || payload.remaining > maxDur ||
      !Number.isFinite(matchRem) || matchRem < 0 || matchRem > matchMax ||
      !Number.isFinite(delay) || delay < 0 || delay > revealDuration + 500 ||
      !Array.isArray(payload.playerNames) ||
      payload.playerNames.length !== 2 || payload.playerNames.some(name => typeof name !== "string" || name.length > 32) ||
      !Number.isSafeInteger(nextRoundNumber) || nextRoundNumber < 1 || nextRoundNumber > 999 ||
      (nextRoundWinner !== null && nextRoundWinner !== 0 && nextRoundWinner !== 1) ||
      !Array.isArray(payload.online) || payload.online.length !== 2) return;
    clearTimeout(clock);
    const configChanged = !configsEqual(roomConfig, nextPlan.config);
    applyConfig(nextConfig);
    const newState = !networkReady || revision !== payload.revision || configChanged;
    if (newState || pending) selected = [];
    networkReady = true; pending = false;
    moves = payload.moves; revision = payload.revision;
    competitors = sanitizedNextComp;
    sideSlots = nextSideSlots.slice();
    roundNumber = nextRoundNumber;
    roundWinner = nextRoundWinner;
    syncPlayerNames();
    started = payload.started;
    online = payload.online.map(Boolean);
    if (newState) {
      clearReveal();
      if (started && moves.length && delay > 0) showReveal(delay);
    }
    setCountdown(payload.remaining);
    setMatchCountdown(started && !current() && matchMax > 0 ? matchRem : 0);
    if (payload.running === false) { deadline = null; }   // ผู้ชมหยุดเวลาเทิร์นดราฟไว้ (มีคนหลุด)
    setStatus(typeof payload.notice === "string" ? payload.notice.slice(0, 160) : "");
    render();
}
function handlePoolClick(event) {
  const activeRevision = revision;
  tick();
  if (revision !== activeRevision) return;
  const id = event.target.closest("button[data-id]")?.dataset.id;
  const turn = current();
  if (!id || !mayAct() || !validSelection([id], turn, false)) return;
  clearTurnPopup();
  if (selected.includes(id)) selected = selected.filter(choice => choice !== id);
  else if (turn.count === 1) selected = [id];
  else if (selected.length < turn.count) selected = [...selected, id];
  if (isPlayer() && link?.open) link.send({ kind: "preview", ids: selected, revision });
  updatePool();
  renderSelection();
}
$("pool").onclick = handlePoolClick;
$("pet-pool").onclick = handlePoolClick;
function renderTypeFilters() {
  const wrap = $("hero-types");
  if (!wrap) return;
  wrap.replaceChildren(...Object.entries(heroTypes).map(([type, [label, , english]]) => {
    const button = node("button", "type-filter");
    button.type = "button";
    button.dataset.type = type;
    button.title = english || label;
    button.setAttribute("aria-pressed", String(type === heroType));
    const tIcon = typeIconNode(type, "type-symbol");
    if (tIcon) button.append(tIcon);
    button.append(node("span", "", label));
    button.onclick = () => {
      heroType = type;
      for (const filter of $("hero-types").children) {
        filter.setAttribute("aria-pressed", String(filter.dataset.type === type));
      }
      updatePool();
    };
    return button;
  }));
}
renderTypeFilters();
for (const [side, id] of ["blue-name", "red-name"].entries()) {
  $(id).oninput = event => {
    if (isPlayer() || started) return;
    competitors[sideSlots[side]].name = event.target.value.slice(0, 32);
    syncPlayerNames();
    sendState();
    render();
  };
}
function readConfigInputs() {
  const parseRange = (id, min, max, fallback) => {
    const n = Number.parseInt($(id)?.value ?? "", 10);
    return Number.isSafeInteger(n) && n >= min && n <= max ? n : fallback;
  };
  const boRaw = Number.parseInt($("best-of")?.value ?? "", 10);
  const bestOf = Number.isSafeInteger(boRaw) ?
    (boRaw < 1 ? 1 : boRaw > 99 ? 99 : boRaw % 2 === 0 ? Math.min(99, boRaw + 1) : boRaw) :
    roomConfig.bestOf;
  const matchMins = parseRange("match-minutes", 0, 99, Math.floor(roomConfig.matchSeconds / 60));
  const matchSecs = parseRange("match-seconds", 0, 59, roomConfig.matchSeconds % 60);
  const petEnabled = $("pet-ban-enabled").checked;
  const petCountRaw = Number.parseInt($("pet-ban-count")?.value ?? "", 10);
  const petBan = !petEnabled ? 0 : (Number.isSafeInteger(petCountRaw) && petCountRaw >= 1 && petCountRaw <= 1000 ? petCountRaw : Math.max(1, roomConfig.petBan));
  return {
    ...roomConfig,
    bestOf,
    ban1: parseRange("ban1-count", 0, 10000, roomConfig.ban1),
    ban2: parseRange("ban2-count", 0, 10000, roomConfig.ban2),
    banSeconds: parseRange("ban-seconds", 1, 999, roomConfig.banSeconds),
    pickSeconds: parseRange("pick-seconds", 1, 999, roomConfig.pickSeconds),
    matchSeconds: matchMins * 60 + matchSecs,
    petBan,
    petBanTiming: $("pet-ban-timing").value === "end" ? "end" : "after-ban2",
    playerGlobalBan: Boolean($("player-global-ban-enabled")?.checked)
  };
}
function syncConfigNumberInputs() {
  $("best-of").value = String(roomConfig.bestOf);
  $("ban1-count").value = String(roomConfig.ban1);
  $("ban2-count").value = String(roomConfig.ban2);
  $("ban-seconds").value = String(roomConfig.banSeconds);
  $("pick-seconds").value = String(roomConfig.pickSeconds);
  $("match-minutes").value = String(Math.floor(roomConfig.matchSeconds / 60));
  $("match-seconds").value = String(roomConfig.matchSeconds % 60);
  $("pet-ban-count").value = String(Math.max(1, roomConfig.petBan));
}
function updateConfigFromLobby(normalizeInputs = false) {
  if (isPlayer() || started) return;
  const next = readConfigInputs();
  const changed = !configsEqual(roomConfig, next);
  applyConfig(next);
  if (normalizeInputs) syncConfigNumberInputs();
  if (changed && seat === HOST) revision++;
  sendState();
  render();
}
function resumeSavedRoom() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(hostStoreKey) || "null"); } catch { }
  if (!saved?.code) saved = loadSavedRooms()[0] || null;
  if (saved) createRoom(saved);
}
function parseHostIdInput(raw) {
  const text = (raw || "").trim();
  if (!text) return { error: "กรุณาวาง ID ห้องหรือรหัสห้อง" };
  const savedRooms = loadSavedRooms();
  if (codePattern.test(text.toUpperCase())) {
    const code = text.toUpperCase();
    const found = savedRooms.find(r => r.code === code);
    return found ? { room: found } : { error: "ไม่พบห้องนี้ในเครื่องนี้ กรุณาวาง ID เจ้าของห้องฉบับเต็ม" };
  }
  const match = text.match(hostIdPattern);
  if (!match) return { error: "รูปแบบ ID ห้องไม่ถูกต้อง" };
  const code = match[1].toUpperCase();
  const key = match[2].toLowerCase();
  const found = savedRooms.find(r => r.code === code);
  if (found) {
    if (found.hostKey !== key) return { error: "ID เจ้าของห้องไม่ตรงกับห้องที่บันทึกไว้" };
    return { room: found };
  }
  if (match[3] && match[4] && match[5]) {
    return {
      room: {
        code,
        hostKey: key,
        privJwk: { d: match[3], x: match[4], y: match[5] },
        tokens: [deriveSlotToken(code, key, 0), deriveSlotToken(code, key, 1)],
        bound: [null, null],
        moves: [],
        revision: 0,
        started: false,
        config: { ...roomConfig }
      }
    };
  }
  return { error: "ไม่พบข้อมูลห้องในเครื่องนี้ กรุณาวาง ID เจ้าของห้องฉบับเต็ม" };
}
function resumeByHostId() {
  if (!roster.size || seat !== -1) return;
  const input = $("host-id-input");
  const parsed = parseHostIdInput(input?.value);
  if (parsed.error) {
    setStatus(parsed.error);
    if (input) input.focus();
    return;
  }
  if (input) input.value = "";
  createRoom(parsed.room);
}
$("mode-local").onclick = () => {
  if (isPlayer() || started) return;
  if (seat === HOST) {
    closeRoom();
    return;
  }
  lobbyMode = "local";
  render();
};
$("mode-spectator").onclick = () => {
  if (isPlayer() || started) return;
  lobbyMode = "host";
  render();
};
$("preset-select").onchange = event => {
  if (isPlayer() || started) return;
  const id = event.target.value;
  const found = allPresets().find(p => p.id === id);
  if (!found) return;
  selectedPresetId = found.id;
  applyConfig(found.config);
  syncConfigNumberInputs();
  if (seat === HOST) revision++;
  sendState();
  render();
};
$("preset-reset-btn").onclick = () => {
  if (isPlayer() || started) return;
  selectedPresetId = DEFAULT_PRESET_ID;
  applyConfig(DEFAULT_CONFIG);
  syncConfigNumberInputs();
  if (seat === HOST) revision++;
  sendState();
  setStatus("คืนค่า Preset เริ่มต้น \"" + DEFAULT_PRESET_NAME + "\" แล้ว");
  render();
};
for (const id of ["best-of", "ban1-count", "ban2-count", "ban-seconds", "pick-seconds", "match-minutes", "match-seconds", "pet-ban-count"]) {
  $(id).oninput = () => updateConfigFromLobby(false);
  $(id).onchange = () => updateConfigFromLobby(true);
}
for (const btn of document.querySelectorAll(".best-of-preset")) {
  btn.onclick = () => {
    if (isPlayer() || started) return;
    $("best-of").value = btn.dataset.bo || "1";
    updateConfigFromLobby(true);
  };
}
$("swap-sides-btn").onclick = () => assignSide(0, sideSlots[1]);
$("series-reset-btn").onclick = resetSeries;
$("blue-score-minus").onclick = () => adjustScore(0, -1);
$("blue-score-plus").onclick = () => adjustScore(0, 1);
$("red-score-minus").onclick = () => adjustScore(1, -1);
$("red-score-plus").onclick = () => adjustScore(1, 1);
$("pet-ban-enabled").onchange = () => {
  if (isPlayer() || started) return;
  if ($("pet-ban-enabled").checked && Number.parseInt($("pet-ban-count").value, 10) < 1) {
    $("pet-ban-count").value = "1";
  }
  updateConfigFromLobby(true);
};
$("pet-ban-timing").onchange = () => updateConfigFromLobby(true);
$("global-ban-search").oninput = () => renderGlobalBanControls();
$("global-ban-toggle").onclick = () => {
  globalBanPickerOpen = !globalBanPickerOpen;
  renderGlobalBanControls();
};
$("global-ban-clear").onclick = () => {
  if (isPlayer() || started) return;
  applyConfig({ ...roomConfig, globalBans: [], globalBanClasses: [], globalBanTiers: [] });
  if (seat === HOST) revision++;
  sendState();
  render();
};
$("player-global-ban-enabled").onchange = () => {
  if (isPlayer() || started) return;
  if (!$("player-global-ban-enabled").checked) personalBanPickerSlot = null;
  updateConfigFromLobby(true);
};
for (const btn of document.querySelectorAll(".step-btn")) {
  btn.onclick = () => {
    if (isPlayer() || started) return;
    const target = $(btn.dataset.target);
    const delta = Number(btn.dataset.delta) || 0;
    if (!target) return;
    const min = target.min !== "" ? Number(target.min) : 0;
    const max = target.max !== "" ? Number(target.max) : Infinity;
    const currentVal = Number.parseInt(target.value, 10);
    const base = Number.isFinite(currentVal) ? currentVal : min;
    let nextVal = Math.min(max, Math.max(min, base + delta));
    if (target.id === "best-of" && nextVal % 2 === 0) {
      nextVal = delta < 0 ? Math.min(max, nextVal + 1) : Math.max(min, nextVal - 1);
    }
    target.value = String(nextVal);
    updateConfigFromLobby(true);
  };
}
$("search").oninput = $("tier").onchange = $("hide").onchange = updatePool;
$("setup").onsubmit = startDraft;
$("show-match").onclick = showMatch;
$("match-up").addEventListener("close", () => {
  if (!current()) $("show-match").focus();
});
const turnPopupPanel = document.querySelector("#turn-popup .turn-popup-panel");
if (turnPopupPanel) turnPopupPanel.onclick = clearTurnPopup;
$("confirm").onclick = confirmMove;
$("reset").onclick = resetDraft;
$("create").onclick = () => createRoom(null);
$("resume").onclick = resumeSavedRoom;
$("resume-quick").onclick = resumeSavedRoom;
$("host-id-btn").onclick = resumeByHostId;
$("host-id-input").onkeydown = event => {
  if (event.key === "Enter") { event.preventDefault(); resumeByHostId(); }
};
$("host-id-toggle").onclick = () => {
  hostIdRevealed = !hostIdRevealed;
  render();
};
$("host-id-copy").onclick = async () => {
  const fullId = encodeHostId();
  if (!fullId) return;
  try { await navigator.clipboard.writeText(fullId); setStatus("คัดลอก ID เจ้าของห้องแล้ว · เก็บไว้ส่วนตัว ห้ามส่งให้ผู้อื่น"); }
  catch { window.prompt("คัดลอก ID เจ้าของห้องนี้", fullId); }
};
$("refresh-roster").onclick = () => loadAtlasRoster(true);
$("leave").onclick = closeRoom;
for (const box of $("invites").children) {
  const side = Number(box.dataset.side);
  box.querySelector(".copy-link").onclick = () => copyInvite(side);
  box.querySelector(".renew-link").onclick = () => renewInvite(side);
}
// สัญญาณชีพ: ส่ง ping ทุก 2 วิ ถ้าเงียบเกิน 8 วิ ถือว่าหลุด (WebRTC มักไม่แจ้งทันทีเมื่ออีกฝั่งปิดแท็บ)
setInterval(() => {
  const now = performance.now();
  if (seat === HOST) {
    for (const channel of seatLinks) {
      if (!channel) continue;
      if (now - (channel.lastSeen || now) > 8000) { try { channel.close(); } catch { } hostDropped(channel); continue; }
      if (channel.open) { try { channel.send({ kind: "ping" }); } catch { } }
    }
  } else if (isPlayer() && link?.open && networkReady) {
    if (now - (link.lastSeen || now) > 8000) { retryJoin("ขาดการติดต่อกับห้อง กำลังเชื่อมต่อใหม่…"); return; }
    try { link.send({ kind: "ping" }); } catch { }
  }
}, 2000);
window.addEventListener("beforeunload", event => {
  if (seat === HOST && started && current()) { event.preventDefault(); event.returnValue = ""; }
});
{
  const match = location.hash.match(joinPattern);
  if (match) {
    joinInfo = { code: match[1], side: Number(match[2]), token: match[3], auth: match[4] || "" };
    seat = joinInfo.side; roomCode = joinInfo.code;
    lastStatus = "กำลังโหลดฮีโร่ แล้วจะเข้าห้องให้อัตโนมัติ";
  }
}

function acceptAtlas(event) {
  if (event.source !== atlasFrame?.contentWindow || event.data?.kind !== "7k-atlas-rta") return;
  clearTimeout(atlasTimer);
  if (atlasFrame) { atlasFrame.remove(); atlasFrame = null; }
  putRoster(
    Array.isArray(event.data.items) ? event.data.items : [],
    Array.isArray(event.data.pets) ? event.data.pets : [],
    event.data.typeIcons && typeof event.data.typeIcons === "object" ? event.data.typeIcons : null,
    event.data.rarityFrames && typeof event.data.rarityFrames === "object" ? event.data.rarityFrames : null
  );
}
window.addEventListener("message", acceptAtlas);

function loadAtlasRoster(isManual = false) {
  if (started) return;
  clearTimeout(atlasTimer);
  if (atlasFrame) { atlasFrame.remove(); atlasFrame = null; }
  if (isManual) setStatus("กำลังอัปเดตข้อมูลและภาพฮีโร่และสัตว์เลี้ยงล่าสุดจาก 7K Atlas…");
  const badge = $("atlas-badge");
  if (badge) badge.textContent = "คลัง 7K Atlas: กำลังอัปเดต…";
  const refreshBtn = $("refresh-roster");
  if (refreshBtn) refreshBtn.disabled = true;

  atlasFrame = document.createElement("iframe");
  atlasFrame.hidden = true;
  atlasFrame.setAttribute("sandbox", "allow-scripts");
  atlasFrame.title = "คลังฮีโร่และสัตว์เลี้ยง 7K Atlas";
  const cacheBust = Date.now();
  atlasFrame.srcdoc = '<script src="https://7katlas.com/COMBINE/codex_lite_heroes.js?t=' + cacheBust + '"><\/script>' +
    '<script src="https://7katlas.com/COMBINE/pets-L.js?t=' + cacheBust + '"><\/script>' +
    '<script src="https://7katlas.com/COMBINE/pets-R.js?t=' + cacheBust + '"><\/script>' +
    '<script src="https://7katlas.com/hero-panel.js?t=' + cacheBust + '"><\/script><script>' +
    'const items = typeof HEROES === "undefined" ? [] : HEROES.filter(h => h.status !== "unreleased").map(h => {' +
    'const p=h.portraits||{}, src=p.awk||p.s6||p.s5||p.s4||p.s3;' +
    'const type = typeof h.type === "string" ? h.type.trim().toLowerCase() : "";' +
    'return {id:h.id,name:h.name_th||h.name,en:h.name,tier:h.rarity,type,image:src ? new URL(src,"https://7katlas.com/").href : ""};' +
    '});' +
    'const rawPets = [...(typeof PETS_L === "undefined" ? [] : PETS_L), ...(typeof PETS_R === "undefined" ? [] : PETS_R)];' +
    'const pets = rawPets.filter(p => p.status !== "unreleased").map(p => ({' +
    'id:p.id,name:p.name_th||p.name,en:p.name,tier:p.rarity,image:p.icon ? new URL(p.icon,"https://7katlas.com/").href : ""' +
    '}));' +
    'const typeIcons = {};' +
    'const iconFiles = typeof HeroPanel !== "undefined" && HeroPanel?.TYPE_ICON_FILE;' +
    'if (iconFiles && typeof iconFiles === "object") {' +
    'for (const [k, file] of Object.entries(iconFiles)) {' +
    'if (typeof file === "string" && file) typeIcons[k.trim().toLowerCase()] = new URL("images/classification/" + file, "https://7katlas.com/").href;' +
    '}' +
    '}' +
    'const rarityFrames = {};' +
    'if (typeof HeroPanel !== "undefined" && typeof HeroPanel?.rarityBadgePath === "function") {' +
    'for (const t of ["L++", "L+", "L", "R"]) {' +
    'const rel = HeroPanel.rarityBadgePath(t);' +
    'rarityFrames[t] = typeof rel === "string" && rel ? new URL(rel, "https://7katlas.com/").href : null;' +
    '}' +
    '}' +
    'parent.postMessage({kind:"7k-atlas-rta",items,pets,typeIcons,rarityFrames},"*");<\/script>';
  atlasTimer = setTimeout(() => {
    if (refreshBtn) refreshBtn.disabled = started;
    if (!roster.size) setStatus("โหลดคลังฮีโร่นานกว่าปกติ ตรวจอินเทอร์เน็ตแล้วลองรีเฟรช");
    else if (isManual) setStatus("อัปเดตคลังฮีโร่ไม่สำเร็จ กำลังใช้ข้อมูลเดิม (" + roster.size + " ตัว)");
  }, 12000);
  document.body.append(atlasFrame);
}
loadAtlasRoster(false);
setInterval(tick, 200);
document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
render();
