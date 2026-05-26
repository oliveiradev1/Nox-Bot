# Nox Bot - Mapa de Sistemas

Este arquivo mostra onde cada sistema principal esta no projeto para facilitar onboarding e manutencao.

## Moderacao e Seguranca
- `src/systems/security.js`
- `src/systems/securityOps.js`
- `src/events/handlers/moderationEvents.js`
- `src/events/handlers/auditEvents.js`
- `src/events/handlers/memberEvents.js`
- `src/events/handlers/schedulers.js` (backup automatico de configuracao)

## Permissoes do Painel
- `src/utils/permissions.js`
- `src/handlers/commands.js`
- `src/handlers/interactions.js`

## Atendimento (Ticket)
- `src/systems/tickets.js`
- `src/systems/embedEditor.js`
- `src/handlers/interactions.js`
- `src/ui/menus.js`

## Ticket de Venda
- `src/systems/salesTickets.js`
- `src/systems/tickets.js`
- `src/handlers/interactions.js`
- `src/ui/menus.js`

## Pagamento (Pix/QR/MP)
- `src/systems/tickets.js`
- `src/handlers/interactions.js`
- `src/config/defaultConfig.js`

## Orcamento
- `src/systems/tickets.js`
- `src/handlers/interactions.js`

## Feedback
- `src/handlers/interactions.js`
- `src/config/defaultConfig.js`
- `src/ui/menus.js`

## Relatorios Automaticos
- `src/config/defaultConfig.js`
- `src/handlers/interactions.js`
- `src/utils/logs.js`

## Logs Completos
- `src/utils/logs.js`
- `src/events/handlers/messageEvents.js`
- `src/events/handlers/memberEvents.js`
- `src/events/handlers/voiceEvents.js`
- `src/events/handlers/auditEvents.js`

## Personalizacao do Bot
- `src/handlers/commands.js`
- `src/handlers/interactions.js`
- `src/systems/embedEditor.js`
- `src/ui/menus.js`

## Bem-vindo
- `src/events/handlers/memberEvents.js`
- `src/config/defaultConfig.js`

## AutoCargo
- `src/events/handlers/memberEvents.js`
- `src/config/defaultConfig.js`

## Call 24/7
- `src/systems/call24h.js`
- `src/handlers/commands.js`
- `src/handlers/interactions.js`
- `src/events/handlers/schedulers.js`

## AutoMensagem (Servidor)
- `src/events/handlers/schedulers.js`
- `src/config/defaultConfig.js`

## AutoMensagem (Ticket)
- `src/systems/tickets.js`
- `src/handlers/interactions.js`
- `src/ui/menus.js`

## Limpeza Automatica
- `src/events/handlers/schedulers.js`
- `src/config/defaultConfig.js`

## AutoReacoes
- `src/events/handlers/messageEvents.js`
- `src/config/defaultConfig.js`
- `src/handlers/interactions.js`

## Reacoes por Usuario
- `src/events/handlers/messageEvents.js`
- `src/config/defaultConfig.js`
- `src/handlers/interactions.js`

## Embed Builder
- `src/systems/embedEditor.js`
- `src/handlers/commands.js`
- `src/handlers/interactions.js`
- `src/ui/menus.js`

## Seguranca Avancada (Menu)
- `src/ui/menus.js` (botao/visao avancada)
- `src/handlers/interactions.js` (modal de configuracao avancada)
- `src/config/defaultConfig.js` (defaults)

## Musica
- `src/systems/music.js`
- `src/systems/music/player.js`
- `src/systems/music/play.js`
- `src/systems/music/modes.js`
- `src/systems/music/stop.js`
- `src/systems/music/events.js`
- `src/systems/music/notifier.js`
- `src/systems/music/voiceMonitor.js`

