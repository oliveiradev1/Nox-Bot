const { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder } = require("discord.js");
const { getGuildConfig } = require("../../database/guildStore");
const { getProfileEntry: getStoredProfileEntry, saveProfileBio, saveProfileBadges, saveProfileVisuals } = require("../../database/profileStore");
const { normalizeColor } = require("../../utils/discord");
const { getVoiceRankRuntime } = require("../../events/handlers/voiceEvents");
const { renderProfileCard } = require("../../cards/profile/generate");
const { getProfileImagePreset, listProfileImagePresets } = require("./assets");
const imageDataUriCache = new Map();

async function buildProfileCard(guild, member, config = getGuildConfig(guild.id), viewerId = null, profileOverride = null) {
  const user = await resolveProfileUser(guild, member);
  if (!user) return null;

  const profile = profileOverride || await getStoredProfileEntry(guild.id, user.id);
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
  const badges = buildBadgesV2(user, member, profile, config);

  const avatarDataUri = await getAvatarDataUri(user.displayAvatarURL({ extension: "png", size: 256 }))
    .catch(() => null);
  const guildIconDataUri = await getAvatarDataUri(guild.iconURL?.({ extension: "png", size: 256 }))
    .catch(() => null);
  const accent = normalizeColor(config.community?.profileColor || "#8A1F1F");
  const png = await renderProfileCard({
    user,
    guild,
    displayName: member?.displayName || user.globalName || user.username,
    accent,
    backgroundImage: profile.backgroundImage || null,
    rightPanelImage: profile.rightPanelImage || null,
    overlayImage: profile.overlayImage || null,
    avatarDataUri,
    guildIconDataUri,
    chatEnabled,
    callEnabled,
    chatMessages,
    level,
    callSeconds,
    joinedAt: joinDate ? formatDatePtBr(joinDate) : "Desconhecido",
    formattedMessages: new Intl.NumberFormat("pt-BR").format(Math.max(0, Math.floor(chatMessages || 0))),
    formattedCall: formatDurationCompact(callSeconds),
    shortTag: getShortTag(user),
    bio,
    boostedSince: member?.premiumSince || null,
    badges
  }).catch(error => {
    console.error("profile card render failed:", error?.message || error);
    return null;
  });
  if (!png) return null;
  const file = new AttachmentBuilder(png, { name: "profile.png" });
  const components = [];

  return { files: [file], components };
}

async function buildProfileImageEditor(guild, member, config = getGuildConfig(guild.id), viewerId = null) {
  const user = await resolveProfileUser(guild, member);
  if (!user) return null;

  const profile = await getStoredProfileEntry(guild.id, user.id);
  const preview = await buildProfileCard(guild, member, config, null, profile);
  if (!preview) return null;

  const backgroundLabel = profile.backgroundImage ? "Personalizado" : "Padrão";
  const rightPanelLabel = profile.rightPanelImage ? "Personalizado" : "Padrão";
  const allPresets = listProfileImagePresets();
  const backgroundPresets = listProfileImagePresets("background");
  const panelPresets = listProfileImagePresets("rightPanel");

  const summary = new EmbedBuilder()
    .setTitle("Editor de imagem do perfil")
    .setColor(normalizeColor(config.community?.profileColor || "#8A1F1F"))
    .setDescription([
      `Usuário: ${member?.toString?.() || `<@${user.id}>`}`,
      "",
      "Escolha um slot, envie uma imagem personalizada ou selecione um preset pronto.",
      "A prévia abaixo atualiza sempre que você salva uma mudança."
    ].join("\n"))
    .addFields(
      { name: "Fundo", value: backgroundLabel, inline: true },
      { name: "Card direito", value: rightPanelLabel, inline: true },
      { name: "Presets prontos", value: `${allPresets.length} opções`, inline: true }
    )
    .setFooter({ text: "Perfil visual ao vivo" });

  const actionRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`profile:image:upload:bg:${guild.id}:${user.id}`).setLabel("Enviar Fundo").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`profile:image:upload:right:${guild.id}:${user.id}`).setLabel("Enviar Card").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`profile:image:clear:bg:${guild.id}:${user.id}`).setLabel("Remover Fundo").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`profile:image:clear:right:${guild.id}:${user.id}`).setLabel("Remover Card").setStyle(ButtonStyle.Secondary)
  );

  const presetMenu = new StringSelectMenuBuilder()
    .setCustomId(`profile:image:preset:${guild.id}:${user.id}`)
    .setPlaceholder("Aplicar preset pronto")
    .addOptions([
      ...backgroundPresets.map(preset => ({
        label: preset.label,
        description: preset.description,
        value: `bg:${preset.id}`
      })),
      ...panelPresets.map(preset => ({
        label: preset.label,
        description: preset.description,
        value: `right:${preset.id}`
      }))
    ].slice(0, 25));

  const footerRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`profile:image:back:${guild.id}:${user.id}`).setLabel("Voltar").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`profile:image:reset:${guild.id}:${user.id}`).setLabel("Padrão Total").setStyle(ButtonStyle.Danger)
  );

  return {
    embeds: [summary],
    files: preview.files,
    components: [...(preview.components || []), new ActionRowBuilder().addComponents(presetMenu), actionRow, footerRow]
  };
}

async function setProfileImageSlot(guildId, userId, slot, imageUrl) {
  const data = {};
  if (slot === "bg") data.backgroundImage = imageUrl || null;
  if (slot === "right") data.rightPanelImage = imageUrl || null;
  return saveProfileVisuals(guildId, userId, data);
}

async function resetProfileImages(guildId, userId) {
  return saveProfileVisuals(guildId, userId, {
    backgroundImage: null,
    rightPanelImage: null,
    overlayImage: null
  });
}

function getProfileImagePresetByValue(value) {
  const [slot, presetId] = String(value || "").split(":");
  const preset = getProfileImagePreset(presetId);
  if (!preset) return null;
  return { slot, preset };
}

async function resolveProfileUser(guild, member) {
  if (!guild || !member?.id) return null;
  const fresh = await guild.client.users.fetch(member.id).catch(() => null);
  return fresh || member.user || null;
}

function buildBadgesV2(user, member, profile, config) {
  const badges = [];
  const flags = [
    ...(user.flags?.toArray?.() || []),
    ...(user.publicFlags?.toArray?.() || [])
  ];

  const flagMap = {
    ActiveDeveloper: { label: "Dev Ativo", kind: "asset", assetKey: "developer" },
    BugHunterLevel1: { label: "Caçador de Bugs", kind: "asset", assetKey: "bughunter_1" },
    BugHunterLevel2: { label: "Caçador de Bugs II", kind: "asset", assetKey: "bughunter_2" },
    CertifiedModerator: { label: "Mod Certificado", kind: "emoji", emoji: "🛡️" },
    HypeSquad: { label: "HypeSquad", kind: "asset", assetKey: "hypesquad_events" },
    HypeSquadOnlineHouse1: { label: "Bravery", kind: "asset", assetKey: "bravery" },
    HypeSquadOnlineHouse2: { label: "Brilliance", kind: "asset", assetKey: "brilliance" },
    HypeSquadOnlineHouse3: { label: "Balance", kind: "asset", assetKey: "balance" },
    Partner: { label: "Parceiro", kind: "asset", assetKey: "partner" },
    PremiumEarlySupporter: { label: "Early Supporter", kind: "asset", assetKey: "early_supporter" },
    Staff: { label: "Discord Staff", kind: "asset", assetKey: "staff" }
  };

  flagMap.VerifiedBot = { label: "Bot Verificado", kind: "emoji", emoji: "🤖" };
  flagMap.VerifiedBotDeveloper = { label: "Bot Dev", kind: "emoji", emoji: "🧩" };

  for (const flag of flags) {
    if (flagMap[flag] && !badges.some(item => item.label === flagMap[flag].label)) badges.push(flagMap[flag]);
  }

  if (member?.premiumSince) {
    badges.push({ label: "Impulsionando", kind: "asset", assetKey: getBoostBadgeAssetKey(member.premiumSince) });
  }
  if (Number(user.premiumType || 0) > 0) {
    badges.push({ label: "Nitro", kind: "asset", assetKey: "nitro" });
  }

  const definitions = Array.isArray(config?.community?.profileBadges?.definitions) ? config.community.profileBadges.definitions : [];
  const definitionMap = new Map(definitions.map(def => [String(def.id || "").trim(), def]));
  const assignedIds = Array.isArray(profile?.badgeIds)
    ? profile.badgeIds
    : Array.isArray(profile?.customBadgeIds)
      ? profile.customBadgeIds
      : [];

  for (const badgeId of assignedIds) {
    const definition = definitionMap.get(String(badgeId || "").trim());
    if (!definition) continue;
    const customBadge = buildCustomBadge(definition);
    if (customBadge && !badges.some(item => item.id === customBadge.id)) badges.push(customBadge);
  }

  const priority = {
    Nitro: 0,
    Impulsionando: 1,
    HypeSquad: 2,
    "Early Supporter": 3,
    "Dev Ativo": 4,
    "Caçador de Bugs": 5
  };

  return badges
    .sort((left, right) => (priority[left.label] ?? 99) - (priority[right.label] ?? 99))
    .slice(0, 20);
}

function buildCustomBadge(definition) {
  const id = String(definition?.id || "").trim();
  if (!id) return null;
  const name = String(definition?.name || id).trim().slice(0, 64) || id;
  const emoji = String(definition?.emoji || "").trim();
  const emojiUrl = String(definition?.emojiUrl || "").trim();
  if (emojiUrl) return { id, label: name, kind: "image", src: emojiUrl, custom: true };
  if (emoji) return { id, label: name, kind: "emoji", emoji, custom: true };
  return { id, label: name, kind: "emoji", emoji: "⭐", custom: true };
}

function getBoostBadgeAssetKey(boostedSince) {
  if (!boostedSince) return "boosting_1";
  const started = new Date(boostedSince);
  if (Number.isNaN(started.getTime())) return "boosting_1";
  const now = new Date();
  const months = Math.max(0, (now.getUTCFullYear() - started.getUTCFullYear()) * 12 + (now.getUTCMonth() - started.getUTCMonth()));
  const tier = Math.max(1, Math.min(9, months + 1));
  return `boosting_${tier}`;
}

function buildBadges(user, member) {
  const badges = [];
  const flags = [
    ...(user.flags?.toArray?.() || []),
    ...(user.publicFlags?.toArray?.() || [])
  ];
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

  flagMap.VerifiedBot = { label: "Bot Verificado", icon: "🤖" };
  flagMap.VerifiedBotDeveloper = { label: "Bot Dev", icon: "🧩" };

  for (const flag of flags) {
    if (flagMap[flag] && !badges.some(item => item.label === flagMap[flag].label)) badges.push(flagMap[flag]);
  }

  if (member?.premiumSince) badges.push({ label: "Impulsionando", icon: "💎" });
  if (Number(user.premiumType || 0) > 0) badges.push({ label: "Nitro", icon: "✨" });

  const priority = {
    Nitro: 0,
    Impulsionando: 1,
    HypeSquad: 2,
    "Early Supporter": 3,
    "Dev Ativo": 4,
    "Caçador de Bugs": 5
  };

  return badges
    .sort((left, right) => (priority[left.label] ?? 99) - (priority[right.label] ?? 99))
    .slice(0, 12);
}

async function getAvatarDataUri(url) {
  if (!url) return null;
  const cached = imageDataUriCache.get(url);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    const contentType = response.headers.get("content-type") || "image/png";
    const value = `data:${contentType};base64,${buffer.toString("base64")}`;
    imageDataUriCache.set(url, {
      value,
      expiresAt: Date.now() + 10 * 60 * 1000
    });
    return value;
  } finally {
    clearTimeout(timeout);
  }
}

function renderProfileSvg(data) {
  const {
    user,
    guild,
    displayName,
    accent,
    avatarDataUri,
    guildIconDataUri,
    chatEnabled,
    callEnabled,
    chatMessages,
    level,
    callSeconds,
    joinDate,
    bio,
    badges
  } = data;

  const bioLines = wrapText(bio, 34, 3);
  const joinedAt = joinDate ? formatDatePtBr(joinDate) : "Desconhecido";
  const formattedMessages = formatNumberPtBr(chatMessages);
  const formattedCall = formatDurationCompact(callSeconds);
  const shortTag = getShortTag(user);
  const leftAvatar = avatarDataUri
    ? `<image href="${avatarDataUri}" x="76" y="76" width="112" height="112" clip-path="url(#leftAvatarClip)" preserveAspectRatio="xMidYMid slice" />`
    : renderAvatarFallbackLeft(user);
  const rightAvatar = avatarDataUri
    ? `<image href="${avatarDataUri}" x="744" y="130" width="222" height="222" clip-path="url(#rightAvatarClip)" preserveAspectRatio="xMidYMid slice" />`
    : renderAvatarFallbackRight(user);
  const serverIcon = guildIconDataUri
    ? `<image href="${guildIconDataUri}" x="188" y="506" width="36" height="36" clip-path="url(#serverIconClip)" preserveAspectRatio="xMidYMid slice" />`
    : renderServerIconFallback(guild);

  const statBox = (x, y, title, value, color, icon) => `
    <g transform="translate(${x} ${y})">
      <rect x="0" y="0" width="195" height="72" rx="10" fill="rgba(12, 18, 38, 0.78)" stroke="${color}" stroke-opacity="0.65"/>
      <text x="14" y="23" fill="${color}" font-size="13" font-family="Arial, sans-serif">${escapeXml(icon)} ${escapeXml(title)}</text>
      <text x="14" y="49" fill="#ffffff" font-size="18" font-weight="700" font-family="Arial, sans-serif">${escapeXml(String(value))}</text>
    </g>
  `;

  const badgesLine = badges.slice(0, 4).map((badge, index) => {
    const badgeColors = ["#9f7bff", "#ff7ddb", "#7be7d3", "#ffd86a"];
    const color = badgeColors[index] || "#7aa5ff";
    return `
      <g transform="translate(${34 + index * 118} 34)">
        <rect x="0" y="0" width="108" height="26" rx="10" fill="rgba(255,255,255,0.03)" stroke="${color}" stroke-opacity="0.85"/>
        <text x="10" y="17" fill="${color}" font-size="12" font-weight="700" font-family="Arial, sans-serif">${escapeXml(`${badge.icon} ${badge.label}`)}</text>
      </g>`;
  }).join("");

  const titleName = String(displayName || user.username || "Usuário").toUpperCase().slice(0, 16);
  const handle = String(user.username || "user").toLowerCase().slice(0, 16);
  const tagText = shortTag ? `#${shortTag}` : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1180" height="680" viewBox="0 0 1180 680">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#050714"/>
      <stop offset="55%" stop-color="#071120"/>
      <stop offset="100%" stop-color="#02040b"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.35" r="0.75">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.22"/>
      <stop offset="50%" stop-color="${accent}" stop-opacity="0.07"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="panel" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="rgba(11,16,31,0.96)"/>
      <stop offset="100%" stop-color="rgba(4,8,16,0.92)"/>
    </linearGradient>
    <linearGradient id="cardBorder" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f4f8ff"/>
      <stop offset="18%" stop-color="${accent}"/>
      <stop offset="54%" stop-color="#2f75ff"/>
      <stop offset="100%" stop-color="#edf3ff"/>
    </linearGradient>
    <clipPath id="leftAvatarClip">
      <circle cx="132" cy="132" r="56" />
    </clipPath>
    <clipPath id="rightAvatarClip">
      <rect x="744" y="130" width="222" height="222" rx="16" ry="16" />
    </clipPath>
    <clipPath id="serverIconClip">
      <circle cx="206" cy="524" r="18" />
    </clipPath>
    <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="0" dy="12" stdDeviation="18" flood-color="#000000" flood-opacity="0.55"/>
    </filter>
    <filter id="glowBorder" x="-40%" y="-40%" width="180%" height="180%">
      <feDropShadow dx="0" dy="0" stdDeviation="8" flood-color="${accent}" flood-opacity="0.95"/>
    </filter>
    <pattern id="grid" width="66" height="66" patternUnits="userSpaceOnUse">
      <path d="M 66 0 L 0 0 0 66" fill="none" stroke="rgba(255,255,255,0.028)" stroke-width="1"/>
    </pattern>
  </defs>

  <rect width="1180" height="680" fill="url(#bg)"/>
  <rect width="1180" height="680" fill="url(#glow)"/>
  <rect width="1180" height="680" fill="url(#grid)" opacity="0.65"/>

  <circle cx="165" cy="165" r="220" fill="${accent}" opacity="0.09"/>
  <circle cx="940" cy="460" r="280" fill="${accent}" opacity="0.08"/>
  <circle cx="790" cy="180" r="120" fill="#2b6cff" opacity="0.05"/>

  <rect x="24" y="24" width="1132" height="632" rx="28" fill="url(#panel)" stroke="rgba(97,136,255,0.18)" stroke-width="1.5" filter="url(#shadow)"/>

  ${badgesLine}
  ${badges.length ? "" : `<text x="34" y="51" fill="rgba(255,255,255,0.45)" font-size="14" font-family="Arial, sans-serif">Nenhuma insigna encontrada</text>`}

  <circle cx="132" cy="132" r="64" fill="rgba(8,13,24,0.96)" stroke="rgba(80,140,255,0.9)" stroke-width="3" filter="url(#glowBorder)"/>
  <circle cx="132" cy="132" r="55" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.04)" stroke-width="1"/>
  ${leftAvatar}
  <circle cx="180" cy="174" r="12" fill="#2fe66f" stroke="#05070f" stroke-width="4"/>

  <text x="232" y="150" fill="#ffffff" font-size="44" font-weight="800" font-family="Arial, sans-serif" letter-spacing="1">${escapeXml(titleName)}</text>
  <text x="232" y="180" fill="rgba(214,226,255,0.8)" font-size="18" font-family="Arial, sans-serif">${escapeXml(handle)} <tspan fill="rgba(214,226,255,0.5)">${escapeXml(tagText)}</tspan></text>

  ${statBox(34, 202, "Msg do rank chat", chatEnabled ? formattedMessages : "Desativado", "#5d7bff", "💬")}
  ${statBox(248, 202, "Level do rank chat", chatEnabled ? level : "Desativado", "#2ea8ff", "📈")}
  ${statBox(34, 288, "Tempo call total", callEnabled ? formattedCall : "Desativado", "#28e1d6", "🎧")}
  ${statBox(248, 288, "Entrou no servidor", joinedAt, "#9b8cff", "📅")}

  <rect x="34" y="372" width="426" height="114" rx="12" fill="rgba(11,17,34,0.82)" stroke="rgba(118,132,255,0.38)"/>
  <text x="48" y="400" fill="#b27cff" font-size="20" font-weight="700" font-family="Arial, sans-serif">Bio</text>
  ${bioLines.map((line, index) => `<text x="48" y="${426 + index * 22}" fill="#eef4ff" font-size="17" font-family="Arial, sans-serif">${escapeXml(line)}</text>`).join("")}
  <text x="432" y="462" fill="#b27cff" font-size="28" font-family="Arial, sans-serif">❝</text>

  <text x="34" y="612" fill="rgba(180,196,255,0.78)" font-size="14" font-family="Arial, sans-serif">ID: ${escapeXml(user.id)}</text>

  <g transform="translate(650 52) rotate(8 210 270)">
    <rect x="0" y="0" width="420" height="560" rx="26" fill="rgba(8,13,25,0.98)" stroke="url(#cardBorder)" stroke-width="3" filter="url(#shadow)"/>
    <rect x="18" y="18" width="384" height="524" rx="22" fill="rgba(255,255,255,0.02)" stroke="rgba(255,255,255,0.10)" stroke-width="1"/>
    <circle cx="44" cy="42" r="16" fill="rgba(65,126,255,0.9)"/>
    <path d="M34 42 L 44 32 L 54 42 L 44 52 Z" fill="#fff"/>
    <circle cx="352" cy="42" r="4" fill="#fff" opacity="0.8"/>
    <circle cx="370" cy="38" r="3" fill="#fff" opacity="0.7"/>
    <circle cx="386" cy="44" r="2.5" fill="#fff" opacity="0.75"/>
    <rect x="52" y="74" width="316" height="332" rx="18" fill="rgba(0,0,0,0.32)" stroke="rgba(255,255,255,0.14)" stroke-width="2"/>
    <rect x="62" y="84" width="296" height="312" rx="14" fill="rgba(255,255,255,0.03)" stroke="rgba(97,158,255,0.8)" stroke-width="4"/>
    ${rightAvatar}
    <rect x="36" y="420" width="348" height="74" rx="12" fill="rgba(9,14,28,0.96)" stroke="rgba(255,255,255,0.12)"/>
    <text x="210" y="454" text-anchor="middle" fill="#8fb4ff" font-size="34" font-weight="800" font-family="Arial, sans-serif">${escapeXml(titleName)}</text>
    <text x="210" y="482" text-anchor="middle" fill="rgba(234,240,255,0.92)" font-size="22" font-family="Arial, sans-serif">${escapeXml(handle)}</text>
    <circle cx="208" cy="526" r="20" fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.12)"/>
    ${guildIconDataUri ? `<image href="${guildIconDataUri}" x="192" y="510" width="32" height="32" clip-path="url(#serverIconClip)" preserveAspectRatio="xMidYMid slice" />` : renderServerIconFallback(guild)}
    <text x="210" y="558" text-anchor="middle" fill="rgba(255,255,255,0.96)" font-size="18" font-weight="700" font-family="Arial, sans-serif">NOX</text>
    <path d="M18 284 C 90 264, 124 312, 180 286 S 300 242, 402 280" fill="none" stroke="rgba(81,132,255,0.14)" stroke-width="2"/>
  </g>
</svg>`;
}

function renderAvatarFallbackLeft(user) {
  const initials = getInitials(user.username);
  return `
    <circle cx="132" cy="132" r="56" fill="rgba(255,255,255,0.08)" />
    <text x="132" y="150" text-anchor="middle" fill="#ffffff" font-size="48" font-weight="700" font-family="Arial, sans-serif">${escapeXml(initials)}</text>
  `;
}

function renderAvatarFallbackRight(user) {
  const initials = getInitials(user.username);
  return `
    <rect x="744" y="130" width="222" height="222" rx="16" fill="rgba(255,255,255,0.03)" />
    <circle cx="855" cy="241" r="74" fill="rgba(255,255,255,0.08)" />
    <text x="855" y="259" text-anchor="middle" fill="#ffffff" font-size="56" font-weight="700" font-family="Arial, sans-serif">${escapeXml(initials)}</text>
  `;
}

function renderServerIconFallback(guild) {
  const initials = getInitials(guild?.name || "Server");
  return `
    <circle cx="206" cy="524" r="18" fill="rgba(255,255,255,0.08)" />
    <text x="206" y="530" text-anchor="middle" fill="#ffffff" font-size="18" font-weight="700" font-family="Arial, sans-serif">${escapeXml(initials.slice(0, 2))}</text>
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

function formatDurationCompact(totalSeconds) {
  const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;
  return `${hours}h ${minutes}m ${remaining}s`;
}

function formatNumberPtBr(value) {
  return new Intl.NumberFormat("pt-BR").format(Math.max(0, Math.floor(Number(value) || 0)));
}

function getShortTag(user) {
  const discriminator = String(user?.discriminator || "").trim();
  if (discriminator && discriminator !== "0") return discriminator;
  const fallback = String(user?.id || "").slice(-4);
  return fallback || "";
}

module.exports = {
  buildProfileCard,
  buildProfileImageEditor,
  getProfileImagePresetByValue,
  getStoredProfileEntry,
  resetProfileImages,
  saveProfileBio,
  saveProfileBadges,
  setProfileImageSlot
};
