<p align="center">
  <img src="./barrinha_Bot.png" alt="NoxBot" />
</p>

## Sistemas

### Moderação & Ticket
- Moderação e segurança completas para o servidor.
- Anti links, anti @everyone, anti spam, anti bot e proteção contra criação/remoção de canais, cargos, webhooks e bans.
- Backup e restore automático com intervalo configurável e canal de logs.
- Permissões do painel por usuários autorizados.
- Ticket completo com painel, botões, menus, cargos, logs e transcript.
- Ticket de venda com produtos, orçamento, Pix manual e Mercado Pago.
- Pagamento via Pix com QR Code, cópia e cola, aprovação e pendências.
- Orçamento dentro do ticket de venda.
- Feedback para atendimento e vendas.
- Relatórios automáticos de tickets e vendas.
- Logs completos de entrada, saída, mensagens, cargos, canais, ban, unban, kick, segurança e tickets.
- Personalização do bot com nome, avatar, banner, prefixo, idioma e cor padrão.

### Comunidade
- Boas-vindas com mensagem normal ou embed, imagem, DM e auto-delete.
- AutoCargo para membros, bots e boosters.
- Call 24/7 para manter o bot conectado em call.
- AutoMensagem no servidor.
- AutoMensagem dentro do ticket.
- Limpeza automática de mensagens por canais, categorias e horário.
- AutoReações em canais configurados.
- Reações por usuário com canais permitidos.
- Embed Builder com editor visual, templates, botões, imagens, fields e personalização.
- Whitelist com modo código, canais, cargos responsáveis, cargo aprovado, logs e embed configurável.
- Registro manual e automático com cargos, logs e reset.
- Sugestões com canal configurável e reset de configurações.
- Sorteio com duração, ganhadores, canal, requisitos e embed configurável.
- Painel de ranking com nível, blacklist e gerenciamento de cargos por level.
- Contador de membros com emojis e atualização automática.
- Badge de perfil da comunidade.
- Painel preparado para verificação.

### Perfil
- Card de perfil com avatar, bio, badges e estatísticas.
- Editor visual da imagem do perfil.
- Fundo e card direito personalizados.
- Presets de imagem salvos no código.

### Segurança
- Proteção avançada com menu dedicado.
- Controle de usuários e bots confiáveis.
- Quarentena de bot.
- Anti criação em massa.
- Limite de comandos por tempo.
- Alertas de incidente por DM.
- Backup de configuração de segurança.
- Menu de limpeza de convites.
- Menu de bloqueio de mensagens.

### Utilidades
- Menu principal e navegação por seções.
- Editor de embed independente.
- Sistema de presença/status.
- Armazenamento local com fallback para MongoDB.
- Estrutura pronta para funcionar com configuração por servidor.

## Como rodar

1. Instale as dependências:

```bash
npm install
```

2. Copie `.env.example` para `.env` e coloque o token:

```env
DISCORD_TOKEN=seu_token
MONGO_URI=url_do_mongodb
```

3. Inicie:

```bash
npm start
```

## Comandos para acesso ao menu

- `nt!perm add @usuario` libera um usuário para usar o menu.
- `nt!perm remove @usuario` remove o acesso.
- `nt!perm list` mostra usuários liberados.

## Onde salva

O banco principal é o MongoDB configurado em `MONGO_URI`.

As configurações são separadas por bot e por servidor. No MongoDB, cada registro usa a chave interna `botId:guildId`, então dois bots usando o mesmo código e o mesmo banco não compartilham configuração.

O arquivo `data/guilds-<botId>.json` fica como fallback automático caso o MongoDB caia. Ele salva:

- canais de logs
- usuários com permissão no menu
- prefixo personalizado
- autocargo
- configurações e modelos de ticket
- segurança ativada/desativada
- embed personalizada

## Banco de dados

Configure estas variáveis tanto na SquareCloud quanto na Vercel:

```env
DISCORD_TOKEN=token_do_bot
MONGO_URI=url_do_mongodb
```

Se seu MongoDB exigir certificados, envie estes arquivos para a pasta `certs` junto com o projeto:

- `ca-certificate.crt`
- `certificate.pem`
- `private-key.key`

O bot detecta esses arquivos sozinho quando iniciar. Na Vercel/Docker, onde arquivos privados não entram no build, use as variáveis `MONGO_CA`, `MONGO_CERT` e `MONGO_KEY` com o conteúdo PEM (texto ou base64) no lugar dos arquivos. Os arquivos sensíveis continuam ignorados pelo Git.

## SquareCloud

Envie estes arquivos para a SquareCloud e configure `DISCORD_TOKEN` e `MONGO_URI` no painel. O arquivo `squarecloud.app` já está pronto. A inicialização continua sendo `npm start` / `node index.js`.

## Vercel

O bot também roda na Vercel usando **Vercel Daemon** (beta, disponível em todos os planos): um container sempre ativo que a Vercel reinicia se o processo cair. O `vercel.json` já declara 1 instância em `gru1` (São Paulo) com 2 GiB de memória.

Para deployar:

1. Faça o push para o GitHub e importe o repositório na Vercel.
2. Mantenha o **Root Directory** na raiz do repositório (obrigatório para Daemons).
3. Configure `DISCORD_TOKEN` e `MONGO_URI` nas Environment Variables do projeto (e `MONGO_CA`, `MONGO_CERT`, `MONGO_KEY` se precisar de certificados).
4. Deploye em **production**: Daemons não rodam em preview deployments nesta beta.

Para testar o mesmo container localmente:

```bash
docker build -t nox-bot .
docker run --rm --env-file .env.docker nox-bot
```

Atenção:

- No plano Hobby, os Daemons têm cota de 5 horas de Active CPU e 420 GB-horas de memória provisionada por mês. Uma instância de 2 GiB rodando 24/7 atinge essa cota em cerca de 9 dias e a Vercel a para até o mês seguinte. Para rodar o mês inteiro, use Pro ou reduza a memória no `vercel.json` (a memória influencia o Chromium usado no card de perfil).
- O sistema de arquivos do container é temporário: sem `MONGO_URI`, as configurações salvas em `data/` são perdidas quando a instância reinicia. Use MongoDB na Vercel.
- Para trocar região ou memória, edite `vercel.json` (`instances` e `resources.requests.memory`). O código é o mesmo da SquareCloud; muda apenas o local de execução.
