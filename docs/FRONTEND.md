# Guia de consumo da API — Front-end

Este guia mostra como a página pública de inscrição e o painel da secretaria conversam com a API. Para ver cada campo e cada código de resposta, consulte [openapi.yaml](openapi.yaml), que pode ser importado no Postman.

## Sumário

1. [Configuração](#1-configuração)
2. [Cliente HTTP pronto](#2-cliente-http-pronto)
3. [Erros](#3-erros)
4. [Formatos de dados](#4-formatos-de-dados)
5. [Página pública de inscrição](#5-página-pública-de-inscrição)
6. [Login e sessão do painel](#6-login-e-sessão-do-painel)
7. [Tela de cursos](#7-tela-de-cursos)
8. [Tela de inscrições](#8-tela-de-inscrições)
9. [Lista de presença e downloads](#9-lista-de-presença-e-downloads)
10. [Dashboard, métricas e relatório semanal](#10-dashboard-métricas-e-relatório-semanal)
11. [Equipe e troca de senha](#11-equipe-e-troca-de-senha)
12. [Tipos TypeScript](#12-tipos-typescript)

---

## 1. Configuração

| Item | Valor |
| --- | --- |
| Base URL local | `http://localhost:3000` |
| Base URL produção | `https://api-inscricoes.colegiomercurio.com.br` (a confirmar) |
| Origem do front liberada | `https://cursos.colegiomercurio.com.br` (variável `FRONT_ORIGIN` da API) |

Para desenvolver localmente, a API já libera `http://localhost:5173` e `http://localhost:3000`. Se o seu front roda em outra porta, peça para incluí-la em `FRONT_ORIGIN`.

Três regras valem para todas as chamadas:

- **Sempre** use `credentials: "include"`, porque é assim que o cookie de sessão vai junto. Nas rotas públicas isso não atrapalha.
- Envie JSON com `Content-Type: application/json`.
- Nas rotas do painel (`/api/admin/*`), toda requisição `POST`, `PATCH` ou `DELETE` precisa do cabeçalho `X-CSRF-Token` (veja a [seção 6](#6-login-e-sessão-do-painel)).

## 2. Cliente HTTP pronto

Copie este módulo para o front. Ele resolve cookie, CSRF, JSON e erros num só lugar.

```ts
// api.ts
const BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3000";

let csrfToken: string | null = null;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

type Opcoes = { body?: unknown; query?: Record<string, string | number | boolean | undefined | null> };

async function request<T>(method: string, path: string, { body, query }: Opcoes = {}, tentouCsrf = false): Promise<T> {
  const url = new URL(BASE_URL + path);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  }

  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (csrfToken && method !== "GET") headers["X-CSRF-Token"] = csrfToken;

  const res = await fetch(url, {
    method,
    headers,
    credentials: "include",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  // Toda resposta autenticada traz o token CSRF atual.
  const novoToken = res.headers.get("X-CSRF-Token");
  if (novoToken) csrfToken = novoToken;

  if (res.status === 204) return undefined as T;

  const tipo = res.headers.get("Content-Type") ?? "";
  if (!res.ok) {
    const dados = tipo.includes("application/json") ? await res.json() : null;
    const erro = dados?.error ?? { code: "INTERNAL_ERROR", message: "Erro inesperado. Tente novamente." };

    // Token CSRF perdido (ex.: aba aberta antes de um novo login): busca outro e tenta uma vez.
    if (res.status === 403 && !tentouCsrf && path.startsWith("/api/admin") && erro.message.includes("CSRF")) {
      await request("GET", "/api/auth/csrf");
      return request<T>(method, path, { body, query }, true);
    }
    if (res.status === 401 && path.startsWith("/api/admin")) {
      csrfToken = null;
      window.dispatchEvent(new Event("sessao-expirada")); // o app redireciona para o login
    }
    throw new ApiError(res.status, erro.code, erro.message, erro.fields);
  }

  return tipo.includes("application/json") ? res.json() : (res.blob() as Promise<T>);
}

export const api = {
  get: <T>(path: string, query?: Opcoes["query"]) => request<T>("GET", path, { query }),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, { body: body ?? {} }),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, { body: body ?? {} }),
  delete: <T = void>(path: string) => request<T>("DELETE", path),
  limparSessao: () => { csrfToken = null; },
};
```

> **Não salve o token CSRF em `localStorage`.** Guarde só em memória, como no exemplo. Depois de recarregar a página, o `GET /api/auth/me` devolve o token de novo.

## 3. Erros

Todo erro tem o mesmo formato:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Verifique os campos informados",
    "fields": { "telefone": "Informe um celular válido com DDD, ex.: (11) 98765-4321" }
  }
}
```

As mensagens (`message` e cada item de `fields`) já estão em português e podem ser mostradas direto ao usuário.

| HTTP | `code` | O que fazer no front |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Mostre cada `fields[campo]` embaixo do campo correspondente; se não houver `fields`, mostre `message` |
| 401 | `UNAUTHENTICATED` | No painel, vá para a tela de login. No login, mostre `message` |
| 403 | `FORBIDDEN` | Token CSRF inválido (o cliente da seção 2 refaz sozinho) ou usuário desativado no login |
| 404 | `NOT_FOUND` | "Não encontrado": na página pública, mostre "Curso não encontrado" |
| 409 | `CONFLICT` | Regra de negócio. Mostre `message` num aviso |
| 429 | `RATE_LIMITED` | Mostre `message` e desabilite o botão por alguns instantes |
| 500 | `INTERNAL_ERROR` | "Erro inesperado. Tente novamente." |

Quando o erro de validação vem num campo aninhado, a chave de `fields` usa ponto (ex.: `"curso.id"`). Quando o erro é do corpo inteiro, a chave é `"_"`.

```ts
try {
  await api.post("/api/public/inscricoes", dados);
} catch (e) {
  if (e instanceof ApiError && e.fields) setErrosDosCampos(e.fields);
  else if (e instanceof ApiError) mostrarAviso(e.message);
}
```

## 4. Formatos de dados

| Dado | Formato que a API devolve | Como exibir |
| --- | --- | --- |
| Data/hora (`criado_em` etc.) | ISO 8601 em UTC: `"2026-12-21T13:05:12.345Z"` | Converta para Brasília (código abaixo) |
| Data de filtro (`de`, `ate`) | `"AAAA-MM-DD"` | — |
| Horário do curso | `"14:00"` | Como veio |
| Telefone | Só dígitos com 55: `"5511987654321"` | `(11) 98765-4321` (código abaixo) |
| Sem limite de vagas | `vagas: null`, `vagas_restantes: null` | "Vagas ilimitadas" |
| Status do curso | `aberto` · `lotado` · `encerrado` | Aberto · Lotado · Encerrado |
| Status da inscrição | `ativa` · `cancelada` | Ativa · Cancelada |
| Status do WhatsApp | `pendente` · `enviado` · `falhou` · `null` | Enviando · Enviado · Falhou · — |
| Origem | `whatsapp` · `instagram` · `cartaz` · `site` · `outro` · `null` | WhatsApp · Instagram · Cartaz · Site · Outro · Não informada |

```ts
export const formatarDataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export const formatarData = (aaaaMmDd: string) => aaaaMmDd.split("-").reverse().join("/");

export const formatarTelefone = (t: string) => {
  const m = /^55(\d{2})(\d{5})(\d{4})$/.exec(t);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : t;
};
```

Para enviar telefone, a API aceita qualquer máscara (`(11) 98765-4321`, `11987654321`, `+55 11 98765-4321`) e normaliza sozinha. Use a máscara que for mais confortável no campo.

## 5. Página pública de inscrição

Estas rotas não exigem login.

### 5.1 Fluxo

```
abrir a página
 ├─ criar/ler o ID de sessão do navegador
 ├─ ler ?curso=<slug> e ?origem=<canal> da URL
 ├─ POST /api/public/eventos            (visita, para métricas)
 ├─ GET  /api/public/cursos             (seletor de cursos)
 │   └─ ou GET /api/public/cursos/:slug  (link com curso já escolhido)
 ├─ usuário preenche + resolve o captcha
 └─ POST /api/public/inscricoes
     └─ 201 → tela de comprovante
```

### 5.2 ID de sessão e origem

O ID de sessão é aleatório e não identifica a pessoa; serve só para contar visitas e conversão. Gere uma vez e reaproveite:

```ts
export function idSessao() {
  let id = localStorage.getItem("sessao");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("sessao", id);
  }
  return id;
}

const params = new URLSearchParams(location.search);
const origem = params.get("origem");   // whatsapp | instagram | cartaz | site | outro
const slugCurso = params.get("curso");
```

Links de divulgação ficam assim: `https://cursos.colegiomercurio.com.br/?curso=robotica-educacional&origem=instagram`. Se a origem vier com um valor desconhecido, a API grava `outro`. Não é preciso validar no front.

### 5.3 Registrar a visita

```ts
api.post("/api/public/eventos", {
  tipo: "visita",
  sessao: idSessao(),
  origem,                     // pode ser null
  curso_id: curso?.id ?? null // se a página abriu com um curso
}).catch(() => {});           // métrica nunca deve quebrar a página
```

A resposta é sempre **204**, sem corpo. A API ignora sozinha a repetição da mesma sessão em menos de 30 minutos, então pode chamar a cada carregamento.

### 5.4 Carregar cursos

**Lista para o seletor:** só vêm cursos abertos, ordenados por nome.

```ts
const cursos = await api.get<CursoPublico[]>("/api/public/cursos");
if (cursos.length === 0) mostrar("No momento não há cursos com inscrições abertas.");
```

A lista pode ficar em cache por até 60 segundos, então `vagas_restantes` pode estar um pouco desatualizado. A checagem final é feita na inscrição.

**Curso vindo do link:**

```ts
try {
  const curso = await api.get<CursoPublico & { status: StatusCurso }>(`/api/public/cursos/${slug}`);
  if (curso.status === "lotado") mostrarAviso("Este curso está lotado.");
  if (curso.status === "encerrado") mostrarAviso("As inscrições para este curso estão encerradas.");
} catch (e) {
  if (e instanceof ApiError && e.status === 404) mostrarAviso("Curso não encontrado.");
}
```

Curso lotado ou encerrado responde **200** com o `status`. Mostre o aviso e bloqueie o envio.

Sugestão para exibir as vagas: `vagas_restantes === null` → nada (ou "Vagas ilimitadas"); `<= 5` → "Últimas X vagas!".

### 5.5 Captcha

Ainda falta definir o serviço (Cloudflare Turnstile ou Google reCAPTCHA). Em qualquer um, o widget gera um token que vai em `captcha_token`. Exemplo com Turnstile:

```html
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
<div class="cf-turnstile" data-sitekey="SUA_SITE_KEY" data-callback="aoResolverCaptcha"></div>
```

O token vale para um único envio. Depois de qualquer erro, reinicie o widget (`turnstile.reset()`) antes de enviar de novo.

> Em desenvolvimento, sem `CAPTCHA_SECRET` configurado na API, qualquer texto funciona como token (ex.: `"dev"`).

### 5.6 Enviar a inscrição

```ts
const comprovante = await api.post<Comprovante>("/api/public/inscricoes", {
  curso_id: cursoSelecionado.id,
  nome: "Maria",
  sobrenome: "da Silva",
  telefone: "(11) 98765-4321",
  consentimento_lgpd: true,       // checkbox obrigatório
  origem,                         // opcional
  captcha_token: tokenDoCaptcha,
  sessao: idSessao(),             // opcional, mas envie: entra na conversão
});
```

Regras de validação, para replicar no formulário (a API valida de novo):

| Campo | Regra | Mensagem da API |
| --- | --- | --- |
| `curso_id` | obrigatório | "Escolha um curso" |
| `nome` | 2 a 80 caracteres | "Deve ter pelo menos 2 caracteres" |
| `sobrenome` | 2 a 120 caracteres | idem |
| `telefone` | celular com DDD | "Informe um celular válido com DDD, ex.: (11) 98765-4321" |
| `consentimento_lgpd` | precisa ser `true` | "É preciso aceitar o uso dos dados para se inscrever" |
| `captcha_token` | obrigatório | "Confirme que você não é um robô" |

Respostas:

| Status | Situação | Tela |
| --- | --- | --- |
| **201** | Inscrição feita | Comprovante |
| 400 | Campo inválido, curso inexistente ou captcha inválido | Erros nos campos; reinicie o captcha |
| 409 | "Você já está inscrito neste curso" / curso lotado / encerrado | Aviso com `message` |
| 429 | Mais de 10 inscrições do mesmo IP em 10 min | Aviso com `message` |

Exemplo de comprovante (**201**):

```json
{
  "id": 42,
  "nome": "Maria",
  "curso": {
    "nome": "Robótica Educacional",
    "dias_semana": "Terças e Quintas",
    "horario_inicio": "14:00",
    "horario_fim": "15:30",
    "local": "Laboratório de Tecnologia, Bloco B"
  },
  "criado_em": "2026-12-21T13:05:12.345Z"
}
```

O comprovante não traz o telefone. A confirmação por WhatsApp sai em segundo plano: diga algo como *"Você vai receber a confirmação no WhatsApp em instantes"*, sem prometer que já foi enviada.

## 6. Login e sessão do painel

### 6.1 Ao abrir o painel

```ts
try {
  const usuario = await api.get<UsuarioSessao>("/api/auth/me"); // também guarda o token CSRF
  irParaPainel(usuario);
} catch {
  irParaLogin();
}

window.addEventListener("sessao-expirada", irParaLogin);
```

### 6.2 Login

```ts
try {
  const usuario = await api.post<UsuarioSessao>("/api/auth/login", { email, senha });
  irParaPainel(usuario); // { id, nome, email }
} catch (e) {
  if (e instanceof ApiError) mostrarErro(e.message);
}
```

| Status | Mensagem |
| --- | --- |
| 200 | Logado (o cookie é criado e o token CSRF chega no cabeçalho) |
| 400 | Campo vazio |
| 401 | "E-mail ou senha incorretos" |
| 403 | "Usuário desativado. Fale com a secretaria." |
| 429 | "Muitas tentativas de login. Aguarde 15 minutos e tente novamente." |

A sessão dura 8 horas sem uso e é renovada a cada requisição.

### 6.3 Logout

```ts
await api.post("/api/auth/logout"); // sempre 204
api.limparSessao();
irParaLogin();
```

### 6.4 Por que o CSRF existe

Front e API ficam em subdomínios diferentes, então o cookie usa `SameSite=None`, que não protege contra outro site disparar ações em nome do usuário. Por isso o painel precisa mandar `X-CSRF-Token` em toda alteração. O token chega:

- no cabeçalho `X-CSRF-Token` da resposta do login;
- no cabeçalho `X-CSRF-Token` de qualquer `GET` autenticado (inclusive `/api/auth/me`);
- no corpo de `GET /api/auth/csrf` → `{ "csrf_token": "..." }`.

Com o cliente da seção 2, você não precisa fazer nada disso à mão.

## 7. Tela de cursos

### 7.1 Listar

```ts
const { data, meta } = await api.get<Pagina<CursoAdmin>>("/api/admin/cursos", {
  busca: "robotica",   // nome, ignora acentos e maiúsculas
  status: "aberto",    // aberto | lotado | encerrado
  page: 1,
  pageSize: 20,        // máx. 100
  sort: "nome:asc",    // nome | status | criado_em | inscritos  +  :asc | :desc
});
// meta = { page, pageSize, total } → total de páginas = Math.ceil(total / pageSize)
```

Cada item já traz `inscritos` e `vagas_restantes`, prontos para a coluna "8/20".

### 7.2 Ver um curso

`GET /api/admin/cursos/:id` devolve o mesmo objeto, mais `criado_por` e `atualizado_por` (`{ id, nome }` ou `null`), para exibir "Criado por Ana · editado por Bruno".

### 7.3 Criar

```ts
const curso = await api.post<CursoAdmin>("/api/admin/cursos", {
  nome: "Robótica Educacional",       // 3 a 120
  descricao: "Montagem de robôs",     // opcional, até 2.000
  dias_semana: "Terças e Quintas",    // obrigatório, texto livre
  horario_inicio: "14:00",            // HH:mm
  horario_fim: "15:30",               // depois do início
  carga_horaria: 40,                  // opcional, horas
  local: "Laboratório, Bloco B",      // obrigatório, até 160
  vagas: 20,                          // opcional; vazio/null = sem limite
});
```

O `slug` (usado nos links) é gerado pela API e o curso já nasce `aberto`. Mostre o link de divulgação depois de criar: `https://cursos.colegiomercurio.com.br/?curso=${curso.slug}`.

### 7.4 Editar

`PATCH /api/admin/cursos/:id` com **só os campos alterados**. Atenção a três comportamentos:

- O `slug` **não muda** quando o nome muda, para não quebrar links já divulgados.
- Diminuir as vagas para menos que os inscritos ativos dá **409** ("O curso tem 8 inscrito(s) ativo(s)…").
- Aumentar as vagas de um curso `lotado` faz ele voltar para `aberto` sozinho. Use o `status` da resposta para atualizar a tela.

Para apagar o limite de vagas, envie `vagas: null`.

### 7.5 Botão de status (um clique)

```ts
await api.patch<CursoAdmin>(`/api/admin/cursos/${id}/status`, { status: "encerrado" });
```

Reabrir (`aberto`) um curso sem vagas sobrando dá **409**. Mostre a mensagem e sugira aumentar as vagas.

### 7.6 Excluir

```ts
if (confirm("Excluir este curso?")) await api.delete(`/api/admin/cursos/${id}`); // 204
```

Curso com qualquer inscrição, mesmo cancelada, dá **409**: *"Este curso tem inscritos e não pode ser excluído. Encerre o curso."* Ofereça o botão "Encerrar" no lugar.

## 8. Tela de inscrições

### 8.1 Listar

```ts
const { data, meta } = await api.get<Pagina<InscricaoItem>>("/api/admin/inscricoes", {
  busca: "maria",        // nome, sobrenome ou parte do telefone (ex.: "98765")
  curso_id: 1,
  status: "ativa",       // ativa | cancelada
  de: "2026-12-01",      // data da inscrição, no horário de Brasília
  ate: "2026-12-31",
  page: 1,
  pageSize: 20,
  sort: "criado_em:desc", // criado_em | nome | sobrenome | status | curso
});
```

Cada item traz `whatsapp_status`, que é o status do último envio: use um ícone (✓ enviado, ⏳ pendente, ⚠ falhou).

### 8.2 Pop-up de detalhe

`GET /api/admin/inscricoes/:id` devolve:

- todos os dados da inscrição, inclusive `consentimento_em` (prova do aceite LGPD);
- `curso`, com o curso completo;
- `envios_whatsapp`, o histórico do mais recente ao mais antigo, com `status`, `tentativas`, `erro`, `criado_em` e `enviado_em`;
- `atualizado_por` (`{ id, nome }` ou `null`).

Mostre `erro` dos envios que falharam: ajuda a secretaria a ver, por exemplo, que o número é inválido.

### 8.3 Editar e trocar de curso

`PATCH /api/admin/inscricoes/:id` aceita `nome`, `sobrenome`, `telefone` e `curso_id` (só os alterados).

Se o curso de destino estiver lotado, encerrado ou sem vaga, a API responde **409** com uma mensagem que termina em *"Para mover mesmo assim, envie forcar: true."* Fluxo sugerido:

```ts
async function trocarCurso(id: number, curso_id: number) {
  try {
    return await api.patch(`/api/admin/inscricoes/${id}`, { curso_id });
  } catch (e) {
    if (e instanceof ApiError && e.status === 409 && e.message.includes("forcar")) {
      if (confirm(`${e.message.split(". Para")[0]}. Mover mesmo assim?`)) {
        return api.patch(`/api/admin/inscricoes/${id}`, { curso_id, forcar: true });
      }
      return;
    }
    throw e;
  }
}
```

Mesmo com `forcar`, telefone repetido no curso de destino continua dando 409. A troca atualiza sozinha o status (aberto/lotado) dos dois cursos.

### 8.4 Cancelar

```ts
await api.patch(`/api/admin/inscricoes/${id}/cancelar`); // 200 com a inscrição
```

O cancelamento libera a vaga e, se o curso estava lotado, volta para aberto. Cancelar uma inscrição já cancelada dá 409.

### 8.5 Excluir (LGPD)

Apaga definitivamente a inscrição e o histórico de WhatsApp. **Peça confirmação explícita**, já que não há como desfazer:

```ts
if (confirm("Excluir definitivamente os dados desta inscrição? Esta ação não pode ser desfeita.")) {
  await api.delete(`/api/admin/inscricoes/${id}`); // 204
}
```

Para tirar alguém do curso, prefira **Cancelar**, que mantém o registro.

### 8.6 Reenviar WhatsApp

```ts
const envio = await api.post<Envio>(`/api/admin/inscricoes/${id}/reenviar-whatsapp`); // 202
```

| Status | Situação |
| --- | --- |
| 202 | Novo envio na fila (`status: "pendente"`); recarregue o detalhe depois de alguns segundos |
| 409 | Inscrição não está ativa |
| 429 | Menos de 5 min desde o último envio dessa inscrição |

## 9. Lista de presença e downloads

```
GET /api/admin/cursos/:id/lista-presenca?formato=pdf|xlsx|csv&incluir_telefone=true
```

O arquivo vem como download (`Content-Disposition: attachment; filename=lista-presenca-<slug>-<AAAA-MM-DD>.<ext>`). Como a rota exige cookie, baixe com `fetch` e salve o blob:

```ts
export async function baixar(path: string, query?: Record<string, string | boolean>) {
  const blob = await api.get<Blob>(path, query);
  // O nome do arquivo vem no cabeçalho; aqui uma versão simples:
  const ext = (query?.formato as string) ?? "pdf";
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: `arquivo.${ext}` });
  a.click();
  URL.revokeObjectURL(url);
}

baixar(`/api/admin/cursos/${id}/lista-presenca`, { formato: "pdf", incluir_telefone: false });
```

Para usar o nome exato do arquivo, leia `Content-Disposition` (a API expõe esse cabeçalho via CORS). Nesse caso, faça o `fetch` direto em vez de usar `api.get`.

O PDF sai em A4, com cabeçalho do colégio, só inscritos ativos em ordem alfabética, e coluna de assinatura. O CSV abre certo no Excel (UTF-8 com BOM, separador `;`).

## 10. Dashboard, métricas e relatório semanal

### 10.1 Dashboard (tela inicial)

```ts
const d = await api.get<Dashboard>("/api/admin/dashboard");
```

| Campo | Uso sugerido |
| --- | --- |
| `total_inscritos` | Card "Inscritos" (só ativas) |
| `inscritos_hoje` | Card "Hoje" |
| `cursos_por_status` | Cards ou badges: `{ aberto, lotado, encerrado }` |
| `por_curso` | Tabela/barras de ocupação: `inscritos` de `vagas` |
| `ultimas_inscricoes` | Lista "Últimas inscrições" (10) |
| `envios_com_falha` | Alerta: "X confirmações de WhatsApp falharam", com link para a lista de inscrições |

### 10.2 Métricas

```ts
const m = await api.get<Metricas>("/api/admin/metricas", { de: "2026-12-01", ate: "2026-12-07" });
// sem de/ate: últimos 7 dias (hoje incluído). Período máximo: 366 dias.
```

| Campo | Gráfico sugerido |
| --- | --- |
| `visitas`, `inscricoes`, `conversao` | Cards (`conversao` é % e vem `null` sem visitas → mostre "—") |
| `por_dia` | Linhas: visitas × inscrições por dia (todos os dias do período, com zeros) |
| `por_hora` | Barras 0–23 h: horário de pico |
| `por_curso` | Barras horizontais, já ordenadas do mais procurado |
| `por_origem` | Barras/pizza por canal (`nao_informada` = sem `?origem=`) |
| `lotacao` | Tabela "Tempo até lotar": `nome`, `lotou_em`, `tempo` (texto pronto, ex.: `"2 d 3 h 15 min"`) |

### 10.3 Relatório semanal

```ts
const r = await api.get<RelatorioSemanal>("/api/admin/relatorios/semanal", { semana: "2026-W50" });
// sem semana: semana anterior (segunda a domingo)
```

Traz o mesmo conteúdo das métricas, mais `semana` e `destaques`:

- `dia_pico`: `{ data, dia_semana, visitas, inscricoes }`
- `curso_mais_procurado`: `{ curso_id, nome, inscricoes }`
- `canal_principal`: `{ origem, visitas, inscricoes }`

Cada destaque pode vir `null` numa semana sem movimento.

Para o PDF, use `formato: "pdf"` e baixe como na [seção 9](#9-lista-de-presença-e-downloads).

A semana segue o padrão ISO (`AAAA-Www`). Para montar o seletor a partir de uma data:

```ts
export function semanaIso(d: Date) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dia = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dia);
  const ano = t.getUTCFullYear();
  const semana = Math.ceil(((+t - Date.UTC(ano, 0, 1)) / 86400000 + 1) / 7);
  return `${ano}-W${String(semana).padStart(2, "0")}`;
}
```

## 11. Equipe e troca de senha

| Ação | Chamada | Observações |
| --- | --- | --- |
| Listar | `GET /api/admin/usuarios` | Sem paginação |
| Criar | `POST /api/admin/usuarios` `{ nome, email, senha }` | Senha com 10+ caracteres; e-mail repetido → 409 |
| Editar | `PATCH /api/admin/usuarios/:id` `{ nome?, email?, ativo? }` | Não dá para desativar a si mesmo nem o último ativo (409) |
| Trocar a própria senha | `PATCH /api/admin/usuarios/me/senha` `{ senha_atual, nova_senha }` | 204; senha atual errada → 400 em `fields.senha_atual` |

Algumas observações:

- Não existe exclusão de usuário: o botão deve ser **Desativar/Reativar** (`ativo: false/true`). O usuário desativado é deslogado na hora.
- Depois de trocar a senha, o usuário continua logado nesta aba, mas as outras sessões dele são encerradas.
- Esconda o botão "Desativar" na linha do próprio usuário logado (compare com o `id` de `/api/auth/me`).

## 12. Tipos TypeScript

```ts
export type StatusCurso = "aberto" | "lotado" | "encerrado";
export type StatusInscricao = "ativa" | "cancelada";
export type StatusEnvio = "pendente" | "enviado" | "falhou";
export type Origem = "whatsapp" | "instagram" | "cartaz" | "site" | "outro";

export interface Pagina<T> { data: T[]; meta: { page: number; pageSize: number; total: number } }
export interface Pessoa { id: number; nome: string }

export interface CursoPublico {
  id: number;
  nome: string;
  slug: string;
  descricao: string | null;
  dias_semana: string;
  horario_inicio: string; // "HH:mm"
  horario_fim: string;
  carga_horaria: number | null;
  local: string;
  vagas_restantes: number | null;
}

export interface Comprovante {
  id: number;
  nome: string;
  curso: Pick<CursoPublico, "nome" | "dias_semana" | "horario_inicio" | "horario_fim" | "local">;
  criado_em: string;
}

export interface CursoAdmin extends Omit<CursoPublico, "vagas_restantes"> {
  vagas: number | null;
  status: StatusCurso;
  inscritos: number;
  vagas_restantes: number | null;
  criado_em: string;
  atualizado_em: string;
  criado_por?: Pessoa | null;    // só no detalhe
  atualizado_por?: Pessoa | null;
}

export interface Envio {
  id: number;
  status: StatusEnvio;
  tentativas: number;
  erro: string | null;
  subscriber_id: string | null;
  criado_em: string;
  enviado_em: string | null;
  proxima_tentativa_em: string | null;
}

export interface InscricaoItem {
  id: number;
  nome: string;
  sobrenome: string;
  telefone: string;
  curso: Pessoa;
  status: StatusInscricao;
  origem: Origem | null;
  criado_em: string;
  whatsapp_status: StatusEnvio | null;
}

export interface InscricaoDetalhe extends Omit<InscricaoItem, "curso" | "whatsapp_status"> {
  consentimento_lgpd: boolean;
  consentimento_em: string;
  atualizado_em: string;
  atualizado_por: Pessoa | null;
  curso: CursoAdmin;
  envios_whatsapp: Envio[];
}

export interface UsuarioSessao { id: number; nome: string; email: string }
export interface Usuario extends UsuarioSessao { ativo: boolean; ultimo_login_em: string | null }

export interface Dashboard {
  total_inscritos: number;
  inscritos_hoje: number;
  cursos_por_status: Record<StatusCurso, number>;
  por_curso: { id: number; nome: string; status: StatusCurso; inscritos: number; vagas: number | null; vagas_restantes: number | null }[];
  ultimas_inscricoes: { id: number; nome: string; sobrenome: string; status: StatusInscricao; curso: Pessoa; criado_em: string }[];
  envios_com_falha: number;
}

export interface Metricas {
  periodo: { de: string; ate: string };
  visitas: number;
  sessoes_com_visita: number;
  inscricoes: number;
  conversao: number | null;
  por_dia: { data: string; visitas: number; inscricoes: number }[];
  por_hora: { hora: number; inscricoes: number }[];
  por_curso: { curso_id: number | null; nome: string; inscricoes: number }[];
  por_origem: { origem: Origem | "nao_informada"; visitas: number; inscricoes: number }[];
  lotacao: { curso_id: number; nome: string; abriu_em: string | null; lotou_em: string; tempo_segundos: number | null; tempo: string | null }[];
}

export interface RelatorioSemanal extends Metricas {
  semana: string; // "2026-W50"
  destaques: {
    dia_pico: { data: string; dia_semana: string; visitas: number; inscricoes: number } | null;
    curso_mais_procurado: { curso_id: number | null; nome: string; inscricoes: number } | null;
    canal_principal: { origem: string; visitas: number; inscricoes: number } | null;
  };
}
```
