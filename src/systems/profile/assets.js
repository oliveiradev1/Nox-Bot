const svgToDataUri = svg => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

function gradientBackground(name, stops, accents = []) {
  const accentCircles = accents.map(accent => `
    <circle cx="${accent.cx}" cy="${accent.cy}" r="${accent.r}" fill="${accent.fill}" opacity="${accent.opacity}" />
  `).join("");

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="700" viewBox="0 0 1200 700">
      <defs>
        <linearGradient id="${name}-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${stops[0]}" />
          <stop offset="55%" stop-color="${stops[1]}" />
          <stop offset="100%" stop-color="${stops[2]}" />
        </linearGradient>
        <radialGradient id="${name}-r1" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="rgba(255,255,255,.14)" />
          <stop offset="100%" stop-color="rgba(255,255,255,0)" />
        </radialGradient>
      </defs>
      <rect width="1200" height="700" fill="url(#${name}-g)" />
      <circle cx="220" cy="150" r="200" fill="rgba(255,255,255,.05)" />
      <circle cx="970" cy="520" r="250" fill="rgba(255,255,255,.04)" />
      <circle cx="1040" cy="120" r="120" fill="url(#${name}-r1)" />
      ${accentCircles}
      <rect x="0" y="0" width="1200" height="700" fill="url(#${name}-r1)" opacity=".22" />
    </svg>
  `;
  return svgToDataUri(svg);
}

function panelBackground(name, stops) {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="540" height="560" viewBox="0 0 540 560">
      <defs>
        <linearGradient id="${name}-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${stops[0]}" />
          <stop offset="50%" stop-color="${stops[1]}" />
          <stop offset="100%" stop-color="${stops[2]}" />
        </linearGradient>
      </defs>
      <rect width="540" height="560" rx="34" fill="url(#${name}-g)" />
      <rect x="24" y="24" width="492" height="512" rx="28" fill="rgba(255,255,255,.03)" stroke="rgba(255,255,255,.10)" />
      <circle cx="418" cy="124" r="88" fill="rgba(255,255,255,.08)" />
      <circle cx="112" cy="430" r="92" fill="rgba(255,255,255,.05)" />
    </svg>
  `;
  return svgToDataUri(svg);
}

const PROFILE_IMAGE_PRESETS = [
  {
    id: "bg_ember",
    slot: "background",
    label: "Fundo: Ember",
    description: "Vermelho escuro com brilho suave.",
    url: gradientBackground("ember", ["#120405", "#3b0c0f", "#8a1f1f"], [
      { cx: 220, cy: 180, r: 160, fill: "rgba(255,120,120,.18)", opacity: 1 },
      { cx: 980, cy: 520, r: 220, fill: "rgba(255,255,255,.05)", opacity: 1 }
    ])
  },
  {
    id: "bg_midnight",
    slot: "background",
    label: "Fundo: Midnight",
    description: "Azul profundo com clima elegante.",
    url: gradientBackground("midnight", ["#050711", "#101b39", "#23396f"], [
      { cx: 240, cy: 150, r: 140, fill: "rgba(125,175,255,.20)", opacity: 1 },
      { cx: 960, cy: 470, r: 220, fill: "rgba(255,255,255,.04)", opacity: 1 }
    ])
  },
  {
    id: "bg_aurora",
    slot: "background",
    label: "Fundo: Aurora",
    description: "Mix de verde, roxo e azul.",
    url: gradientBackground("aurora", ["#081018", "#0f2a2d", "#1d5a56"], [
      { cx: 180, cy: 150, r: 160, fill: "rgba(100,255,205,.20)", opacity: 1 },
      { cx: 980, cy: 520, r: 250, fill: "rgba(120,120,255,.10)", opacity: 1 }
    ])
  },
  {
    id: "bg_slate",
    slot: "background",
    label: "Fundo: Slate",
    description: "Neutro escuro com textura limpa.",
    url: gradientBackground("slate", ["#08090b", "#15171b", "#2a2f36"], [
      { cx: 240, cy: 150, r: 160, fill: "rgba(255,255,255,.08)", opacity: 1 },
      { cx: 960, cy: 480, r: 230, fill: "rgba(255,255,255,.03)", opacity: 1 }
    ])
  },
  {
    id: "panel_frame",
    slot: "rightPanel",
    label: "Card: Frame",
    description: "Moldura suave para a área da direita.",
    url: panelBackground("frame", ["#140708", "#2a0b0d", "#59151a"])
  },
  {
    id: "panel_glass",
    slot: "rightPanel",
    label: "Card: Glass",
    description: "Brilho com sensação de vidro.",
    url: panelBackground("glass", ["#08101a", "#10243e", "#20335d"])
  },
  {
    id: "panel_ink",
    slot: "rightPanel",
    label: "Card: Ink",
    description: "Visual escuro e minimalista.",
    url: panelBackground("ink", ["#060606", "#151515", "#202020"])
  }
];

function listProfileImagePresets(slot = null) {
  return PROFILE_IMAGE_PRESETS.filter(preset => !slot || preset.slot === slot);
}

function getProfileImagePreset(presetId) {
  return PROFILE_IMAGE_PRESETS.find(preset => preset.id === presetId) || null;
}

module.exports = {
  PROFILE_IMAGE_PRESETS,
  getProfileImagePreset,
  listProfileImagePresets
};
