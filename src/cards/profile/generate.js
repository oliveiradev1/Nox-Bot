const fs = require("fs/promises");
const path = require("path");
const { chromium } = require("playwright");

const templatePath = path.join(__dirname, "profile.html");
const cssPath = path.join(__dirname, "profile.css");
let templatePromise = null;
let browserPromise = null;

async function getBrowser() {
  if (!browserPromise) {
    browserPromise = chromium.launch({
      headless: true,
      args: ["--disable-dev-shm-usage", "--no-sandbox"]
    }).catch(error => {
      browserPromise = null;
      throw error;
    });
  }
  return browserPromise;
}

async function readTemplate() {
  if (!templatePromise) {
    templatePromise = Promise.all([
      fs.readFile(templatePath, "utf8"),
      fs.readFile(cssPath, "utf8")
    ]).then(([html, css]) => ({ html, css }));
  }
  return templatePromise;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const BADGE_ASSET_URLS = {
  nitro: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/nitro.png",
  boosting_1: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/boosting_1.png",
  boosting_2: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/boosting_2.png",
  boosting_3: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/boosting_3.png",
  boosting_4: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/boosting_4.png",
  boosting_5: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/boosting_5.png",
  boosting_6: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/boosting_6.png",
  boosting_7: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/boosting_7.png",
  boosting_8: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/boosting_8.png",
  boosting_9: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/boosting_9.png",
  bravery: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/bravery.png",
  brilliance: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/brilliance.png",
  balance: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/balance.png",
  bughunter_1: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/bughunter_1.png",
  bughunter_2: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/bughunter_2.png",
  developer: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/developer.png",
  early_supporter: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/early_supporter.png",
  hypesquad_events: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/hypesquad_events.png",
  partner: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/partner.png",
  staff: "https://raw.githubusercontent.com/Debuggingss/discord-badges/master/pngs_named/staff.png"
};

function badgeMarkup(badges = [], boostedSince = null) {
  return badges.map(badge => {
    if (badge?.kind === "image" && badge.src) {
      return `<div class="badge"><img class="badge-icon" src="${escapeHtml(badge.src)}" alt="" /></div>`;
    }
    if (badge?.kind === "emoji" && badge.emoji) {
      return `<div class="badge"><span class="badge-emoji">${escapeHtml(badge.emoji)}</span></div>`;
    }

    const assetKey = getBadgeAssetKey(badge, boostedSince);
    const src = BADGE_ASSET_URLS[assetKey];
    if (!src) return "";
    return `<div class="badge"><img class="badge-icon" src="${src}" alt="" /></div>`;
  }).join("");
}

function splitBadges(badges = []) {
  return {
    discordBadges: badges.filter(badge => !badge?.custom),
    customBadges: badges.filter(badge => badge?.custom)
  };
}

function statMarkup(stats = []) {
  return stats.map(stat => `
    <div class="stat" style="--stat-color:${escapeHtml(stat.color)}">
      <div class="title">${escapeHtml(stat.title)}</div>
      <div class="value">${escapeHtml(stat.value)}</div>
    </div>
  `).join("");
}

function imageMarkup(source, fallbackText, fallbackClass) {
  if (source) {
    return `<img class="${fallbackClass}" src="${source}" alt="" />`;
  }
  const initials = String(fallbackText || "U").split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase() || "").join("") || "U";
  return `<div class="${fallbackClass}">${escapeHtml(initials)}</div>`;
}

function getBadgeAssetKey(badge, boostedSince) {
  const label = String(badge?.label || "").toLowerCase();
  const assetKey = String(badge?.assetKey || "").trim();
  if (assetKey) return assetKey;
  if (label.includes("nitro")) return "nitro";
  if (label.includes("impulsion")) return getBoostBadgeAssetKey(boostedSince);
  if (label.includes("dev") && label.includes("ativo")) return "developer";
  if (label.includes("bug") && label.includes("ii")) return "bughunter_2";
  if (label.includes("bug")) return "bughunter_1";
  if (label.includes("bravery")) return "bravery";
  if (label.includes("brilliance")) return "brilliance";
  if (label.includes("balance")) return "balance";
  if (label.includes("early")) return "early_supporter";
  if (label.includes("parceir")) return "partner";
  if (label.includes("staff")) return "staff";
  if (label.includes("hypesquad") && label.includes("events")) return "hypesquad_events";
  if (label.includes("hypesquad")) return "hypesquad_events";
  if (label === "bot verificado") return null;
  if (label === "bot dev") return null;
  if (label === "mod certificado") return null;
  return null;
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

function badgeIconDataUri(badge) {
  const title = String(badge?.label || "").toLowerCase();
  const color = badgeColors.find(Boolean) || "#7aa5ff";
  const iconSvg = title.includes("nitro")
    ? `
      <path d="M14 4 L22 12 L14 24 L6 12 Z" fill="url(#g)" stroke="rgba(255,255,255,.72)" stroke-width="1"/>
      <path d="M14 8 L18 12 L14 20 L10 12 Z" fill="rgba(255,255,255,.16)"/>
    `
    : title.includes("impulsion") || title.includes("booster")
      ? `
      <path d="M14 4 L20 10 L17 10 L20 14 L14 24 L8 14 L11 10 L8 10 Z" fill="url(#g)" stroke="rgba(255,255,255,.72)" stroke-width="1"/>
      <circle cx="14" cy="14" r="4" fill="rgba(255,255,255,.18)"/>
    `
    : title.includes("hype")
      ? `
      <path d="M14 5 L22 10 L18.5 22 L9.5 22 L6 10 Z" fill="url(#g)" stroke="rgba(255,255,255,.72)" stroke-width="1"/>
      <path d="M14 9.5 L17.5 12 L16 17 L12 17 L10.5 12 Z" fill="rgba(255,255,255,.16)"/>
    `
    : title.includes("early")
      ? `
      <path d="M14 4 L16.9 10.6 L24 11.1 L18.6 15.6 L20.4 22.8 L14 18.9 L7.6 22.8 L9.4 15.6 L4 11.1 L11.1 10.6 Z" fill="url(#g)" stroke="rgba(255,255,255,.72)" stroke-width="1"/>
    `
    : `<circle cx="14" cy="14" r="7" fill="url(#g)" stroke="rgba(255,255,255,.72)" stroke-width="1"/>`;
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${color}" stop-opacity=".95"/>
          <stop offset="100%" stop-color="#ffffff" stop-opacity=".9"/>
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="26" height="26" rx="8" fill="rgba(255,255,255,0.02)" stroke="url(#g)" stroke-width="1.5"/>
      ${iconSvg}
    </svg>
  `;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

async function renderProfileCard(data) {
  const { html, css } = await readTemplate();
  const { discordBadges, customBadges } = splitBadges(data.badges);
  const replacements = {
    CSS: css,
    DISCORD_BADGES: badgeMarkup(discordBadges, data.boostedSince),
    CUSTOM_BADGES: badgeMarkup(customBadges, data.boostedSince),
    LEFT_AVATAR: imageMarkup(data.avatarDataUri, data.displayName || data.user.username, "avatar"),
    RIGHT_AVATAR: imageMarkup(data.avatarDataUri, data.displayName || data.user.username, "avatar"),
    SERVER_ICON: imageMarkup(data.guildIconDataUri, data.guild?.name || "S", "server-avatar"),
    DISPLAY_NAME: escapeHtml(String(data.displayName || data.user.username || "Usuário").toUpperCase().slice(0, 16)),
    HANDLE: escapeHtml(`@${String(data.user.username || "user").toLowerCase().slice(0, 16)}`),
    STATS: statMarkup([
      { title: "Msg do rank chat", value: data.chatEnabled ? data.formattedMessages : "Desativado", color: "#b33a3a" },
      { title: "Level do rank chat", value: data.chatEnabled ? data.level : "Desativado", color: "#a9a9a9" },
      { title: "Tempo call total", value: data.callEnabled ? data.formattedCall : "Desativado", color: "#7f7f7f" },
      { title: "Entrou no servidor", value: data.joinedAt, color: "#8f1f1f" }
    ]),
    BIO: escapeHtml(data.bio || "Sem bio cadastrada."),
    USER_ID: escapeHtml(data.user.id || ""),
    PROFILE_BG_STYLE: data.backgroundImage ? ` style="background-image: url('${escapeHtml(data.backgroundImage)}');"` : "",
    RIGHT_PANEL_BG_STYLE: data.rightPanelImage ? ` style="background-image: url('${escapeHtml(data.rightPanelImage)}');"` : "",
    PROFILE_OVERLAY_STYLE: data.overlayImage ? ` style="background-image: url('${escapeHtml(data.overlayImage)}');"` : ""
  };

  let output = html;
  for (const [key, value] of Object.entries(replacements)) {
    output = output.replaceAll(`{{${key}}}`, value);
  }

  const browser = await getBrowser();
  let page = null;
  try {
    page = await browser.newPage({
      viewport: { width: 1180, height: 680 },
      deviceScaleFactor: 2,
      colorScheme: "dark"
    });
    await page.setContent(output, { waitUntil: "domcontentloaded" });
    const card = page.locator(".card");
    await card.waitFor({ state: "visible" });
    const buffer = await card.screenshot({ type: "png" });
    return buffer;
  } finally {
    if (page) await page.close().catch(() => null);
  }
}

module.exports = {
  renderProfileCard
};
