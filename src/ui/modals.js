const {
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle
} = require("discord.js");

function modal(customId, title, inputs) {
  const safeCustomId = String(customId || "").slice(0, 100);
  const safeTitle = String(title || "Formulário").slice(0, 45);
  const form = new ModalBuilder().setCustomId(safeCustomId).setTitle(safeTitle);
  for (const input of inputs) {
    const maxLength = input.maxLength || 4000;
    const safeValue = String(input.value || "").slice(0, maxLength);
    const safePlaceholder = String(input.placeholder || "").slice(0, 100);
    const safeLabel = String(input.label || "Campo").slice(0, 45);
    const safeInputId = String(input.id || "field").slice(0, 100);
    form.addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId(safeInputId)
        .setLabel(safeLabel)
        .setStyle(input.style || TextInputStyle.Short)
        .setRequired(input.required ?? false)
        .setPlaceholder(safePlaceholder)
        .setValue(safeValue)
        .setMaxLength(maxLength)
    ));
  }
  return form;
}

module.exports = {
  modal
};

