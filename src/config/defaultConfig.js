const DEFAULT_PREFIX = "nt!";

function defaultGuildConfig() {
  return {
    prefix: DEFAULT_PREFIX,
    language: "pt-br",
    menuColor: "#2B6CFF",
    menuUsers: [],
    logs: {
      basic: null,
      joinLeave: null,
      voice: null,
      messages: null,
      ticket: null,
      security: null,
      ban: null,
      unban: null,
      kick: null,
      roleCreate: null,
      roleDelete: null,
      roleUpdate: null,
      roleAdd: null,
      roleRemove: null,
      channelCreate: null,
      channelDelete: null,
      channelUpdate: null,
      muteText: null,
      muteVoice: null,
      antiBot: null,
      memberJoin: null,
      memberLeave: null,
      messageDelete: null,
      messageUpdate: null,
      voiceTraffic: null,
      booster: null
    },
    autoRole: {
      enabled: false,
      roleId: null,
      botRoleId: null,
      boosterRoleId: null,
      includeBots: false
    },
    welcome: {
      enabled: false,
      afterRegister: false,
      dmEnabled: false,
      channelId: null,
      deleteAfter: 30,
      mode: "Normal",
      message: "Bem-vindo {member} ao {servername}!",
      image: null
    },
    autoReactions: {
      enabled: false,
      items: []
    },
    userReactions: {
      enabled: false,
      users: {},
      channels: []
    },
    autoMessages: {
      enabled: false,
      items: [],
      selectedItemId: null
    },
    afk: {
      users: {}
    },
    messageCleanup: {
      enabled: false,
      targets: [],
      time: "03:00",
      warningEmbed: {
        title: "Limpeza de mensagens",
        description: "Este canal será limpo em 10 segundos.",
        color: "#2B6CFF",
        image: null,
        thumbnail: null,
        footer: "Nox Tweaks"
      },
      lastRunDate: null
    },
    call24h: {
      channelId: null,
      connected: false,
      connectedAt: null
    },
    security: {
      enabled: true,
      antiLinks: true,
      antiEveryone: true,
      antiSpam: true,
      antiBotJoin: true,
      antiChannelDelete: true,
      antiRoleDelete: true,
      antiChannelCreate: true,
      antiRoleCreate: true,
      antiWebhookCreate: true,
      antiBan: true,
      antiBanConfig: {
        protectedRoleIds: [],
        allowedExecutorRoleIds: []
      },
      blockMessages: {
        enabled: false,
        logChannelId: null,
        words: [],
        allowedRoleIds: [],
        allowedChannelIds: [],
        action: "delete",
        lastUpdatedAt: null
      },
      inviteCleanup: {
        enabled: false,
        logChannelId: null,
        allowedRoleIds: [],
        intervalMinutes: null,
        lastRunAt: null
      },
      action: "timeout",
      spamLimit: 4,
      spamWindowSeconds: 2,
      timeoutSeconds: 60,
      observeOnly: false,
      trustedUserIds: [],
      trustedBotIds: [],
      botQuarantine: {
        enabled: true,
        minutes: 15,
        removeDangerousRoles: true
      },
      antiMassCreate: {
        enabled: true,
        limit: 3,
        windowSeconds: 15
      },
      commandRateLimit: {
        enabled: true,
        limit: 4,
        windowSeconds: 10
      },
      incidentAlerts: {
        enabled: true,
        dmOwner: true,
        userIds: []
      },
      emergencyMode: {
        enabled: false,
        triggeredAt: null,
        reason: null,
        durationMinutes: 30
      },
      configBackups: {
        enabled: true,
        intervalMinutes: 360,
        keep: 20,
        channelId: null,
        allowedRoleIds: [],
        structureBackupAt: null,
        structureBackupGuildId: null,
        structureBackup: null
      }
    },
    ticket: {
      categoryId: null,
      panelChannelId: null,
      staffRoleId: null,
      logChannelId: null,
      title: "Suporte Nox Tweaks",
      description: "Clique no botão abaixo para abrir um ticket.",
      color: "#2B6CFF",
      image: null,
      bannerImage: null,
      thumbnailImage: null,
      openMessage: "Descreva seu problema e aguarde a equipe.",
      automaticMessage: {
        enabled: true,
        title: "Assistente Virtual da Nox",
        description: "Olá, sou o Assistente Virtual da Nox.\n\nTenho algumas perguntas para te fazer. Elas precisam ser respondidas para agilizar seu atendimento.",
        color: "#2B6CFF"
      },
      useTopic: false,
      useButton: true,
      useSelectMenu: false,
      ticketLimit: "global",
      button: {
        label: "Abrir Ticket",
        description: "Uma descrição boladona sobre o ticket.",
        emoji: null,
        color: "Success"
      },
      selectOptions: [],
      selectedSelectOptionId: null,
      panelEmbed: {
        color: "#2B6CFF",
        items: []
      },
      internalEmbed: {
        color: "#2B6CFF",
        items: [
          { id: "item_default", type: "text", title: "Aguarde um Adm falar com você.", description: "" }
        ]
      },
      schedule: null,
      counter: 0,
      selectedPanelId: null
    },
    ticketPanels: {},
    feedback: {
      enabled: true,
      channelId: null,
      message: "Opa, sou Nox Assistente.\n\nGostaria de fazer um feedback do atendimento?",
      fallbackMessage: "Opa, sou Nox Assistente.\n\nVi que sua DM está fechada. Gostaria de fazer um feedback do atendimento por aqui?"
    },
    reports: {
      enabled: true,
      channelId: null
    },
    community: {
      whitelist: {
        enabled: true,
        mode: "default",
        channelId: null,
        ticketsChannelId: null,
        logChannelId: null,
        approvedRoleId: null,
        staffRoleIds: [],
        questions: [],
        selectedEmbedItemId: null,
        embed: {
          color: "#2B6CFF",
          items: [
            { id: "item_default", type: "text", title: "Verificação", description: "Clique no botão para iniciar a verificação." }
          ]
        }
      },
      register: {
        enabled: true,
        mode: "manual",
        channelId: null,
        logChannelId: null,
        registrarRoleIds: [],
        leaderRoleId: null,
        selectedEmbedItemId: null,
        manual: {
          command: "xregistrar | xreg",
          pages: {
            page1: [],
            page2: [],
            page3: [],
            page4: [],
            page5: [],
            notRegistered: [],
            registered: []
          }
        },
        auto: {
          pages: {
            page1: [],
            page2: [],
            page3: [],
            page4: [],
            page5: [],
            notRegistered: [],
            registered: []
          },
          embed: {
            color: "#2B6CFF",
            items: [
              { id: "item_default", type: "text", title: "Registro | Ancer", description: "Registre-se para melhorar sua experiência no servidor" }
            ]
          }
        }
      },
      suggestion: {
        enabled: false,
        channelId: null,
        votes: {}
      },
      giveaway: {
        enabled: false,
        durationSeconds: 0,
        winners: 0,
        channelId: null,
        fakeWinnerId: null,
        requiresVoice: false,
        requiresMessages: false,
        embed: {
          title: "Título",
          description: "Todos os campos vazios não irão aparecer ao enviar a mensagem.",
          image: null,
          thumbnail: null,
          color: "#2B6CFF"
        }
      },
      memberCounter: {
        enabled: false,
        channelId: null,
        message: "**Membros:**",
        emojis: {
          0: "0️⃣",
          1: "1️⃣",
          2: "2️⃣",
          3: "3️⃣",
          4: "4️⃣",
          5: "5️⃣",
          6: "6️⃣",
          7: "7️⃣",
          8: "8️⃣",
          9: "9️⃣"
        },
        lastUpdatedAt: null
      },
      staffScore: {
        enabled: false,
        allowedRoleIds: [],
        logChannelId: null,
        options: {
          migration: false,
          recruitment: false,
          register: false,
          movCall: false
        },
        customAreas: [],
        rankEmbed: {
          title: "Título",
          description: "Todos os campos vazios não irão aparecer ao enviar a mensagem.",
          image: null,
          thumbnail: null,
          color: "#2B6CFF"
        }
      },
      instagramVerification: {
        channelId: null,
        verifiedRoleId: null,
        logChannelId: null,
        authorizedRoleIds: []
      },
      ranks: {
        chat: {
          enabled: false,
          channelIds: [],
          logChannelId: null,
          messagesPerLevel: 100,
          levelRoles: [],
          users: {}
        },
        call: {
          enabled: false,
          rankChannelId: null,
          logChannelId: null,
          resetDays: 60,
          topRoleId: null,
          users: {}
        },
        settings: {
          enabled: true,
          mutedTimeCounts: false,
          categories: [],
          roleTimes: [],
          lastGlobalResetAt: null,
          doubleTime: "N/A"
        },
        userPanel: {
          blockedUserIds: [],
          logChannelId: null
        },
        profiles: {},
        profileBadges: {
          enabled: false,
          definitions: [],
          assignments: {}
        },
        levelUp: {
          enabled: false,
          channelId: null,
          deleteAfterSeconds: 0,
          message: "Eii {member}, Você subiu para o level {level}!"
        }
      }
    },
    sales: {
      ticket: {
        categoryId: null,
        panelChannelId: null,
        staffRoleId: null,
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
          description: "Olá, sou o Assistente de Vendas da Nox.\n\nEnvie suas dúvidas, comprovantes ou detalhes do pedido para agilizar o atendimento.",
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
        panelEmbed: {
          color: "#2B6CFF",
          items: []
        },
        internalEmbed: {
          color: "#2B6CFF",
          items: [
            { id: "item_default", type: "text", title: "Aguarde um vendedor falar com você.", description: "" }
          ]
        },
        schedule: null,
        counter: 0,
        selectedPanelId: null
      },
      ticketPanels: {},
      tickets: {},
      feedback: {
        enabled: true,
        channelId: null,
        message: "Opa, sou Nox Assistente.\n\nGostaria de fazer um feedback do atendimento de venda?",
        fallbackMessage: "Opa, sou Nox Assistente.\n\nVi que sua DM está fechada. Gostaria de fazer um feedback da venda por aqui?"
      },
      reports: {
        enabled: true,
        channelId: null
      },
      pix: {
        mode: "manual",
        manualKey: null,
        manualMessage: "Envie o comprovante após o pagamento.",
        mercadoPagoToken: null
      },
      managerRoleIds: [],
      channels: {
        approvalsChannelId: null,
        pendingChannelId: null,
        saleCategoryId: null
      },
      products: {},
      selectedProductId: null,
      autoMessage: {
        enabled: true,
        message: "Pagamento iniciado. Siga as instruções abaixo para concluir sua compra."
      }
    },
    embed: {
      title: "Nox Tweaks",
      description: "Configure esta embed pelo menu.",
      color: "#2B6CFF",
      image: null,
      thumbnail: null,
      footer: "Nox Tweaks",
      author: null,
      fields: [],
      templates: {},
      messages: {}
    },
    tickets: {}
  };
}

module.exports = {
  DEFAULT_PREFIX,
  defaultGuildConfig
};

