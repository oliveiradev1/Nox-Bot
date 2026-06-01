function salesTicketView(config) {
  return {
    ...config,
    ticket: config.sales?.ticket || {},
    ticketPanels: config.sales?.ticketPanels || {},
    tickets: config.sales?.tickets || {}
  };
}

function defaultSalesTicketPanel(index, panelChannelId) {
  return {
    name: `Ticket Venda ${index}`,
    categoryId: null,
    reserveCategoryId: null,
    panelChannelId,
    staffRoleId: null,
    staffRoleIds: [],
    logChannelId: null,
    title: "Atendimento de Vendas",
    description: "Clique no botão abaixo para abrir um ticket de venda.",
    color: "#2B6CFF",
    image: null,
    bannerImage: null,
    thumbnailImage: null,
    openMessage: "Descreva o que deseja comprar e aguarde a equipe de vendas.",
    automaticMessage: {
      enabled: true,
      title: "Assistente de Vendas da Nox",
      description: "Envie suas dúvidas, comprovantes ou detalhes do pedido para agilizar o atendimento.",
      color: "#2B6CFF"
    },
    useTopic: false,
    useButton: true,
    useSelectMenu: false,
    ticketLimit: "global",
    button: {
      label: "Abrir Ticket de Venda",
      description: "Abra um atendimento exclusivo de vendas.",
      emoji: null,
      color: "Success"
    },
    selectOptions: [],
    selectedSelectOptionId: null,
    schedule: null
  };
}

function saveSalesTicketWorkspace(saveGuildConfig, guildId, mutator) {
  return saveGuildConfig(guildId, cfg => {
    cfg.sales.ticket = cfg.sales.ticket || {};
    cfg.sales.ticketPanels = cfg.sales.ticketPanels || {};
    cfg.sales.tickets = cfg.sales.tickets || {};
    const view = salesTicketView(cfg);
    mutator(view, cfg);
    cfg.sales.ticket = view.ticket;
    cfg.sales.ticketPanels = view.ticketPanels;
    cfg.sales.tickets = view.tickets;
  });
}

module.exports = {
  defaultSalesTicketPanel,
  salesTicketView,
  saveSalesTicketWorkspace
};
