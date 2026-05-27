const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require("discord.js");
const { normalizeColor } = require("../../utils/discord");

function communityStaffScoreMenu(config, s) {
  const embed = new EmbedBuilder()
    .setTitle("Configurações - Sistema de Pontuação - Ancer")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Informações**",
      `Status: ${s.enabled ? "(Ativado)" : "(Desativado)"}`,
      `Cargos Permitidos: ${s.allowedRoleIds?.length ? s.allowedRoleIds.map(id => `<@&${id}>`).join(", ") : "`Não Definido`"}`,
      `Canal de Logs: ${s.logChannelId ? `<#${s.logChannelId}>` : "`Não foi definido.`"}`,
      "",
      "**Opções**",
      `Migração: \`${s.options?.migration ? "Ativado" : "Desativado"}\``,
      `Recrutamento: \`${s.options?.recruitment ? "Ativado" : "Desativado"}\``,
      `Registro: \`${s.options?.register ? "Ativado" : "Desativado"}\``,
      `Mov.Call: \`${s.options?.movCall ? "Ativado" : "Desativado"}\``,
      `Áreas Customizadas: \`${(s.customAreas || []).length}\``
    ].join("\n"));
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:staff:toggle").setLabel(s.enabled ? "Desativar" : "Ativar").setStyle(s.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:staff:createArea").setLabel("Criar Nova Área").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:staff:configArea").setLabel("Configurar Área").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:staff:allowedRoles").setLabel("Cargos Permitidos").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:staff:logChannel").setLabel("Canal de Logs").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:staff:listAreas").setLabel("Listar Áreas").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:staff:sendRank").setLabel("Enviar Rank").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:staff:reset").setLabel("Resetar Configurações").setStyle(ButtonStyle.Danger)
  );
  return { embeds: [embed], components: [row1, row2] };
}

function communityStaffScoreAreaTypeMenu(config) {
  const embed = new EmbedBuilder()
    .setTitle("Configurar Área - Sistema de Pontuação - Ancer")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "Escolha o tipo de Área que deseja configurar:",
      "",
      "Selecione entre Áreas padrão do sistema ou Áreas customizadas criadas por você.",
      "",
      "**Áreas Padrão**",
      "Migração, Recrutamento, Registro e Mov.Call",
      "*Áreas fixas do sistema*",
      "",
      "**Áreas Customizadas**",
      "Áreas criadas",
      "*Áreas personalizadas*"
    ].join("\n"));
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:staff:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:staff:areas:default").setLabel("Áreas Padrão").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:staff:areas:custom").setLabel("Áreas Customizadas").setStyle(ButtonStyle.Secondary)
  );
  return { embeds: [embed], components: [row] };
}

function communityStaffScoreEmbedMenu(config, s) {
  const rankEmbed = s.rankEmbed || {};
  const embed = new EmbedBuilder()
    .setTitle(rankEmbed.title || "Título")
    .setColor(normalizeColor(rankEmbed.color || config.menuColor))
    .setDescription(rankEmbed.description || "Todos os campos os quais estiverem vazios não iráo aparecer ao enviar a mensagem.");
  if (rankEmbed.image) embed.setImage(rankEmbed.image);
  if (rankEmbed.thumbnail) embed.setThumbnail(rankEmbed.thumbnail);
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:staff:embed:title").setLabel("Definir Título").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:staff:embed:description").setLabel("Definir Descrição").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:staff:embed:image").setLabel("Definir Imagem").setStyle(ButtonStyle.Primary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:staff:embed:thumbnail").setLabel("Definir Imagem de Canto").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:staff:embed:send").setLabel("Enviar Embed").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:staff:back").setLabel("Voltar").setStyle(ButtonStyle.Success)
  );
  return { embeds: [embed], components: [row1, row2] };
}

module.exports = {
  communityStaffScoreMenu,
  communityStaffScoreAreaTypeMenu,
  communityStaffScoreEmbedMenu
};

