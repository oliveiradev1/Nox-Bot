const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require("discord.js");
const { normalizeColor } = require("../../utils/discord");

function communitySuggestionMenu(config, s) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:suggestion:toggle").setLabel(s.enabled ? "Desativar" : "Ativar").setStyle(s.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:suggestion:channel").setLabel("Configurar Canal").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:suggestion:reset").setLabel("Resetar Configurações").setStyle(ButtonStyle.Danger)
  );
  const embed = new EmbedBuilder()
    .setTitle("Sistema de Sugestão - Ancer")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Informações:**",
      `Status: ${s.enabled ? "(Ativado)" : "(Desativado)"}`,
      `Canal de Sugestão: ${s.channelId ? `<#${s.channelId}>` : "`Não foi definido.`"}`,
      "",
      "**Observações**",
      "**Canal de Sugestões:** O canal que você escolher será",
      "onde as mensagens dos usuários seráo convertidas em",
      "sugestões. Certifique-se de que os usuários saibam que",
      "suas mensagens seráo transformadas e enviadas como",
      "sugestões para o canal de sugestões apropriado."
    ].join("\n"));
  return { embeds: [embed], components: [row] };
}

module.exports = { communitySuggestionMenu };

