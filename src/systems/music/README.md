# Music System (Portavel)

Este sistema foi separado para ser reutilizado em outro bot com o mínimo de ajuste.

## Arquivos
- `player.js`: inicializa player e extractors.
- `events.js`: registra eventos do player.
- `notifier.js`: embeds/mensagens de status e erro.
- `play.js`: tocar/adicionar faixa.
- `modes.js`: loop/autoplay.
- `stop.js`: parar e limpar fila.
- `voiceMonitor.js`: regra de saida/permancer na call.
- `commandRouter.js`: integra comandos (`p`, `play`, `loop`, `autoplay`, `stop`).
- `constants.js` e `utils.js`: utilitarios internos.

## Contrato de uso
1. Em evento de voz, chamar `handleMusicVoiceStateUpdate(oldState, newState)` exportado por `src/systems/music.js`.
2. No handler de mensagem, delegar comandos de música para `handleMusicCommand(...)`.
3. Garantir que `discord-player`, `@discord-player/extractor` e `discord-player-youtubei` estejam instalados.

## Dependencias externas
- `normalizeColor` de `src/utils/discord.js`.
- `getGuildConfig` apenas para checar a call 24/7 em `voiceMonitor.js`.


