const { EmbedBuilder } = require("discord.js");
const { normalizeColor } = require("../../utils/discord");

const BLOCK_MESSAGE_ACTIONS = ["delete", "kick", "ban"];

function defaultBlockedMessagesConfig() {
  return {
    enabled: false,
    logChannelId: null,
    words: [],
    allowedRoleIds: [],
    allowedChannelIds: [],
    action: "delete",
    lastUpdatedAt: null
  };
}

function normalizeBlockedMessagesConfig(data) {
  const current = data && typeof data === "object" ? data : {};
  return {
    enabled: current.enabled !== false,
    logChannelId: current.logChannelId || null,
    words: normalizeBlockedWords(current.words),
    allowedRoleIds: normalizeIdList(current.allowedRoleIds),
    allowedChannelIds: normalizeAllowedChannels(current.allowedChannelIds),
    action: BLOCK_MESSAGE_ACTIONS.includes(current.action) ? current.action : "delete",
    lastUpdatedAt: current.lastUpdatedAt || null
  };
}

function normalizeBlockedWords(words) {
  const list = Array.isArray(words) ? words : [];
  const normalized = [];
  const seen = new Set();
  for (const word of list) {
    const cleaned = normalizePhrase(word);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    normalized.push(cleaned);
    if (normalized.length >= 3000) break;
  }
  return normalized;
}

function normalizeAllowedChannels(channels) {
  const list = Array.isArray(channels) ? channels : [];
  const normalized = [];
  const seen = new Set();
  for (const item of list) {
    const id = normalizeId(item?.id || item);
    const type = String(item?.type || "channel");
    if (!id || seen.has(`${type}:${id}`)) continue;
    seen.add(`${type}:${id}`);
    normalized.push({ id, type: type === "category" ? "category" : "channel" });
    if (normalized.length >= 100) break;
  }
  return normalized;
}

function normalizeIdList(list) {
  return [...new Set((Array.isArray(list) ? list : []).map(normalizeId).filter(Boolean))].slice(0, 100);
}

function normalizeId(value) {
  return String(value || "").trim().match(/^\d{17,20}$/)?.[0] || null;
}

function normalizePhrase(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function parseBlockedWordsInput(text) {
  return String(text || "")
    .split(/\r?\n|,/g)
    .map(item => normalizePhrase(item))
    .filter(Boolean)
    .slice(0, 100);
}

function formatBlockedWordsPreview(words) {
  const list = normalizeBlockedWords(words);
  if (!list.length) return "`Nenhuma palavra`";
  return list.slice(0, 100).map((word, index) => `${index + 1}. ${word}`).join("\n");
}

function wordMatchesBlockedWord(content, word) {
  const normalizedContent = normalizePhrase(content);
  const normalizedWord = normalizePhrase(word);
  if (!normalizedContent || !normalizedWord) return false;
  return normalizedContent.includes(normalizedWord);
}

function detectBlockedWord(content, words) {
  const normalizedContent = normalizePhrase(content);
  if (!normalizedContent) return null;
  for (const word of normalizeBlockedWords(words)) {
    if (normalizedContent.includes(word)) return word;
  }
  return null;
}

function isAllowedBlockedMessageChannel(channel, configChannels = []) {
  if (!channel) return false;
  const entries = normalizeAllowedChannels(configChannels);
  if (!entries.length) return false;
  const channelId = channel.id;
  if (entries.some(entry => entry.type === "channel" && entry.id === channelId)) return true;
  const parentId = channel.parentId || null;
  if (parentId && entries.some(entry => entry.type === "category" && entry.id === parentId)) return true;
  return false;
}

function buildBlockedMessagesListEmbeds(config) {
  const blocked = config.security?.blockMessages || {};
  const words = normalizeBlockedWords(blocked.words);
  const allowedChannels = normalizeAllowedChannels(blocked.allowedChannelIds);
  const allowedRoles = normalizeIdList(blocked.allowedRoleIds);

  const chunks = chunkText(words.map((word, index) => `${index + 1}. ${word}`).join("\n"), 1800);
  const embeds = [];
  const baseTitle = "Palavras — Configurações";
  if (!chunks.length) {
    embeds.push(new EmbedBuilder()
      .setTitle(baseTitle)
      .setColor(normalizeColor(config.menuColor))
      .setDescription("Nenhuma palavra proibida configurada."));
  } else {
    for (const chunk of chunks) {
      const embed = new EmbedBuilder()
        .setTitle(baseTitle)
        .setColor(normalizeColor(config.menuColor))
        .setDescription([
          "**Palavras bloqueadas**",
          "```",
          chunk,
          "```",
          "",
          "**Canais de exceção**",
          allowedChannels.length ? allowedChannels.map(formatChannelException).join("\n") : "`Nenhum`",
          "",
          "**Cargos de exceção**",
          allowedRoles.length ? allowedRoles.map(id => `<@&${id}>`).join("\n") : "`Nenhum`"
        ].join("\n"));
      embeds.push(embed);
    }
  }
  return embeds;
}

function chunkText(text, maxLength = 1800) {
  const raw = String(text || "");
  if (!raw) return [];
  const lines = raw.split("\n");
  const chunks = [];
  let current = "";
  for (const line of lines) {
    const next = current ? `${current}\n${line}` : line;
    if (next.length > maxLength && current) {
      chunks.push(current);
      current = line;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function formatChannelException(entry) {
  if (entry.type === "category") return `<#${entry.id}> (categoria)`;
  return `<#${entry.id}>`;
}

module.exports = {
  BLOCK_MESSAGE_ACTIONS,
  buildBlockedMessagesListEmbeds,
  defaultBlockedMessagesConfig,
  detectBlockedWord,
  formatBlockedWordsPreview,
  isAllowedBlockedMessageChannel,
  normalizeBlockedMessagesConfig,
  normalizeBlockedWords,
  normalizeId,
  normalizeAllowedChannels,
  parseBlockedWordsInput,
  wordMatchesBlockedWord
};
