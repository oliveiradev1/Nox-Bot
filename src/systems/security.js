const { PermissionsBitField } = require("discord.js");
const { sendLog, userLogEmbed } = require("../utils/logs");
const { isTrustedActor, triggerEmergencyMode } = require("./securityOps");

const spamMap = new Map();
const floodMap = new Map();

async function runMessageSecurity(message, config) {
  const s = config.security;
  if (!s.enabled || message.member.permissions.has(PermissionsBitField.Flags.ManageGuild)) return;
  if (isTrustedActor(config, message.author.id, false)) return;

  const content = message.content.toLowerCase();
  const hasLink = /(https?:\/\/|discord\.gg\/|discord\.com\/invite\/)/i.test(content);

  if (s.antiLinks && hasLink) {
    await applySecurityAction(message, s, "Anti links");
    await message.channel
      .send(`${message.author}, links não sao permitidos.`)
      .then(msg => setTimeout(() => msg.delete().catch(() => null), 5000))
      .catch(() => null);
    return sendLog(message.guild, "security", userLogEmbed("Anti links", message.member || message.author, [
      `Canal: ${message.channel}`,
      "Acao: **mensagem removida**"
    ], 0xff4d4f));
  }

  if (s.antiEveryone && (message.mentions.everyone || content.includes("@everyone") || content.includes("@here"))) {
    await applySecurityAction(message, s, "Anti everyone/here");
    return sendLog(message.guild, "security", userLogEmbed("Anti everyone/here", message.member || message.author, [
      `Canal: ${message.channel}`,
      "Acao: **tentou mencionar everyone/here**"
    ], 0xff4d4f));
  }

  if (!s.antiSpam) return;

  const key = `${message.guild.id}:${message.author.id}`;
  const now = Date.now();
  const data = spamMap.get(key) || [];
  const windowMs = Math.max(2, Number(s.spamWindowSeconds) || 6) * 1000;
  const recent = data.filter(time => now - time < windowMs);
  recent.push(now);
  spamMap.set(key, recent);

  if (recent.length >= Math.max(4, Number(s.spamLimit) || 4)) {
    await applySecurityAction(message, s, "Anti spam");
    spamMap.set(key, []);
    return sendLog(message.guild, "security", userLogEmbed("Anti spam", message.member || message.author, [
      `Canal: ${message.channel}`,
      `Acao: **${s.observeOnly ? "observar" : s.action || "timeout"}**`
    ], 0xff4d4f));
  }

  const floodKey = `${message.guild.id}:${message.channel.id}:${message.author.id}`;
  const floodWindowMs = 2_000;
  const floodLimit = 4;
  const floodData = floodMap.get(floodKey) || [];
  const floodRecent = floodData.filter(time => now - time < floodWindowMs);
  floodRecent.push(now);
  floodMap.set(floodKey, floodRecent);

  if (floodRecent.length >= floodLimit) {
    await applySecurityAction(message, { ...s, action: s.action || "timeout" }, "Flood detectado (4 mensagens em 2s)");
    floodMap.set(floodKey, []);
    await triggerEmergencyMode(message.guild, "Flood rapido detectado");
    return sendLog(message.guild, "security", userLogEmbed("Anti flood", message.member || message.author, [
      `Canal: ${message.channel}`,
      "Deteccao: **4 mensagens em ate 2 segundos**",
      `Acao: **${s.observeOnly ? "observar" : s.action || "timeout"}**`
    ], 0xff4d4f));
  }
}

async function applySecurityAction(message, settings, reason) {
  if (settings.observeOnly) return;
  const action = settings.action || "timeout";
  if (["delete", "timeout", "kick", "ban"].includes(action)) {
    await message.delete().catch(() => null);
  }
  if (action === "timeout") {
    await message.member.timeout(Math.max(5, Number(settings.timeoutSeconds) || 60) * 1000, reason).catch(() => null);
  }
  if (action === "kick") {
    await message.member.kick(reason).catch(() => null);
  }
  if (action === "ban") {
    await message.member.ban({ reason }).catch(() => null);
  }
}

module.exports = {
  runMessageSecurity
};

