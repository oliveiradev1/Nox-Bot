const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require("discord.js");
const { normalizeColor } = require("../../utils/discord");

function communitySoonMenu(config, section) {
  const labels = {
    verification: "Verificação",
    staffScore: "Pontuação Staff",
    rpp: "Sistema de RPP",
    migrationRecruitment: "Migração e Recrutamento"
  };
  return {
    embeds: [new EmbedBuilder().setTitle(`Comunidade • ${labels[section] || section}`).setColor(normalizeColor(config.menuColor)).setDescription("Este painel será disponibilizado em breve.")],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("community:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`community:soon:${section}`).setLabel("Em Breve").setStyle(ButtonStyle.Secondary)
    )]
  };
}

module.exports = { communitySoonMenu };
