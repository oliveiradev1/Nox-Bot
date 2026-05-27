const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder } = require("discord.js");
const { normalizeColor } = require("../../utils/discord");

function communityRanksMenu(config) {
  const select = new StringSelectMenuBuilder()
    .setCustomId("community:ranks:open")
    .setPlaceholder("Escolha uma opção de Rank's")
    .addOptions(
      { label: "Rank Chat", value: "ranks_chat" },
      { label: "Rank Call", value: "ranks_call" },
      { label: "Configurações", value: "ranks_settings" },
      { label: "Painel Usuário", value: "ranks_userpanel" },
      { label: "Mensagem de Level Up", value: "ranks_levelup" }
    );
  return {
    embeds: [new EmbedBuilder().setTitle("Central de Ranking").setColor(normalizeColor(config.menuColor)).setDescription("Selecione abaixo a area que deseja configurar.")],
    components: [new ActionRowBuilder().addComponents(select), new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("community:back").setLabel("Voltar").setStyle(ButtonStyle.Primary))]
  };
}

function communityRanksChatMenu(config, ranks) {
  const chat = ranks.chat || {};
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:ranks:chat:toggle").setLabel(chat.enabled ? "Desativar" : "Ativar").setStyle(chat.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:ranks:chat:channels").setLabel("Configurar Canais").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:chat:messages").setLabel("Configurar Mensagens").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:chat:levels").setLabel("Configurar Level").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:chat:log").setLabel("Canal de Logs").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:chat:list").setLabel("Listar Configurações").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:chat:send").setLabel("Enviar Rank").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:chat:reset").setLabel("Resetar Configs").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("community:ranks:chat:resetAll").setLabel("Resetar Ranking Geral").setStyle(ButtonStyle.Danger)
  );
  return { embeds: [new EmbedBuilder().setTitle("Central de Ranking - Chat").setColor(normalizeColor(config.menuColor)).setDescription(`Rank Status: ${chat.enabled ? "Ativado" : "Desativado"}`)], components: [row1, row2] };
}

function communityRanksCallMenu(config, ranks) {
  const call = ranks.call || {};
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:ranks:call:toggle").setLabel(call.enabled ? "Desativar" : "Ativar").setStyle(call.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:ranks:call:channels").setLabel("Configurar Canais").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:call:resetTime").setLabel("Tempo Reset").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:call:roles").setLabel("Configurar Cargos").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:call:top1").setLabel("Cargo Top1").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:call:list").setLabel("Listar Configs").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:call:reset").setLabel("Resetar Tudo").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("community:ranks:call:send").setLabel("Enviar Rank").setStyle(ButtonStyle.Secondary)
  );
  return { embeds: [new EmbedBuilder().setTitle("Rank Call").setColor(normalizeColor(config.menuColor)).setDescription(`Status: ${call.enabled ? "Ativado" : "Desativado"}`)], components: [row1, row2] };
}

function communityRanksSettingsMenu(config, ranks) {
  const s = ranks.settings || {};
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:ranks:settings:toggle").setLabel(s.enabled ? "Desativar" : "Ativar").setStyle(s.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:ranks:settings:roles").setLabel("Gerenciar Cargos").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:settings:categories").setLabel("Gerenciar Categorias").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:settings:hours").setLabel("Horários").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:settings:muted").setLabel("Tempo Mutado").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:settings:list").setLabel("Listar Configs").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:ranks:settings:resetGlobal").setLabel("Resetar Tempo Global").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("community:ranks:settings:reset").setLabel("Resetar Configs").setStyle(ButtonStyle.Danger)
  );
  return { embeds: [new EmbedBuilder().setTitle("Central de Configurações - Rank").setColor(normalizeColor(config.menuColor)).setDescription(`Status: ${s.enabled ? "Ativado" : "Desativado"}`)], components: [row1, row2] };
}

function communityRanksUserPanelMenu(config, ranks) {
  const u = ranks.userPanel || {};
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:ranks:user:add").setLabel("Adicionar Level").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:user:remove").setLabel("Remover Level").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:user:set").setLabel("Setar Level").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:user:blacklist").setLabel("Blacklist").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("community:ranks:user:log").setLabel("Canal de Logs").setStyle(ButtonStyle.Secondary));
  return { embeds: [new EmbedBuilder().setTitle("Central de Ranking - Usuário").setColor(normalizeColor(config.menuColor)).setDescription(`Bloqueados: ${(u.blockedUserIds || []).length}`)], components: [row, row2] };
}

function communityRanksLevelUpMenu(config, ranks) {
  const l = ranks.levelUp || {};
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:ranks:levelup:toggle").setLabel(l.enabled ? "Desativar" : "Ativar").setStyle(l.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:ranks:levelup:channel").setLabel("Setar Canal").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:levelup:message").setLabel("Setar Mensagem").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:levelup:time").setLabel("Setar Tempo").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("community:ranks:levelup:reset").setLabel("Resetar Tudo").setStyle(ButtonStyle.Danger));
  return { embeds: [new EmbedBuilder().setTitle("Área de Ranking - Mensagem Level Up").setColor(normalizeColor(config.menuColor)).setDescription(`Status: ${l.enabled ? "Ativado" : "Desativado"}`)], components: [row, row2] };
}

module.exports = {
  communityRanksMenu,
  communityRanksChatMenu,
  communityRanksCallMenu,
  communityRanksSettingsMenu,
  communityRanksUserPanelMenu,
  communityRanksLevelUpMenu
};
