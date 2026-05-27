const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  StringSelectMenuBuilder
} = require("discord.js");
const { normalizeColor } = require("../../utils/discord");

function communityWhitelistMenu(config, w) {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:whitelist:mode").setLabel(w.mode === "custom" ? "Modo Padrão" : "Modo Personalizado").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:whitelist:channels").setLabel("Configurar Canais").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:whitelist:questions").setLabel("Configurar Perguntas").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:whitelist:approvedRole").setLabel("Definir Cargo Aprovado").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:whitelist:addRole").setLabel("Adicionar Cargo Permissão").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:whitelist:removeRole").setLabel("Remover Cargo Permissão").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("community:whitelist:reset").setLabel("Resetar Configurações").setStyle(ButtonStyle.Danger)
  );
  const row3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:whitelist:embed").setLabel("Configurar Embed").setStyle(ButtonStyle.Primary)
  );

  const embed = new EmbedBuilder()
    .setTitle("Whitelist - Ancer")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Informações**",
      `Modo de Perguntas: \`${w.mode === "custom" ? "Modo Personalizado" : "Modo Padrão"}\``,
      `Canal da Whitelist: ${channelText(w.channelId)}`,
      `Canal de Fichas: ${channelText(w.ticketsChannelId)}`,
      `Canal de Logs: ${channelText(w.logChannelId)}`,
      `Cargo Aprovado: ${roleText(w.approvedRoleId)}`,
      `Cargos Responsáveis: ${rolesText(w.staffRoleIds)}`
    ].join("\n"));

  return { embeds: [embed], components: [row1, row2, row3] };
}

function communityWhitelistQuestionsMenu(config, w) {
  const questions = Array.isArray(w.questions) ? w.questions : [];
  const embed = new EmbedBuilder()
    .setTitle("Central de Configurações - Ancer")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Perguntas Configuradas**",
      questions.length ? questions.map((q, i) => `${i + 1}. ${q}`).join("\n") : "Nenhuma pergunta configurada",
      "",
      "**Observações**",
      "O sistema pode ter até 5 perguntas do seu gosto,",
      "lembrando que não pode ultrapassar 100 caracteres devido à limitação do Discord."
    ].join("\n"));
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:whitelist:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:whitelist:questionAdd").setLabel("Adicionar Pergunta").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:whitelist:questionRemove").setLabel("Remover Pergunta").setStyle(ButtonStyle.Danger)
  );
  return { embeds: [embed], components: [row] };
}

function communityWhitelistEmbedMenu(config, w) {
  const data = whitelistEmbedData(config, w);
  const items = normalizeItems(data.items);
  const add = new StringSelectMenuBuilder()
    .setCustomId("community:whitelist:embed:add")
    .setPlaceholder("Adicionar item")
    .addOptions(
      { label: "Texto / Seção", value: "text" },
      { label: "Separador", value: "separator" },
      { label: "Remover item selecionado", value: "remove" },
      { label: "Resetar tudo", value: "reset" }
    );
  const edit = new StringSelectMenuBuilder()
    .setCustomId("community:whitelist:embed:edit")
    .setPlaceholder("Editar item")
    .setDisabled(!items.length)
    .addOptions(items.length ? items.map((item, idx) => ({
      label: `${idx + 1}. ${item.type === "separator" ? "Separador" : item.title || "Texto"}`.slice(0, 100),
      value: item.id
    })).slice(0, 25) : [{ label: "Nenhum item criado", value: "none" }]);
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:whitelist:embed:verify").setLabel("Iniciar Verificação").setStyle(ButtonStyle.Secondary).setDisabled(true)
  );
  const row4 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:whitelist:embed:color").setLabel("Cor").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:whitelist:embed:save").setLabel("Salvar").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:whitelist:embed:send").setLabel("Enviar").setStyle(ButtonStyle.Primary)
  );
  return {
    embeds: [renderWhitelistEmbedPreview(config, w)],
    components: [row1, new ActionRowBuilder().addComponents(add), new ActionRowBuilder().addComponents(edit), row4]
  };
}

function renderWhitelistEmbedPreview(config, w) {
  const data = whitelistEmbedData(config, w);
  const lines = normalizeItems(data.items).map(item => item.type === "separator"
    ? "----------------------------------"
    : [item.title ? `# ${item.title}` : null, item.description || null].filter(Boolean).join("\n")).filter(Boolean);
  return new EmbedBuilder()
    .setColor(normalizeColor(data.color || config.menuColor))
    .setDescription(lines.join("\n\n") || "Configure a embed da whitelist.");
}

function whitelistEmbedData(config, w) {
  return w.embed || {
    color: config.menuColor || "#2B6CFF",
    items: [{ id: "item_default", type: "text", title: "Verificação", description: "Clique no botão para iniciar a verificação." }]
  };
}

function normalizeItems(items) {
  return (items || []).filter(Boolean).map((item, index) => ({ ...item, id: item.id || `legacy_${index}` }));
}

function channelText(id) {
  return id ? `<#${id}>` : "`Não foi definido.`";
}

function roleText(id) {
  return id ? `<@&${id}>` : "`Não foi definido.`";
}

function rolesText(ids) {
  if (!ids?.length) return "`Nenhum`";
  return ids.map(id => `<@&${id}>`).join(", ");
}

module.exports = {
  communityWhitelistMenu,
  communityWhitelistQuestionsMenu,
  communityWhitelistEmbedMenu
};

