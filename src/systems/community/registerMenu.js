const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  StringSelectMenuBuilder
} = require("discord.js");
const { normalizeColor } = require("../../utils/discord");

function communityRegisterMenu(config, r, botUser = null) {
  const botName = botUser?.username || "Ancer";
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:register:toggle").setLabel(r.enabled ? "Desativar" : "Ativar").setStyle(r.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:register:manual").setLabel("Configurar Registro (Manual)").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:auto").setLabel("Configurar Registro (Automático)").setStyle(ButtonStyle.Secondary)
  );
  const embed = new EmbedBuilder()
    .setTitle(`Central de Configurações - ${botName}`)
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Status**",
      `${r.enabled ? "Ativado" : "Desativado"}`,
      "",
      "**Informações**",
      "Clique no botão conforme o modo de registro desejado"
    ].join("\n"));
  return { embeds: [embed], components: [row] };
}

function communityRegisterManualMenu(config, r, botUser = null) {
  const botName = botUser?.username || "Ancer";
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:register:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:register:logChannel").setLabel("Definir Canal de Logs").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:addRole").setLabel("Adicionar Cargo (Registrador)").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:removeRole").setLabel("Remover Cargo (Registrador)").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:register:leader").setLabel("Definir Cargo Líder").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:setup").setLabel("Configurar Registro").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:reset").setLabel("Resetar Configurações").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("community:register:resetRecords").setLabel("Resetar Registros").setStyle(ButtonStyle.Danger)
  );
  const embed = new EmbedBuilder()
    .setTitle(`Central de Configurações - ${botName}`)
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Informações**",
      `Status: ${r.enabled ? "(Ativado)" : "(Desativado)"}`,
      `Canal de Logs: ${channelText(r.logChannelId)}`,
      `Cargos de Registradores: ${rolesText(r.registrarRoleIds)}`,
      `Cargo Líder Registro: ${roleText(r.leaderRoleId)}`,
      `Registro: \`${r.manual?.pages ? "Configurado" : "Não configurado"}\``,
      "",
      "**Modo de Usar:**",
      `Comando do Registrador: \`${r.manual?.command || "xregistrar | xreg"}\``
    ].join("\n"));
  return { embeds: [embed], components: [row1, row2] };
}

function communityRegisterAutoMenu(config, r, botUser = null) {
  const botName = botUser?.username || "Ancer";
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:register:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:register:auto:channel").setLabel("Definir Canal Registro").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:logChannel").setLabel("Definir Canal de Logs").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:setup").setLabel("Configurar Registro").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:register:auto:embed").setLabel("Configurar Embed").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:register:auto:reset").setLabel("Resetar").setStyle(ButtonStyle.Danger)
  );
  const embed = new EmbedBuilder()
    .setTitle(`Central de Configurações - ${botName}`)
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Informações**",
      `Status: ${r.enabled ? "(Ativado)" : "(Desativado)"}`,
      `Canal do Registro: ${channelText(r.channelId)}`,
      `Canal de Logs: ${channelText(r.logChannelId)}`,
      `Registro: \`${r.auto?.pages ? "Configurado" : "Não configurado"}\``
    ].join("\n"));
  return { embeds: [embed], components: [row1, row2] };
}

function communityRegisterPagesMenu(config, r, botUser = null) {
  const botName = botUser?.username || "Ancer";
  const pages = r.mode === "auto" ? (r.auto?.pages || defaultPages()) : (r.manual?.pages || defaultPages());
  const pageNames = ["Página 1", "Página 2", "Página 3", "Página 4", "Página 5", "Página Não Registrado", "Página Registrado"];
  const embed = new EmbedBuilder()
    .setTitle(`Central de Configurações - ${botName}`)
    .setColor(normalizeColor(config.menuColor))
    .setDescription("Configure os cargos de cada página (até 4 cargos por página).");

  pageNames.forEach((name, idx) => {
    const key = pageKeyByIndex(idx);
    const selected = (pages[key] || []).slice(0, 4);
    const roles = Array.from({ length: 4 }, (_, slot) => selected[slot] ? `<@&${selected[slot]}>` : "`Nenhum`").join("\n");
    embed.addFields({ name: `📁 ${name}`, value: roles, inline: true });
  });

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:register:page:page1").setLabel("Página 1").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:page:page2").setLabel("Página 2").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:page:page3").setLabel("Página 3").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:page:page4").setLabel("Página 4").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:register:page:page5").setLabel("Página 5").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:page:notRegistered").setLabel("Página Não Registrado").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:page:registered").setLabel("Página Registrado").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:pages:finish").setLabel("Finalizar").setStyle(ButtonStyle.Success)
  );
  return { embeds: [embed], components: [row1, row2] };
}

function communityRegisterEmbedMenu(config, r, botUser = null) {
  const botName = botUser?.username || "Ancer";
  const data = r.auto?.embed || {
    color: config.menuColor || "#2B6CFF",
    items: [{ id: "item_default", type: "text", title: `Registro | ${botName}`, description: "Registre-se para melhorar sua experiência no servidor" }]
  };
  const items = (data.items || []).map((item, index) => ({ ...item, id: item.id || `reg_item_${index}` }));
  const add = new StringSelectMenuBuilder().setCustomId("community:register:embed:add").setPlaceholder("Adicionar item").addOptions(
    { label: "Texto / Seção", value: "text" },
    { label: "Separador", value: "separator" },
    { label: "Remover item selecionado", value: "remove" },
    { label: "Resetar tudo", value: "reset" }
  );
  const edit = new StringSelectMenuBuilder().setCustomId("community:register:embed:edit").setPlaceholder("Editar item").setDisabled(!items.length).addOptions(
    items.length
      ? [
          ...items.slice(0, 24).map((item, index) => ({ label: `${index + 1}. ${item.title || "Item"}`.slice(0, 100), value: item.id })),
          { label: "Apagar item selecionado", value: "__delete_selected__" }
        ]
      : [{ label: "Nenhum item criado", value: "none" }]
  );
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:register:embed:color").setLabel("Cor").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:embed:save").setLabel("Salvar").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:register:embed:send").setLabel("Enviar").setStyle(ButtonStyle.Primary)
  );
  const embed = renderRegisterEmbedPreview(config, r, botUser);
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(add), new ActionRowBuilder().addComponents(edit), row] };
}

function renderRegisterEmbedPreview(config, r, botUser = null) {
  const botName = botUser?.username || "Ancer";
  const data = r.auto?.embed || {
    color: config.menuColor || "#2B6CFF",
    items: [{ id: "item_default", type: "text", title: `Registro | ${botName}`, description: "Registre-se para melhorar sua experiência no servidor" }]
  };
  const lines = (data.items || [])
    .filter(Boolean)
    .map(item => item.type === "separator"
      ? "----------------------------------"
      : [item.title ? `# ${item.title}` : null, item.description || null].filter(Boolean).join("\n"))
    .filter(Boolean);
  return new EmbedBuilder()
    .setColor(normalizeColor(data.color || config.menuColor))
    .setDescription(lines.join("\n\n") || "Configure a embed do registro.");
}

function defaultPages() {
  return { page1: [], page2: [], page3: [], page4: [], page5: [], notRegistered: [], registered: [] };
}

function pageKeyByIndex(index) {
  return ["page1", "page2", "page3", "page4", "page5", "notRegistered", "registered"][index];
}

function channelText(id) {
  return id ? `<#${id}>` : "`Não foi definido.`";
}

function roleText(id) {
  return id ? `<@&${id}>` : "`Não foi definido.`";
}

function rolesText(ids) {
  return ids?.length ? ids.map(id => `<@&${id}>`).join(", ") : "`Nenhum`";
}

module.exports = {
  communityRegisterMenu,
  communityRegisterManualMenu,
  communityRegisterAutoMenu,
  communityRegisterPagesMenu,
  communityRegisterEmbedMenu
};
