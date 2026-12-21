// Teste de ponta a ponta do WhatsApp: faz uma inscrição pública numa API rodando
// e acompanha o envio até o Bot Conversa aceitar (ou falhar).
// A confirmação final é humana: a mensagem precisa chegar no celular informado,
// de preferência um número que nunca falou com o colégio.
//
// Uso:
//   npm run e2e:whatsapp -- --curso=robotica-educacional --telefone="(11) 98765-4321" \
//     --email=secretaria@colegio.com.br --senha="..." [--api=http://localhost:3000] \
//     [--captcha=<token>] [--limpar]
//
// --captcha: token real do widget; sem CAPTCHA_SECRET na API (fora de produção) qualquer valor passa.
// --limpar:  apaga a inscrição de teste no final (libera a vaga).
import { parseArgs } from "node:util";

const { values: a } = parseArgs({
    options: {
        api: { type: "string", default: "http://localhost:3000" },
        curso: { type: "string" },
        telefone: { type: "string" },
        nome: { type: "string", default: "Teste" },
        sobrenome: { type: "string", default: "Ponta a Ponta" },
        email: { type: "string" },
        senha: { type: "string" },
        captcha: { type: "string", default: "e2e" },
        espera: { type: "string", default: "180" },
        limpar: { type: "boolean", default: false },
    },
});

function falhar(msg) {
    console.error(`✖ ${msg}`);
    process.exit(1);
}

for (const obrigatorio of ["curso", "telefone", "email", "senha"]) {
    if (!a[obrigatorio]) falhar(`Informe --${obrigatorio}`);
}

let cookie = "";
let csrf = "";
async function chamar(metodo, caminho, corpo) {
    const res = await fetch(a.api + caminho, {
        method: metodo,
        headers: {
            ...(corpo ? { "Content-Type": "application/json" } : {}),
            ...(cookie ? { Cookie: cookie } : {}),
            ...(csrf ? { "X-CSRF-Token": csrf } : {}),
        },
        body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";")[0];
    if (res.headers.get("x-csrf-token")) csrf = res.headers.get("x-csrf-token");
    const texto = await res.text();
    return { status: res.status, body: texto ? JSON.parse(texto) : null };
}

console.log(`→ Curso ${a.curso}`);
const curso = await chamar("GET", `/api/public/cursos/${encodeURIComponent(a.curso)}`);
if (curso.status !== 200) falhar(`Curso não encontrado (${curso.status})`);
if (curso.body.status !== "aberto") falhar(`Curso está ${curso.body.status}`);

console.log("→ Inscrição pública");
const inscricao = await chamar("POST", "/api/public/inscricoes", {
    curso_id: curso.body.id,
    nome: a.nome,
    sobrenome: a.sobrenome,
    telefone: a.telefone,
    consentimento_lgpd: true,
    origem: "outro",
    captcha_token: a.captcha,
    sessao: `e2e-${Date.now()}`,
});
if (inscricao.status !== 201) falhar(`Inscrição recusada (${inscricao.status}): ${JSON.stringify(inscricao.body)}`);
const id = inscricao.body.id;
console.log(`  inscrição #${id} criada`);

console.log("→ Login da equipe");
const login = await chamar("POST", "/api/auth/login", { email: a.email, senha: a.senha });
if (login.status !== 200) falhar(`Login falhou (${login.status})`);

console.log("→ Acompanhando o envio (o worker precisa estar ligado na API)");
const limite = Date.now() + Number(a.espera) * 1000;
let envio;
while (Date.now() < limite) {
    const detalhe = await chamar("GET", `/api/admin/inscricoes/${id}`);
    envio = detalhe.body?.envios_whatsapp?.[0];
    if (envio && envio.status !== "pendente") break;
    process.stdout.write(`  pendente (tentativas: ${envio?.tentativas ?? 0})\r`);
    await new Promise((r) => setTimeout(r, 5000));
}
console.log("");

if (a.limpar) {
    const apagar = await chamar("DELETE", `/api/admin/inscricoes/${id}`);
    console.log(`→ Inscrição de teste apagada (${apagar.status})`);
}

if (!envio || envio.status === "pendente") {
    falhar(`O envio continua pendente depois de ${a.espera}s. Verifique BOTCONVERSA_* e WHATSAPP_WORKER na API.`);
}
if (envio.status === "falhou") falhar(`Envio falhou: ${envio.erro}`);

console.log(`✔ Bot Conversa aceitou o envio (subscriber ${envio.subscriber_id}).`);
console.log("  Agora confira no celular se a mensagem de confirmação chegou.");
