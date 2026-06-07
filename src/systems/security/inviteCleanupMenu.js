const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require("discord.js");
const { normalizeColor } = require("../../utils/discord");
const { formatInviteCleanupInterval } = require("./inviteCleanup");

function securityInviteCleanupMenu(config, botUser = null) {
  const cleanup = config.security?.inviteCleanup || {};
  const enabled = cleanup.enabled !== false;
  const intervalText = cleanup.intervalMinutes ? formatInviteCleanupInterval(cleanup.intervalMinutes) : "Não foi definido";
  const allowedRoleIds = cleanup.allowedRoleIds || [];

  const embed = new EmbedBuilder()
    .setTitle("⚠️ Painel - Limpeza de Convites")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Informações**",
      `Status: ${enabled ? "🟢 `(Ativado)`" : "🔴 `(Desativado)`"}`,
      `Canal de Logs: ${cleanup.logChannelId ? `<#${cleanup.logChannelId}>` : "`Nenhum canal`"}`,
      `Cargos Permitidos: ${allowedRoleIds.length ? `\`${allowedRoleIds.length} cargo(s)\`` : "`Sem cargos`"}`,
      `Deletar a cada: ${intervalText}`,
      "",
      "**Observações**",
      "O bot irá deletar os convites a cada tempo definido por você acima.",
      "Apenas os membros com os cargos armazenados poderão criar novos convites.",
      "Convites criados por membros sem esses cargos serão removidos na próxima execução."
    ].join("\n"))
    .setThumbnail(botUser?.displayAvatarURL?.({ size: 256 }) || null);

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("security:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("security:inviteCleanup:toggle").setLabel(enabled ? "Desativar" : "Ativar").setStyle(enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("security:inviteCleanup:logs").setLabel("Adicionar Canal").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("security:inviteCleanup:interval").setLabel("Adicionar Tempo").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("security:inviteCleanup:roles").setLabel("Configurar Cargos").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("security:inviteCleanup:reset").setLabel("Resetar Configurações").setStyle(ButtonStyle.Danger)
  );

  return { embeds: [embed], components: [row1, row2] };
}
module.exports = { securityInviteCleanupMenu };
