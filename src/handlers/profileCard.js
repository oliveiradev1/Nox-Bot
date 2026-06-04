const { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require("discord.js");
const { getGuildConfig } = require("../database/guildStore");
const { getProfileEntry: getStoredProfileEntry, saveProfileBio } = require("../database/profileStore");
const { normalizeColor } = require("../utils/discord");
const { getVoiceRankRuntime } = require("../events/handlers/voiceEvents");

async function buildProfileCard(guild, member, config = getGuildConfig(guild.id), viewerId = null) {
  const user = member?.user || await guild.client.users.fetch(member?.id).catch(() => null);
  if (!user) return null;

  const profile = getStoredProfileEntry(guild.id, user.id);
  const chatConfig = config.community?.ranks?.chat || {};
  const callConfig = config.community?.ranks?.call || {};
  const chatEnabled = Boolean(chatConfig.enabled);
  const callEnabled = Boolean(callConfig.enabled);
  const chatMessages = Number(chatConfig.users?.[user.id]?.messages || 0);
  const perLevel = Math.max(1, Number(chatConfig.messagesPerLevel) || 100);
  const chatLevel = Number(chatConfig.users?.[user.id]?.level);
  const level = Number.isFinite(chatLevel) ? chatLevel : Math.floor(chatMessages / perLevel);
  const persistedCallSeconds = Number(callConfig.users?.[user.id]?.seconds || 0);
  const runtime = getVoiceRankRuntime(guild.id, user.id);
  const callSeconds = persistedCallSeconds + (member?.voice?.channelId ? runtime.cacheSeconds : 0);
  const joinDate = member?.joinedAt || null;
  const bio = String(profile.bio || "").trim() || "Sem bio cadastrada.";
  const badges = buildBadges(user, member);

  const avatarDataUri = await getAvatarDataUri(user.displayAvatarURL({ extension: "png", size: 256 }))
    .catch(() => null);
  const accent = normalizeColor(config.menuColor || "#2B6CFF");
  const svg = renderProfileSvg({
    user,
    guild,
    accent,
    avatarDataUri,
    chatEnabled,
    callEnabled,
    chatMessages,
    level,
    callSeconds,
    joinDate,
    bio,
    badges
  });

  const file = new AttachmentBuilder(Buffer.from(svg, "utf8"), { name: "profile.svg" });
  const dateText = joinDate ? formatDatePtBr(joinDate) : "Desconhecido";
  const embed = new EmbedBuilder()
    .setColor(accent)
    .setTitle(`Perfil de ${user.username}`)
    .setImage("attachment://profile.svg")
    .setDescription([
      `Bio: ${bio.slice(0, 300)}`,
      "",
      `Msg: **${chatEnabled ? chatMessages : "Sistema desativado"}** | Level: **${chatEnabled ? level : "Sistema desativado"}**`,
      `Tempo call total: **${callEnabled ? formatDuration(callSeconds) : "Sistema desativado"}**`,
      `Entrou no servidor: **${dateText}**`
    ].join("\n"));
  const components = [];
  if (!viewerId || viewerId === user.id) {
    components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`profile:bio:${guild.id}:${user.id}`)
        .setLabel("Atualizar Bio")
        .setStyle(ButtonStyle.Primary)
    ));
  }

  return { embeds: [embed], files: [file], components };
}

function buildBadges(user, member) {
  const badges = [];
  const flags = user.flags?.toArray?.() || [];
  const flagMap = {
    ActiveDeveloper: { label: "Dev Ativo", icon: "🛠️" },
    BugHunterLevel1: { label: "Caçador de Bugs", icon: "🐞" },
    BugHunterLevel2: { label: "Caçador de Bugs II", icon: "🪲" },
    CertifiedModerator: { label: "Mod Certificado", icon: "🛡️" },
    HypeSquad: { label: "HypeSquad", icon: "🎉" },
    HypeSquadOnlineHouse1: { label: "Bravery", icon: "🔥" },
    HypeSquadOnlineHouse2: { label: "Brilliance", icon: "💠" },
    HypeSquadOnlineHouse3: { label: "Balance", icon: "⚖️" },
    Partner: { label: "Parceiro", icon: "🤝" },
    PremiumEarlySupporter: { label: "Early Supporter", icon: "🌟" },
    Staff: { label: "Discord Staff", icon: "🏢" }
  };

  for (const flag of flags) {
    if (flagMap[flag]) badges.push(flagMap[flag]);
  }

  if (member?.premiumSince) badges.push({ label: "Impulsionando", icon: "💎" });
  if (Number(user.premiumType || 0) > 0) badges.push({ label: "Nitro", icon: "✨" });

  return badges.slice(0, 5);
}

async function getAvatarDataUri(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    const contentType = response.headers.get("content-type") || "image/png";
    return `data:${contentType};base64,${buffer.toString("base64")}`;
  } finally {
    clearTimeout(timeout);
  }
}

function renderProfileSvg(data) {
  const {
    user,
    guild,
    accent,
    avatarDataUri,
    chatEnabled,
    callEnabled,
    chatMessages,
    level,
    callSeconds,
    joinDate,
    bio,
    badges
  } = data;

  const joinText = joinDate ? formatDatePtBr(joinDate) : "Desconhecido";
  const bioLines = wrapText(bio, 36, 5);
  const badgeLines = badges.length ? badges.map((badge, index) => `<g transform="translate(${70 + index * 150}, 112)"><rect x="0" y="0" rx="14" ry="14" width="140" height="34" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.08)"/><text x="14" y="22" fill="#ffffff" font-size="15" font-family="Arial, sans-serif">${escapeXml(`${badge.icon} ${badge.label}`)}</text></g>`).join("") : `<text x="70" y="138" fill="rgba(255,255,255,0.7)" font-size="18" font-family="Arial, sans-serif">Nenhuma insigna encontrada</text>`;
  const avatarBlock = avatarDataUri
    ? `<image href="${avatarDataUri}" x="760" y="70" width="180" height="180" clip-path="url(#avatarClip)" preserveAspectRatio="xMidYMid slice" />`
    : renderAvatarFallback(user);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="560" viewBox="0 0 1000 560">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0d1018"/>
      <stop offset="50%" stop-color="#151a28"/>
      <stop offset="100%" stop-color="#09111d"/>
    </linearGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="rgba(255,255,255,0.18)"/>
      <stop offset="100%" stop-color="rgba(255,255,255,0.05)"/>
    </linearGradient>
    <linearGradient id="accentGlow" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${accent}"/>
      <stop offset="100%" stop-color="#ffffff"/>
    </linearGradient>
    <clipPath id="avatarClip">
      <rect x="760" y="70" width="180" height="180" rx="24" ry="24" />
    </clipPath>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="10" stdDeviation="18" flood-color="#000000" flood-opacity="0.5"/>
    </filter>
  </defs>

  <rect width="1000" height="560" fill="url(#bg)" />
  <circle cx="110" cy="80" r="150" fill="${accent}" opacity="0.12"/>
  <circle cx="920" cy="500" r="180" fill="${accent}" opacity="0.08"/>
  <path d="M-40 460 C 200 380, 360 560, 620 460 S 1000 420, 1060 520" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="2"/>
  <path d="M-40 500 C 220 420, 380 600, 640 500 S 1000 460, 1060 560" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="2"/>

  <rect x="36" y="36" width="928" height="488" rx="34" fill="url(#glass)" stroke="rgba(255,255,255,0.12)" stroke-width="1.5" filter="url(#shadow)"/>
  <rect x="36" y="36" width="928" height="8" rx="4" fill="${accent}" opacity="0.95"/>

  <text x="70" y="96" fill="#ffffff" font-size="40" font-weight="700" font-family="Arial, sans-serif">${escapeXml(user.username)}</text>
  <text x="70" y="132" fill="rgba(255,255,255,0.72)" font-size="20" font-family="Arial, sans-serif">${escapeXml(user.tag || user.username)}</text>

  <g>
    ${badgeLines}
  </g>

  <rect x="68" y="176" width="310" height="76" rx="18" fill="rgba(255,255,255,0.07)" stroke="rgba(255,255,255,0.08)"/>
  <text x="90" y="208" fill="rgba(255,255,255,0.65)" font-size="16" font-family="Arial, sans-serif">Mensagens do rank chat</text>
  <text x="90" y="234" fill="#ffffff" font-size="26" font-weight="700" font-family="Arial, sans-serif">${chatEnabled ? chatMessages : "Sistema desativado"}</text>

  <rect x="68" y="266" width="310" height="76" rx="18" fill="rgba(255,255,255,0.07)" stroke="rgba(255,255,255,0.08)"/>
  <text x="90" y="298" fill="rgba(255,255,255,0.65)" font-size="16" font-family="Arial, sans-serif">Level do rank chat</text>
  <text x="90" y="324" fill="#ffffff" font-size="26" font-weight="700" font-family="Arial, sans-serif">${chatEnabled ? level : "Sistema desativado"}</text>

  <rect x="68" y="356" width="310" height="76" rx="18" fill="rgba(255,255,255,0.07)" stroke="rgba(255,255,255,0.08)"/>
  <text x="90" y="388" fill="rgba(255,255,255,0.65)" font-size="16" font-family="Arial, sans-serif">Tempo call total</text>
  <text x="90" y="414" fill="#ffffff" font-size="24" font-weight="700" font-family="Arial, sans-serif">${callEnabled ? escapeXml(formatDuration(callSeconds)) : "Sistema desativado"}</text>

  <text x="70" y="458" fill="rgba(255,255,255,0.7)" font-size="18" font-weight="700" font-family="Arial, sans-serif">Bio</text>
  ${bioLines.map((line, index) => `<text x="70" y="${486 + index * 22}" fill="#ffffff" font-size="18" font-family="Arial, sans-serif">${escapeXml(line)}</text>`).join("")}

  <rect x="690" y="54" width="240" height="320" rx="28" fill="rgba(0,0,0,0.16)" stroke="rgba(255,255,255,0.12)"/>
  <rect x="750" y="60" width="210" height="210" rx="28" fill="rgba(255,255,255,0.06)" stroke="url(#accentGlow)" stroke-width="4" transform="rotate(8 855 165)"/>
  <rect x="762" y="72" width="176" height="176" rx="20" fill="rgba(0,0,0,0.2)" stroke="rgba(255,255,255,0.12)"/>
  ${avatarBlock}

  <text x="810" y="330" fill="${accent}" font-size="34" font-weight="700" font-family="Arial, sans-serif">${escapeXml(user.username.slice(0, 14))}</text>
  <text x="762" y="366" fill="rgba(255,255,255,0.8)" font-size="16" font-family="Arial, sans-serif">ID: ${escapeXml(user.id)}</text>
  <text x="762" y="392" fill="rgba(255,255,255,0.6)" font-size="14" font-family="Arial, sans-serif">Servidor: ${escapeXml(guild.name)}</text>
</svg>`;
}

function renderAvatarFallback(user) {
  const initials = getInitials(user.username);
  return `
    <rect x="762" y="72" width="176" height="176" rx="20" fill="#111826" />
    <circle cx="850" cy="160" r="62" fill="rgba(255,255,255,0.08)" />
    <text x="850" y="170" text-anchor="middle" fill="#ffffff" font-size="54" font-weight="700" font-family="Arial, sans-serif">${escapeXml(initials)}</text>
  `;
}

function getInitials(name) {
  return String(name || "U")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() || "")
    .join("") || "U";
}

function wrapText(text, maxCharsPerLine, maxLines) {
  const words = String(text || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (!words.length) return ["Sem bio cadastrada."];

  const lines = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    current = word;
  }
  if (current) lines.push(current);

  if (lines.length <= maxLines) return lines;
  const sliced = lines.slice(0, maxLines);
  sliced[maxLines - 1] = `${sliced[maxLines - 1].slice(0, Math.max(0, maxCharsPerLine - 1))}…`;
  return sliced;
}

function escapeXml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatDatePtBr(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "Desconhecido";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(date);
}

function formatDuration(totalSeconds) {
  const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;
  return `${hours} hora(s) ${minutes} minuto(s) ${remaining} segundo(s)`;
}

module.exports = {
  buildProfileCard,
  getStoredProfileEntry,
  saveProfileBio
};
