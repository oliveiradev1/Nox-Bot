const fs = require("fs");
const path = require("path");
const { MongoClient } = require("mongodb");
const { defaultGuildConfig } = require("../config/defaultConfig");

const DATA_DIR = path.join(__dirname, "..", "..", "data");
const CERTS_DIR = path.join(__dirname, "..", "..", "certs");
const DEFAULT_CA_FILE = path.join(CERTS_DIR, "ca-certificate.crt");
const DEFAULT_CERT_FILE = path.join(CERTS_DIR, "certificate.pem");
const DEFAULT_KEY_FILE = path.join(CERTS_DIR, "private-key.key");
const DATABASE_NAME = "nox_bot";
const COLLECTION_NAME = "guilds";
const PROFILE_COLLECTION_NAME = "profiles";
const BOT_SCOPE = resolveBotScope();
const DB_PATH = path.join(DATA_DIR, `guilds-${BOT_SCOPE}.json`);

let cache = {};
let mongoClient = null;
let mongoCollection = null;
let mongoProfileCollection = null;
let mongoOnline = false;
let reconnectTimer = null;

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

function storageKey(guildId) {
  return `${BOT_SCOPE}:${guildId}`;
}

function unscopedGuildId(key) {
  const prefix = `${BOT_SCOPE}:`;
  return String(key).startsWith(prefix) ? String(key).slice(prefix.length) : String(key);
}

function mergeDefaults(base, saved) {
  const result = Array.isArray(base) ? [...base] : { ...base };
  for (const [key, value] of Object.entries(saved || {})) {
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      base[key] &&
      typeof base[key] === "object" &&
      !Array.isArray(base[key])
    ) {
      result[key] = mergeDefaults(base[key], value);
    } else {
      result[key] = value;
    }
  }
  return result;
}

function normalizePem(value) {
  if (!value) return null;
  const text = String(value).trim();
  if (!text) return null;
  if (!text.includes("-----BEGIN")) {
    try {
      return Buffer.from(text, "base64").toString("utf8");
    } catch {
      return text;
    }
  }
  return text.replace(/\\n/g, "\n");
}

function readTlsValue(envName, filePath) {
  const fromEnv = normalizePem(process.env[envName]);
  if (fromEnv) return fromEnv;
  if (fs.existsSync(filePath)) return fs.readFileSync(path.resolve(filePath));
  return null;
}

function buildMongoOptions() {
  const options = {
    serverSelectionTimeoutMS: 8000
  };

  // Na Vercel/Docker os arquivos de certificado podem vir das variáveis
  // MONGO_CA, MONGO_CERT e MONGO_KEY (PEM em texto ou base64).
  const ca = readTlsValue("MONGO_CA", DEFAULT_CA_FILE);
  const cert = readTlsValue("MONGO_CERT", DEFAULT_CERT_FILE);
  const key = readTlsValue("MONGO_KEY", DEFAULT_KEY_FILE);

  if (ca || cert || key) options.tls = true;
  if (ca) options.ca = ca;
  if (cert) options.cert = cert;
  if (key) options.key = key;

  return options;
}

async function initDatabase() {
  cache = readDb();

  if (!process.env.MONGO_URI) {
    console.log("MONGO_URI não definido. Usando JSON local como banco.");
    return;
  }

  await connectMongo();

  if (!reconnectTimer) {
    reconnectTimer = setInterval(() => {
      if (!mongoOnline) connectMongo().catch(() => null);
    }, 30_000);
  }
}

async function connectMongo() {
  try {
    if (mongoClient) await mongoClient.close().catch(() => null);
    mongoClient = new MongoClient(process.env.MONGO_URI, buildMongoOptions());
    await mongoClient.connect();
    const db = mongoClient.db(DATABASE_NAME);
    mongoCollection = db.collection(COLLECTION_NAME);
    mongoProfileCollection = db.collection(PROFILE_COLLECTION_NAME);

    const docs = await mongoCollection.find({ botId: BOT_SCOPE }).toArray();
    const mongoData = {};
    for (const doc of docs) {
      mongoData[doc._id] = mergeDefaults(defaultGuildConfig(), doc.config || {});
    }

    cache = mergeDefaults(cache, mongoData);
    writeDb(cache);
    await syncCacheToMongo();
    mongoOnline = true;
    console.log(`MongoDB conectado para bot ${BOT_SCOPE}. JSON local ficou como fallback.`);
  } catch (error) {
    mongoOnline = false;
    console.error("Não foi possível conectar ao MongoDB. Usando JSON local como fallback.", error.message);
  }
}

async function syncCacheToMongo() {
  if (!mongoCollection) return;

  const operations = Object.entries(cache).map(([guildId, config]) => ({
    updateOne: {
      filter: { _id: guildId },
      update: { $set: { botId: BOT_SCOPE, guildId: unscopedGuildId(guildId), config, updatedAt: new Date() } },
      upsert: true
    }
  }));

  if (operations.length) await mongoCollection.bulkWrite(operations);
}

async function persistGuildToMongo(guildId, config) {
  if (!mongoOnline || !mongoCollection) return;

  try {
    await mongoCollection.updateOne(
      { _id: guildId },
      { $set: { botId: BOT_SCOPE, guildId: unscopedGuildId(guildId), config, updatedAt: new Date() } },
      { upsert: true }
    );
  } catch (error) {
    mongoOnline = false;
    console.error("MongoDB caiu. Salvando apenas no JSON local até reiniciar/reconectar.", error.message);
  }
}

async function loadProfilesFromMongo() {
  if (!mongoOnline || !mongoProfileCollection) return {};
  const docs = await mongoProfileCollection.find({ botId: BOT_SCOPE }).toArray();
  const profiles = {};
  for (const doc of docs) {
    profiles[doc._id] = doc.profile || {};
  }
  return profiles;
}

async function loadProfileFromMongo(guildId, userId) {
  if (!mongoOnline || !mongoProfileCollection) return null;

  const _id = storageKey(`${guildId}:${userId}`);
  const doc = await mongoProfileCollection.findOne({ _id }).catch(() => null);
  const profile = doc?.profile || null;
  return profile && typeof profile === "object" && Object.keys(profile).length ? profile : null;
}

async function persistProfileToMongo(guildId, userId, profile) {
  if (!mongoOnline || !mongoProfileCollection) return;

  const _id = storageKey(`${guildId}:${userId}`);
  try {
    if (!profile) {
      await mongoProfileCollection.deleteOne({ _id }).catch(() => null);
      return;
    }
    await mongoProfileCollection.updateOne(
      { _id },
      { $set: { botId: BOT_SCOPE, guildId, userId, profile, updatedAt: new Date() } },
      { upsert: true }
    );
  } catch (error) {
    mongoOnline = false;
    console.error("MongoDB caiu ao salvar profile. Usando apenas JSON local até reconectar.", error.message);
  }
}

async function getDatabaseStatus() {
  if (!process.env.MONGO_URI) {
    return { online: true, type: "JSON local", pingMs: 0 };
  }

  if (!mongoOnline || !mongoClient) {
    return { online: false, type: "MongoDB", pingMs: null };
  }

  const startedAt = Date.now();
  try {
    await mongoClient.db(DATABASE_NAME).admin().ping();
    return { online: true, type: "MongoDB", pingMs: Date.now() - startedAt };
  } catch (error) {
    mongoOnline = false;
    return { online: false, type: "MongoDB", pingMs: null, error: error.message };
  }
}

function getGuildConfig(guildId) {
  const key = storageKey(guildId);
  if (!cache[key]) {
    cache[key] = defaultGuildConfig();
    writeDb(cache);
    persistGuildToMongo(key, cache[key]);
  } else {
    const merged = mergeDefaults(defaultGuildConfig(), cache[key]);
    if (JSON.stringify(merged) !== JSON.stringify(cache[key])) {
      cache[key] = merged;
      writeDb(cache);
      persistGuildToMongo(key, cache[key]);
    }
  }
  return cache[key];
}

function saveGuildConfig(guildId, updater) {
  const key = storageKey(guildId);
  cache[key] = mergeDefaults(defaultGuildConfig(), cache[key]);
  updater(cache[key]);
  writeDb(cache);
  persistGuildToMongo(key, cache[key]);
  return cache[key];
}

async function closeDatabase() {
  if (reconnectTimer) {
    clearInterval(reconnectTimer);
    reconnectTimer = null;
  }

  if (!mongoClient) return;
  const client = mongoClient;
  mongoClient = null;
  mongoCollection = null;
  mongoProfileCollection = null;
  mongoOnline = false;
  await client.close();
}

module.exports = {
  initDatabase,
  closeDatabase,
  getDatabaseStatus,
  getGuildConfig,
  saveGuildConfig,
  loadProfilesFromMongo,
  loadProfileFromMongo,
  persistProfileToMongo
};

