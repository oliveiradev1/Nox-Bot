const DEFAULT_MEMBER_COUNTER_MESSAGE = "**Membros:**";

function defaultMemberCounterEmojis() {
  return {
    0: "0️⃣",
    1: "1️⃣",
    2: "2️⃣",
    3: "3️⃣",
    4: "4️⃣",
    5: "5️⃣",
    6: "6️⃣",
    7: "7️⃣",
    8: "8️⃣",
    9: "9️⃣"
  };
}

function defaultMemberCounterConfig() {
  return {
    enabled: false,
    channelId: null,
    message: DEFAULT_MEMBER_COUNTER_MESSAGE,
    emojis: defaultMemberCounterEmojis(),
    lastUpdatedAt: null
  };
}

function normalizeMemberCounterEmojis(emojis) {
  const normalized = defaultMemberCounterEmojis();
  if (!emojis || typeof emojis !== "object") return normalized;

  if (Array.isArray(emojis)) {
    for (let i = 0; i <= 9; i += 1) {
      const value = String(emojis[i] || "").trim();
      if (value) normalized[i] = value;
    }
    return normalized;
  }

  for (let i = 0; i <= 9; i += 1) {
    const value = String(emojis[i] ?? emojis[String(i)] ?? "").trim();
    if (value) normalized[i] = value;
  }
  return normalized;
}

function renderMemberCounterDigits(count, emojis) {
  const normalized = normalizeMemberCounterEmojis(emojis);
  const digits = String(Math.max(0, Math.floor(Number(count) || 0)));
  return digits.split("").map(digit => normalized[digit] || digit).join(" ");
}

function buildMemberCounterTopic(config, memberCount) {
  const data = config?.community?.memberCounter || config || {};
  const message = String(data.message || DEFAULT_MEMBER_COUNTER_MESSAGE).trim();
  const digits = renderMemberCounterDigits(memberCount, data.emojis);
  return [message, digits].filter(Boolean).join(" ").replace(/\s+/g, " ").trim().slice(0, 1024);
}

function parseMemberCounterEmojiInput(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  const [digit, ...emojiParts] = raw.split(/\s+/);
  if (!/^[0-9]$/.test(digit)) return null;
  const emoji = emojiParts.join(" ").trim();
  if (!emoji) return null;
  return { digit, emoji };
}

function formatMemberCounterEmojiList(emojis) {
  const normalized = normalizeMemberCounterEmojis(emojis);
  return Object.keys(normalized).map(digit => `${digit}: ${normalized[digit]}`).join("\n");
}

module.exports = {
  DEFAULT_MEMBER_COUNTER_MESSAGE,
  buildMemberCounterTopic,
  defaultMemberCounterConfig,
  defaultMemberCounterEmojis,
  formatMemberCounterEmojiList,
  normalizeMemberCounterEmojis,
  parseMemberCounterEmojiInput,
  renderMemberCounterDigits
};
