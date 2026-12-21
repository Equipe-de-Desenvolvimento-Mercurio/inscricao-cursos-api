import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { iniciarContexto, clienteLogado, criarCursoDireto } from "./helpers/contexto.js";

let ctx;
let admin;
before(async () => {
    ctx = await iniciarContexto({ LIMITE_INSCRICOES_POR_IP: "1000" });
    admin = await clienteLogado(ctx, { nome: "Rita" });
});
after(async () => { await ctx?.parar(); });

let seq = 0;
async function inscrever(curso, extra = {}) {
    seq++;
    const res = await ctx.cliente().post("/api/public/inscricoes", {
        curso_id: curso.id, nome: "João", sobrenome: "Araújo", telefone: `1198000${String(seq).padStart(4, "0")}`,
        consentimento_lgpd: true, captcha_token: "t", origem: "site", ...extra,
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.id;
}
const statusCurso = async (id) => (await ctx.pool.query("SELECT status FROM cursos WHERE id = $1", [id])).rows[0].status;

test("GET lista com busca por nome sem acento e por telefone, filtros e último status do WhatsApp", async () => {
    const curso = await criarCursoDireto(ctx.pool, { nome: "Pintura" });
    const id1 = await inscrever(curso, { nome: "Mônica", telefone: "11 95555-1234" });
    await inscrever(curso, { nome: "Pedro" });

    const porNome = await admin.cliente.get("/api/admin/inscricoes?busca=monica");
    assert.equal(porNome.body.meta.total, 1);
    const item = porNome.body.data[0];
    assert.deepEqual(item.curso, { id: curso.id, nome: "Pintura" });
    assert.equal(item.telefone, "5511955551234");
    assert.equal(item.whatsapp_status, "pendente");
    assert.equal(item.origem, "site");

    const porTelefone = await admin.cliente.get("/api/admin/inscricoes?busca=95555-12");
    assert.equal(porTelefone.body.data[0].id, id1);

    const porCurso = await admin.cliente.get(`/api/admin/inscricoes?curso_id=${curso.id}&sort=nome:asc`);
    assert.deepEqual(porCurso.body.data.map((i) => i.nome), ["Mônica", "Pedro"]);

    const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const periodo = await admin.cliente.get(`/api/admin/inscricoes?de=${hoje}&ate=${hoje}&curso_id=${curso.id}`);
    assert.equal(periodo.body.meta.total, 2);
    const ontem = await admin.cliente.get(`/api/admin/inscricoes?ate=2020-01-01&curso_id=${curso.id}`);
    assert.equal(ontem.body.meta.total, 0);

    // Padrão: mais recentes primeiro.
    const padrao = await admin.cliente.get(`/api/admin/inscricoes?curso_id=${curso.id}`);
    assert.equal(padrao.body.data[0].nome, "Pedro");

    assert.equal((await admin.cliente.get("/api/admin/inscricoes?de=31-12-2026")).status, 400);
    assert.equal((await admin.cliente.get("/api/admin/inscricoes?status=apagada")).status, 400);
});

test("GET /:id traz curso completo e histórico de envios", async () => {
    const curso = await criarCursoDireto(ctx.pool, { nome: "Canto", vagas: 5 });
    const id = await inscrever(curso);
    const res = await admin.cliente.get(`/api/admin/inscricoes/${id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.curso.nome, "Canto");
    assert.equal(res.body.curso.vagas_restantes, 4);
    assert.equal(res.body.envios_whatsapp.length, 1);
    assert.equal(res.body.envios_whatsapp[0].status, "pendente");
    assert.equal(res.body.consentimento_lgpd, true);
    assert.equal(res.body.atualizado_por, null);
    assert.equal((await admin.cliente.get("/api/admin/inscricoes/999999")).status, 404);
});

test("PATCH edita dados, normaliza telefone e grava quem editou", async () => {
    const curso = await criarCursoDireto(ctx.pool);
    const id = await inscrever(curso);
    const res = await admin.cliente.patch(`/api/admin/inscricoes/${id}`, { nome: "Joana", telefone: "(31) 99999-8888" });
    assert.equal(res.status, 200);
    assert.equal(res.body.nome, "Joana");
    assert.equal(res.body.telefone, "5531999998888");
    assert.deepEqual(res.body.atualizado_por, { id: admin.usuario.id, nome: "Rita" });

    assert.equal((await admin.cliente.patch(`/api/admin/inscricoes/${id}`, { telefone: "123" })).status, 400);
    assert.equal((await admin.cliente.patch(`/api/admin/inscricoes/${id}`, {})).status, 400);
});

test("PATCH troca de curso: libera a origem, lota o destino, respeita duplicidade e forcar", async () => {
    const origem = await criarCursoDireto(ctx.pool, { nome: "Origem", vagas: 1 });
    const destino = await criarCursoDireto(ctx.pool, { nome: "Destino", vagas: 1 });
    const id = await inscrever(origem, { telefone: "11 97000-0001" });
    assert.equal(await statusCurso(origem.id), "lotado");

    const movida = await admin.cliente.patch(`/api/admin/inscricoes/${id}`, { curso_id: destino.id });
    assert.equal(movida.status, 200);
    assert.equal(movida.body.curso.id, destino.id);
    assert.equal(await statusCurso(origem.id), "aberto");
    assert.equal(await statusCurso(destino.id), "lotado");

    // Destino lotado: só com forcar.
    const outra = await inscrever(origem, { telefone: "11 97000-0002" });
    const semForcar = await admin.cliente.patch(`/api/admin/inscricoes/${outra}`, { curso_id: destino.id });
    assert.equal(semForcar.status, 409);
    assert.match(semForcar.body.error.message, /forcar/);
    const comForcar = await admin.cliente.patch(`/api/admin/inscricoes/${outra}`, { curso_id: destino.id, forcar: true });
    assert.equal(comForcar.status, 200);
    assert.equal(await statusCurso(origem.id), "aberto");

    // Mesmo telefone já ativo no destino.
    const terceira = await inscrever(origem, { telefone: "11 97000-0001" });
    const duplicada = await admin.cliente.patch(`/api/admin/inscricoes/${terceira}`, { curso_id: destino.id, forcar: true });
    assert.equal(duplicada.status, 409);

    // Curso encerrado também exige forcar.
    const encerrado = await criarCursoDireto(ctx.pool, { status: "encerrado" });
    assert.equal((await admin.cliente.patch(`/api/admin/inscricoes/${terceira}`, { curso_id: encerrado.id })).status, 409);
    assert.equal((await admin.cliente.patch(`/api/admin/inscricoes/${terceira}`, { curso_id: 999999 })).status, 400);
});

test("PATCH /:id/cancelar libera a vaga e reabre curso lotado; cancelar de novo → 409", async () => {
    const curso = await criarCursoDireto(ctx.pool, { vagas: 1 });
    const id = await inscrever(curso);
    assert.equal(await statusCurso(curso.id), "lotado");

    const res = await admin.cliente.patch(`/api/admin/inscricoes/${id}/cancelar`);
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "cancelada");
    assert.equal(await statusCurso(curso.id), "aberto");

    assert.equal((await admin.cliente.patch(`/api/admin/inscricoes/${id}/cancelar`)).status, 409);
});

test("DELETE apaga a inscrição e os envios; 404 depois", async () => {
    const curso = await criarCursoDireto(ctx.pool, { vagas: 1 });
    const id = await inscrever(curso);
    assert.equal((await admin.cliente.delete(`/api/admin/inscricoes/${id}`)).status, 204);
    const envios = await ctx.pool.query("SELECT 1 FROM envios_whatsapp WHERE inscricao_id = $1", [id]);
    assert.equal(envios.rowCount, 0);
    assert.equal(await statusCurso(curso.id), "aberto");
    assert.equal((await admin.cliente.delete(`/api/admin/inscricoes/${id}`)).status, 404);
});

test("POST /:id/reenviar-whatsapp: 202, limite de 5 min (429) e só para ativa (409)", async () => {
    const curso = await criarCursoDireto(ctx.pool);
    const id = await inscrever(curso);

    // O envio da inscrição acabou de ser criado: precisa esperar.
    assert.equal((await admin.cliente.post(`/api/admin/inscricoes/${id}/reenviar-whatsapp`)).status, 429);

    await ctx.pool.query("UPDATE envios_whatsapp SET criado_em = now() - interval '6 minutes' WHERE inscricao_id = $1", [id]);
    const res = await admin.cliente.post(`/api/admin/inscricoes/${id}/reenviar-whatsapp`);
    assert.equal(res.status, 202);
    assert.equal(res.body.status, "pendente");
    assert.equal(res.body.tentativas, 0);

    const repetido = await admin.cliente.post(`/api/admin/inscricoes/${id}/reenviar-whatsapp`);
    assert.equal(repetido.status, 429);
    assert.equal(repetido.body.error.code, "RATE_LIMITED");

    await admin.cliente.patch(`/api/admin/inscricoes/${id}/cancelar`);
    assert.equal((await admin.cliente.post(`/api/admin/inscricoes/${id}/reenviar-whatsapp`)).status, 409);
});
