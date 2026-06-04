const fs = require("fs/promises");
const path = require("path");
const { chromium } = require("playwright");

const templatePath = path.join(__dirname, "profile.html");
const cssPath = path.join(__dirname, "profile.css");
let templatePromise = null;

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

function badgeMarkup(badges = []) {
  return badges.slice(0, 4).map((badge, index) => {
    const iconColor = badgeColors[index] || badgeColors[badgeColors.length - 1];
    return `<div class="badge" style="color:${iconColor}"><img class="badge-icon" src="${badgeIconDataUri(badge)}" alt="" />${escapeHtml(badge.label)}</div>`;
  }).join("");
}

const badgeColors = ["#a12c2c", "#c06a6a", "#a9a9a9", "#7e7e7e", "#8f1f1f"];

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
  const replacements = {
    CSS: css,
    BADGES: badgeMarkup(data.badges),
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
    PROFILE_BG: escapeHtml(data.backgroundImage || "")
  };

  let output = html;
  for (const [key, value] of Object.entries(replacements)) {
    output = output.replaceAll(`{{${key}}}`, value);
  }

  const browser = await chromium.launch({
    headless: true,
    args: ["--disable-dev-shm-usage", "--no-sandbox"]
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1180, height: 680 },
      deviceScaleFactor: 2,
      colorScheme: "dark"
    });
    await page.setContent(output, { waitUntil: "load" });
    const card = page.locator(".card");
    await card.waitFor({ state: "visible" });
    const buffer = await card.screenshot({ type: "png" });
    await page.close();
    return buffer;
  } finally {
    await browser.close();
  }
}

module.exports = {
  renderProfileCard
};
