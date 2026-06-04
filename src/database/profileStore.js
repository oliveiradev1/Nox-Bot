const fs = require("fs");
const path = require("path");
const { loadProfilesFromMongo, persistProfileToMongo } = require("./guildStore");

const DATA_DIR = path.join(__dirname, "..", "..", "data");
const BOT_SCOPE = resolveBotScope();
const DB_PATH = path.join(DATA_DIR, `Profiles-${BOT_SCOPE}.json`);

let cache = {};

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_PATH)) fs.writeFileSync(DB_PATH, JSON.stringify({}, null, 2));
}

function readDb() {
  ensureDataDir();
  try {
    return JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
  } catch {
    return {};
  }
}

function writeDb(db) {
  ensureDataDir();
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function resolveBotScope() {
  const tokenBotId = parseBotIdFromToken(process.env.DISCORD_TOKEN);
  return sanitizeStorageId(tokenBotId || "default");
}

function parseBotIdFromToken(token) {
  const firstPart = String(token || "").split(".")[0];
  if (!firstPart) return null;

  try {
    const normalized = firstPart.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(normalized.length + ((4 - normalized.length % 4) % 4), "=");
    const decoded = Buffer.from(padded, "base64").toString("utf8");
    return /^\d{17,20}$/.test(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

function sanitizeStorageId(value) {
  return String(value || "default").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) || "default";
}

function key(guildId, userId) {
  return `${guildId}:${userId}`;
}

async function initProfileStore() {
  cache = readDb();
  const mongoProfiles = await loadProfilesFromMongo().catch(() => ({}));
  cache = {
    ...cache,
    ...mongoProfiles
  };
  writeDb(cache);
}

function getProfileEntry(guildId, userId) {
  if (cache && cache[key(guildId, userId)]) {
    return cache[key(guildId, userId)];
  }

  const disk = readDb();
  cache = {
    ...(cache || {}),
    ...disk
  };
  return cache[key(guildId, userId)] || {};
}

function saveProfileEntry(guildId, userId, data) {
  if (!cache || !Object.keys(cache).length) cache = readDb();
  const storeKey = key(guildId, userId);
  if (!data) {
    delete cache[storeKey];
    writeDb(cache);
    persistProfileToMongo(guildId, userId, null).catch(() => null);
    return null;
  }
  cache[storeKey] = {
    ...(cache[storeKey] || {}),
    ...data,
    updatedAt: Date.now()
  };
  writeDb(cache);
  persistProfileToMongo(guildId, userId, cache[storeKey]).catch(() => null);
  return cache[storeKey];
}

function saveProfileBio(guildId, userId, bio) {
  if (!bio) return saveProfileEntry(guildId, userId, null);
  return saveProfileEntry(guildId, userId, {
    bio: String(bio).slice(0, 300)
  });
}

module.exports = {
  getProfileEntry,
  initProfileStore,
  saveProfileBio
};
