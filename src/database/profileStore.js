const fs = require("fs");
const path = require("path");
const { loadProfilesFromMongo, loadProfileFromMongo, persistProfileToMongo } = require("./guildStore");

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
  return `${BOT_SCOPE}:${guildId}:${userId}`;
}

function legacyKey(guildId, userId) {
  return `${guildId}:${userId}`;
}

async function initProfileStore() {
  cache = readDb();
  const mongoProfiles = await loadProfilesFromMongo().catch(() => ({}));
  const filteredMongoProfiles = Object.fromEntries(
    Object.entries(mongoProfiles || {}).filter(([, profile]) => profile && typeof profile === "object" && Object.keys(profile).length > 0)
  );
  cache = {
    ...cache,
    ...filteredMongoProfiles
  };
  writeDb(cache);
}

async function getProfileEntry(guildId, userId) {
  const mongoProfile = await loadProfileFromMongo(guildId, userId).catch(() => null);
  if (mongoProfile) {
    const storeKey = key(guildId, userId);
    if (!cache || !Object.keys(cache).length) cache = readDb();
    cache[storeKey] = {
      ...(cache[storeKey] || {}),
      ...mongoProfile
    };
    writeDb(cache);
    return cache[storeKey];
  }

  const disk = readDb();
  cache = {
    ...(cache || {}),
    ...disk
  };
  return cache[key(guildId, userId)] || cache[legacyKey(guildId, userId)] || {};
}

async function saveProfileEntry(guildId, userId, data) {
  if (!cache || !Object.keys(cache).length) cache = readDb();
  const storeKey = key(guildId, userId);
  const oldKey = legacyKey(guildId, userId);
  if (!data) {
    delete cache[storeKey];
    delete cache[oldKey];
    writeDb(cache);
    await persistProfileToMongo(guildId, userId, null).catch(() => null);
    return null;
  }
  cache[storeKey] = {
    ...(cache[storeKey] || {}),
    ...data,
    updatedAt: Date.now()
  };
  delete cache[oldKey];
  writeDb(cache);
  await persistProfileToMongo(guildId, userId, cache[storeKey]).catch(() => null);
  return cache[storeKey];
}

async function saveProfileBio(guildId, userId, bio) {
  if (!bio) return saveProfileEntry(guildId, userId, null);
  return saveProfileEntry(guildId, userId, {
    bio: String(bio).slice(0, 300)
  });
}

async function saveProfileBadges(guildId, userId, badgeIds) {
  const normalizedBadgeIds = [...new Set((Array.isArray(badgeIds) ? badgeIds : [])
    .map(id => String(id || "").trim())
    .filter(Boolean))].slice(0, 12);

  return saveProfileEntry(guildId, userId, {
    badgeIds: normalizedBadgeIds
  });
}

async function saveProfileVisuals(guildId, userId, visuals = {}) {
  const next = {};
  if (Object.prototype.hasOwnProperty.call(visuals, "backgroundImage")) {
    next.backgroundImage = visuals.backgroundImage || null;
  }
  if (Object.prototype.hasOwnProperty.call(visuals, "rightPanelImage")) {
    next.rightPanelImage = visuals.rightPanelImage || null;
  }
  if (Object.prototype.hasOwnProperty.call(visuals, "overlayImage")) {
    next.overlayImage = visuals.overlayImage || null;
  }
  return saveProfileEntry(guildId, userId, next);
}

module.exports = {
  getProfileEntry,
  initProfileStore,
  saveProfileBio,
  saveProfileBadges,
  saveProfileEntry,
  saveProfileVisuals
};
