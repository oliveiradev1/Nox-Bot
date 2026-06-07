const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require("discord.js");
const { normalizeColor } = require("../../utils/discord");
const {
  buildMemberCounterTopic,
  formatMemberCounterEmojiList
} = require("./memberCounter");

function communityMemberCounterMenu(config, counter = {}) {
  const embed = new EmbedBuilder()
    .setTitle("Painel - Contador de Membros")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Informações**",
      `Status: **${counter.enabled ? "Ativado" : "Desativado"}**`,
      `Canal do contador: ${counter.channelId ? `<#${counter.channelId}>` : "`Não configurado`"}`,
      `Mensagem: ${counter.message ? `\`${String(counter.message).slice(0, 120)}\`` : "`Não configurado`"}`,
      "",
      "**Prévia**",
      `Exemplo: \`${buildMemberCounterTopic({ community: { memberCounter: counter } }, 1234567890)}\``,
      "",
      "**Emojis configurados**",
      `\`\`\`\n${formatMemberCounterEmojiList(counter.emojis || {}).slice(0, 800)}\n\`\`\``,
      "",
      "**Observações**",
      "O bot atualiza o tópico do canal automaticamente a cada 5 minutos.",
      "Você pode trocar apenas um emoji por vez no chat, no formato `0 emoji`."
    ].join("\n"));

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:memberCounter:toggle").setLabel(counter.enabled ? "Desativar" : "Ativar").setStyle(counter.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:memberCounter:channel").setLabel("Definir Canal").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:memberCounter:message").setLabel("Configurar Mensagem").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:memberCounter:emojis").setLabel("Configurar Emojis").setStyle(ButtonStyle.Secondary)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:memberCounter:sync").setLabel("Atualizar Agora").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:memberCounter:reset").setLabel("Resetar Tudo").setStyle(ButtonStyle.Danger)
  );

  return { embeds: [embed], components: [row1, row2] };
}

module.exports = { communityMemberCounterMenu };
