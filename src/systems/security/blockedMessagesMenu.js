const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder } = require("discord.js");
const { normalizeColor } = require("../../utils/discord");

function securityBlockedMessagesMenu(config, botUser = null) {
  const block = config.security?.blockMessages || {};
  const wordsCount = Array.isArray(block.words) ? block.words.length : 0;
  const channelsCount = Array.isArray(block.allowedChannelIds) ? block.allowedChannelIds.length : 0;
  const rolesCount = Array.isArray(block.allowedRoleIds) ? block.allowedRoleIds.length : 0;
  const action = block.action || "delete";
  const actionLabel = action === "delete" ? "apagar" : action === "kick" ? "kikar" : "banir";

  const embed = new EmbedBuilder()
    .setTitle("\u{1F6AB} Painel - Bloquear Mensagens")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Informações**",
      `Status Sistema: ${block.enabled ? "\u{1F7E2} `(Ativado)`" : "\u{1F534} `(Desativado)`"}`,
      `Canal de Logs: ${block.logChannelId ? `<#${block.logChannelId}>` : "`Não definido`"}`,
      `Palavras: \`${wordsCount} configurações\``,
      `Canais de exceção: ${channelsCount ? `\`${channelsCount} configurações\`` : "`Nenhum`"}`,
      `Cargos de exceção: ${rolesCount ? `\`${rolesCount} configurações\`` : "`Nenhum`"}`,
      `Ação atual: \`${actionLabel}\``,
      "",
      "**Observações**",
      "Bloqueia mensagens com palavras proibidas em qualquer canal, exceto nos canais e cargos de exceção.",
      "O bot salva as palavras no banco de dados para evitar perda de configuração.",
      "Membros com cargo permitido podem falar mesmo em canais bloqueados."
    ].join("\n"))
    .setThumbnail(botUser?.displayAvatarURL?.({ size: 256 }) || null);

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("security:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("security:blockedMessages:toggle").setLabel(block.enabled ? "Desativar" : "Ativar").setStyle(block.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("security:blockedMessages:addWords").setLabel(`+ Palavra (${wordsCount})`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("security:blockedMessages:removeWords").setLabel(`- Palavra (${wordsCount})`).setStyle(ButtonStyle.Secondary)
  );

  const actionSelect = new StringSelectMenuBuilder()
    .setCustomId("security:blockedMessages:actionSelect")
    .setPlaceholder("Selecione a ação")
    .addOptions(
      {
        label: "Apagar",
        value: "delete",
        default: action === "delete"
      },
      {
        label: "Kikar",
        value: "kick",
        default: action === "kick"
      },
      {
        label: "Banir",
        value: "ban",
        default: action === "ban"
      }
    );

  const row2 = new ActionRowBuilder().addComponents(actionSelect);
  const row3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("security:blockedMessages:addChannels").setLabel(`+ Canal (${channelsCount})`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("security:blockedMessages:removeChannels").setLabel(`- Canal (${channelsCount})`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("security:blockedMessages:addRoles").setLabel(`+ Cargo (${rolesCount})`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("security:blockedMessages:removeRoles").setLabel(`- Cargo (${rolesCount})`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("security:blockedMessages:list").setLabel("Listar").setStyle(ButtonStyle.Primary)
  );
  const row4 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("security:blockedMessages:logs").setLabel("Canal de Logs").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("security:blockedMessages:reset").setLabel("Resetar Tudo").setStyle(ButtonStyle.Danger)
  );

  return { embeds: [embed], components: [row1, row2, row3, row4] };
}

module.exports = { securityBlockedMessagesMenu };
