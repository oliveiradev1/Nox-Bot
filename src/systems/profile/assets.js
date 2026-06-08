const fs = require("fs");
const path = require("path");

const assetsDir = path.join(__dirname, "assets");

const svgToDataUri = svg => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

function fileToDataUri(fileName, mimeType) {
  const filePath = path.join(assetsDir, fileName);
  const buffer = fs.readFileSync(filePath);
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

function listProfileImagePresets(slot = null) {
  return PROFILE_IMAGE_PRESETS.filter(preset => !slot || preset.slot === slot);
}

function getProfileImagePreset(presetId) {
  return PROFILE_IMAGE_PRESETS.find(preset => preset.id === presetId) || null;
}

const PROFILE_IMAGE_PRESETS = [
  {
    id: "bg_car",
    slot: "background",
    label: "Fundo: Car",
    description: "Fundo personalizado car.",
    url: fileToDataUri("car.png", "image/png")
  },
  {
    id: "bg_fire",
    slot: "background",
    label: "Fundo: Fire",
    description: "Fundo personalizado fire.",
    url: fileToDataUri("fire.jpeg", "image/jpeg")
  },
  {
    id: "bg_raio",
    slot: "background",
    label: "Fundo: Raio",
    description: "Fundo personalizado raio.",
    url: fileToDataUri("raio.png", "image/png")
  },
  {
    id: "bg_money",
    slot: "background",
    label: "Fundo: Money",
    description: "Fundo personalizado money.",
    url: fileToDataUri("money.png", "image/png")
  },
  {
    id: "panel_money",
    slot: "rightPanel",
    label: "Card: Money",
    description: "Card direito personalizado money.",
    url: fileToDataUri("money.png", "image/png")
  }
];

module.exports = {
  PROFILE_IMAGE_PRESETS,
  getProfileImagePreset,
  listProfileImagePresets
};
