const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require("discord.js");
const { normalizeColor } = require("../../utils/discord");

function communitySuggestionMenu(config, s) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:suggestion:toggle").setLabel(s.enabled ? "Desativar" : "Ativar").setStyle(s.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:suggestion:channel").setLabel("Configurar Canal").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:suggestion:reset").setLabel("Resetar Configurações").setStyle(ButtonStyle.Danger)
  );
  return { embeds: [new EmbedBuilder().setTitle("Sistema de Sugestão").setColor(normalizeColor(config.menuColor)).setDescription(`Status: ${s.enabled ? "Ativado" : "Desativado"}`)], components: [row] };
}

module.exports = { communitySuggestionMenu };
