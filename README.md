# API — Sistema de Inscrição em Cursos

API do Colégio Mercúrio para a página pública de inscrição (sem login) e o painel da secretaria (com login).
Node + Express 5, PostgreSQL (Neon) e confirmação por WhatsApp via Bot Conversa.

A referência completa dos endpoints, com exemplos, está em [docs/openapi.yaml](docs/openapi.yaml). Ela pode ser importada no Postman (*Import → File*) ou no Insomnia. Para quem vai integrar o front, o passo a passo de cada tela está em [docs/FRONTEND.md](docs/FRONTEND.md).

## Como rodar localmente

Requisitos: Node 20 ou mais novo e um banco Postgres (o do Neon ou um local).

```bash
npm install
cp .env.example .env        # preencha DATABASE_URL e o resto
npm run migrate             # cria/atualiza as tabelas
npm run seed:admin -- --nome="Secretaria" --email=secretaria@colegio.com.br --senha="minimo10caracteres"
npm run dev                 # sobe em http://localhost:3000 com recarga automática
```

`npm start` sobe sem recarga (produção). `GET /health` responde `{"status":"ok"}`.

## Variáveis de ambiente

| Variável | Uso |
| --- | --- |
| `DATABASE_URL` | Conexão com o Neon |
| `SESSION_SECRET` | Assinatura do cookie de sessão. Obrigatória em produção |
| `FRONT_ORIGIN` | Origem liberada no CORS (várias separadas por vírgula). Obrigatória em produção |
| `BOTCONVERSA_API_KEY` | Chave da API do Bot Conversa (aceita o nome antigo `WHATSAPP_TOKEN`) |
| `BOTCONVERSA_FLOW_ID` | Fluxo da mensagem de confirmação (aceita `WHATSAPP_FLOW_ID`) |
| `BOTCONVERSA_FIELD_*_ID` | IDs dos campos personalizados do contato: `ALUNO_NOME`, `CURSO_NOME`, `CURSO_DIAS`, `CURSO_HORARIO_INICIO`, `CURSO_HORARIO_FIM`, `CURSO_LOCAL` (aceita os nomes `WHATSAPP_CUSTOM_FIELD_*`) |
| `CAPTCHA_SECRET` | Chave secreta do captcha. Obrigatória em produção (exceto com `CAPTCHA_PROVIDER=none`); fora dela, sem a chave, o captcha é ignorado |
| `CAPTCHA_PROVIDER` | `turnstile` (padrão), `recaptcha` ou `none` (captcha desligado: qualquer `captcha_token` não vazio é aceito) |
| `TZ` | `America/Sao_Paulo` (é o padrão se ficar vazio) |
| `NODE_ENV` | `production` liga cookie `Secure` + `SameSite=None`, HTTPS obrigatório e as checagens de variáveis |
| `PORT` | Porta (padrão 3000) |
| `TRUST_PROXY` | Quantos proxies confiar (padrão 1 em produção). Sem isso, HTTPS obrigatório e limite por IP não funcionam atrás de proxy |
| `FORCE_HTTPS` | `true` por padrão em produção |
| `WHATSAPP_WORKER` | `false` desliga o envio em segundo plano nesta instância |
| `WHATSAPP_WORKER_INTERVAL_MS` | Intervalo do ciclo da fila (padrão 15000) |
| `COLEGIO_NOME` / `COLEGIO_LOGO_PATH` | Cabeçalho dos PDFs (logo em PNG ou JPG) |

## Testes

```bash
npm test
```

Os testes sobem um Postgres em memória (PGlite) e um Bot Conversa falso. Não usam o banco nem as chaves do `.env`.

### Teste de ponta a ponta do WhatsApp

Com a API rodando e o Bot Conversa configurado:

```bash
npm run e2e:whatsapp -- --api=https://sua-api --curso=<slug> --telefone="(11) 9xxxx-xxxx" \
  --email=<login da equipe> --senha=<senha> --captcha=<token válido> --limpar
```

O script faz uma inscrição pública e acompanha o envio pelo admin até o Bot Conversa aceitar. A última conferência é sua: a mensagem precisa chegar no celular, de preferência num número que nunca falou com o colégio. A opção `--limpar` apaga a inscrição de teste no final.

## Estrutura

```
index.js                 sobe o servidor e o worker de WhatsApp
app.js                   monta o Express (Helmet, CORS, rotas, erros)
Config/                  variáveis de ambiente e pool do Postgres
Controller/              rotas: Public, Auth, Admin (Course, Registration, User, Report)
Service/                 regras de negócio, worker e cliente do Bot Conversa, PDFs
Repository/              SQL (sempre parametrizado)
Schema/                  validação com zod
Middleware/              sessão, login, CSRF, limites, erros
Util/                    telefone, slug, datas, paginação, captcha, PDF
Database/Migrations/     migrações SQL (npm run migrate)
scripts/                 migrate, seed do primeiro usuário, teste E2E
docs/openapi.yaml        referência da API
```

## Como funciona

**Sessão e CSRF.** O login grava a sessão na tabela `sessoes`, que dura 8 h e é renovada a cada uso. Em produção o cookie vai como `HttpOnly; Secure; SameSite=None`. Como `SameSite=None` não protege contra CSRF, todo `POST`, `PATCH` e `DELETE` em `/api/admin/*` exige o cabeçalho `X-CSRF-Token`. O token chega no cabeçalho `X-CSRF-Token` do login e de `GET /api/auth/me`, e também em `GET /api/auth/csrf`. O front deve chamar a API com `credentials: "include"`.

**Vagas.** A inscrição trava a linha do curso (`SELECT … FOR UPDATE`) durante a transação. Duas inscrições simultâneas na última vaga são processadas em fila, e quem ocupa a última vaga muda o curso para `lotado` na mesma transação. Cancelar, excluir ou trocar de curso, e também aumentar as vagas, devolvem o curso para `aberto` quando sobra vaga.

**WhatsApp.** A inscrição cria um registro `pendente` em `envios_whatsapp` e responde sem esperar o Bot Conversa. O worker, que roda dentro do mesmo processo, pega os pendentes com `FOR UPDATE SKIP LOCKED` (dá para ter mais de uma instância). Para cada um, busca ou cria o contato pelo telefone, preenche os campos e dispara o fluxo. Se falhar, tenta de novo depois de 1, 5 e 15 minutos. Depois da última tentativa, o envio fica `falhou` e o erro é gravado em `erro`.

**Métricas.** As métricas e o relatório semanal saem de `eventos_pagina`, sem dados pessoais, e da tabela `cursos_status_historico`, que um trigger alimenta e que serve para medir o tempo até lotar. As datas são calculadas no fuso `America/Sao_Paulo`.

**Banco existente.** Se o banco já foi criado com o `schema.sql` original (`Database/Seeds/root.sql`), `npm run migrate` reconhece isso, marca a migração 001 como aplicada e roda só as novas.

## Decisões tomadas onde o documento deixa margem

- **Tentativas de envio:** 1 envio imediato + 3 novas tentativas (1, 5 e 15 min), ou seja, até 4 chamadas ao Bot Conversa.
- **`origem` desconhecida** vira `outro` em vez de recusar a inscrição, para um link mal escrito não perder o aluno.
- **`envios_com_falha`** no dashboard conta as inscrições cujo envio **mais recente** falhou (uma falha já resolvida por reenvio não conta).
- **`conversao`** vem `null` quando não houve visita no período.
- **Curso inexistente** na inscrição pública responde 400 com `fields.curso_id`.
- **Trocar de curso com `forcar: true`** também ignora a falta de vaga no destino, já que um curso lotado é justamente um curso sem vaga.
- **Telefone:** a API aceita qualquer máscara e também números antigos sem o 9 e salva só dígitos (`5511987654321`). Os mesmos dígitos são enviados ao Bot Conversa. Confirme na documentação deles se o formato está certo.

## Pendências (do documento)

- ~~Base URL final da API~~: `https://backend.colegiomercurio.com.br` (Railway).
- Texto do modelo de mensagem e aprovação na Meta.
- Serviço de captcha (`CAPTCHA_PROVIDER`: Turnstile ou reCAPTCHA).
- Se o cancelamento pela secretaria também deve avisar o aluno por WhatsApp.
