import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { iniciarContexto, clienteLogado } from "./helpers/contexto.js";

let ctx;
let admin;
before(async () => {
    ctx = await iniciarContexto();
    admin = await clienteLogado(ctx, { nome: "Carla Secretaria" });
});
after(async () => { await ctx?.parar(); });

const cursoBase = {
    nome: "Robótica Educacional",
    descricao: "Montagem e programação de robôs",
    dias_semana: "Terças e Quintas",
    horario_inicio: "14:00",
    horario_fim: "15:30",
    carga_horaria: 40,
    local: "Laboratório de Tecnologia, Bloco B",
    vagas: 2,
};

async function inscreverDireto(cursoId, telefone) {
    await ctx.pool.query(
        `INSERT INTO inscricoes (curso_id, nome, sobrenome, telefone, consentimento_lgpd)
         VALUES ($1, 'Aluno', 'Teste', $2, true)`,
        [cursoId, telefone],
    );
}

test("POST cria curso aberto com slug sem acento e sufixo quando repetido", async () => {
    const r1 = await admin.cliente.post("/api/admin/cursos", cursoBase);
    assert.equal(r1.status, 201);
    assert.equal(r1.body.slug, "robotica-educacional");
    assert.equal(r1.body.status, "aberto");
    assert.equal(r1.body.inscritos, 0);
    assert.equal(r1.body.vagas_restantes, 2);
    assert.deepEqual(r1.body.criado_por, { id: admin.usuario.id, nome: "Carla Secretaria" });

    const r2 = await admin.cliente.post("/api/admin/cursos", { ...cursoBase, vagas: "" });
    assert.equal(r2.body.slug, "robotica-educacional-2");
    assert.equal(r2.body.vagas, null);
    assert.equal(r2.body.vagas_restantes, null);
});

test("POST valida campos, inclusive horário de fim depois do início", async () => {
    const res = await admin.cliente.post("/api/admin/cursos", {
        nome: "AB", horario_inicio: "15:00", horario_fim: "14:00", vagas: 0, carga_horaria: -1,
    });
    assert.equal(res.status, 400);
    const campos = Object.keys(res.body.error.fields).sort();
    assert.deepEqual(campos, ["carga_horaria", "dias_semana", "local", "nome", "vagas"]);

    const horario = await admin.cliente.post("/api/admin/cursos", { ...cursoBase, horario_inicio: "15:00", horario_fim: "14:00" });
    assert.equal(horario.status, 400);
    assert.ok(horario.body.error.fields.horario_fim);
});

test("GET lista paginada com busca sem acento, filtro e ordenação", async () => {
    await admin.cliente.post("/api/admin/cursos", { ...cursoBase, nome: "Xadrez Avançado", vagas: null });
    const { body } = await admin.cliente.get("/api/admin/cursos?busca=ROBOTICA&pageSize=1&sort=criado_em:desc");
    assert.deepEqual(body.meta, { page: 1, pageSize: 1, total: 2 });
    assert.equal(body.data[0].slug, "robotica-educacional-2");

    const ordenados = await admin.cliente.get("/api/admin/cursos?sort=nome:desc");
    assert.equal(ordenados.body.data[0].nome, "Xadrez Avançado");

    const filtrados = await admin.cliente.get("/api/admin/cursos?status=encerrado");
    assert.equal(filtrados.body.meta.total, 0);

    const invalido = await admin.cliente.get("/api/admin/cursos?sort=senha:asc");
    assert.equal(invalido.status, 400);

    const limite = await admin.cliente.get("/api/admin/cursos?pageSize=500");
    assert.equal(limite.body.meta.pageSize, 100);
});

test("GET /:id traz quem criou e editou; 404 se não existe", async () => {
    const lista = await admin.cliente.get("/api/admin/cursos?busca=xadrez");
    const id = lista.body.data[0].id;
    const res = await admin.cliente.get(`/api/admin/cursos/${id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.atualizado_por.nome, "Carla Secretaria");
    assert.equal((await admin.cliente.get("/api/admin/cursos/999999")).status, 404);
    assert.equal((await admin.cliente.get("/api/admin/cursos/abc")).status, 400);
});

test("PATCH edita parcialmente, mantém o slug e grava quem editou", async () => {
    const outro = await clienteLogado(ctx, { nome: "Bruno" });
    const criado = await admin.cliente.post("/api/admin/cursos", { ...cursoBase, nome: "Teatro" });
    const res = await outro.cliente.patch(`/api/admin/cursos/${criado.body.id}`, { nome: "Teatro Musical", horario_fim: "16:00" });
    assert.equal(res.status, 200);
    assert.equal(res.body.nome, "Teatro Musical");
    assert.equal(res.body.slug, "teatro");
    assert.equal(res.body.horario_fim, "16:00");
    assert.equal(res.body.atualizado_por.nome, "Bruno");
    assert.equal(res.body.criado_por.nome, "Carla Secretaria");

    const horario = await outro.cliente.patch(`/api/admin/cursos/${criado.body.id}`, { horario_inicio: "17:00" });
    assert.equal(horario.status, 400);
    assert.equal((await outro.cliente.patch(`/api/admin/cursos/${criado.body.id}`, {})).status, 400);
    assert.equal((await outro.cliente.patch("/api/admin/cursos/999999", { nome: "Nada" })).status, 404);
});

test("PATCH vagas: abaixo dos inscritos → 409; aumentar reabre curso lotado", async () => {
    const criado = await admin.cliente.post("/api/admin/cursos", { ...cursoBase, nome: "Dança", vagas: 2 });
    const id = criado.body.id;
    await inscreverDireto(id, "5511911110001");
    await inscreverDireto(id, "5511911110002");
    await ctx.pool.query("UPDATE cursos SET status = 'lotado' WHERE id = $1", [id]);

    const abaixo = await admin.cliente.patch(`/api/admin/cursos/${id}`, { vagas: 1 });
    assert.equal(abaixo.status, 409);

    const aumentou = await admin.cliente.patch(`/api/admin/cursos/${id}`, { vagas: 5 });
    assert.equal(aumentou.status, 200);
    assert.equal(aumentou.body.status, "aberto");
    assert.equal(aumentou.body.vagas_restantes, 3);
});

test("PATCH /:id/status: reabrir sem vaga → 409; encerrar e reabrir com vaga funciona", async () => {
    const criado = await admin.cliente.post("/api/admin/cursos", { ...cursoBase, nome: "Coral", vagas: 1 });
    const id = criado.body.id;

    const encerrado = await admin.cliente.patch(`/api/admin/cursos/${id}/status`, { status: "encerrado" });
    assert.equal(encerrado.body.status, "encerrado");
    const reaberto = await admin.cliente.patch(`/api/admin/cursos/${id}/status`, { status: "aberto" });
    assert.equal(reaberto.body.status, "aberto");

    await inscreverDireto(id, "5511922220001");
    await admin.cliente.patch(`/api/admin/cursos/${id}/status`, { status: "lotado" });
    const semVaga = await admin.cliente.patch(`/api/admin/cursos/${id}/status`, { status: "aberto" });
    assert.equal(semVaga.status, 409);

    const invalido = await admin.cliente.patch(`/api/admin/cursos/${id}/status`, { status: "fechado" });
    assert.equal(invalido.status, 400);
});

test("DELETE: com inscrição (até cancelada) → 409; sem inscrição → 204; inexistente → 404", async () => {
    const comInscrito = await admin.cliente.post("/api/admin/cursos", { ...cursoBase, nome: "Judô" });
    await inscreverDireto(comInscrito.body.id, "5511933330001");
    await ctx.pool.query("UPDATE inscricoes SET status = 'cancelada' WHERE curso_id = $1", [comInscrito.body.id]);
    const bloqueado = await admin.cliente.delete(`/api/admin/cursos/${comInscrito.body.id}`);
    assert.equal(bloqueado.status, 409);
    assert.equal(bloqueado.body.error.message, "Este curso tem inscritos e não pode ser excluído. Encerre o curso.");

    const vazio = await admin.cliente.post("/api/admin/cursos", { ...cursoBase, nome: "Origami" });
    assert.equal((await admin.cliente.delete(`/api/admin/cursos/${vazio.body.id}`)).status, 204);
    assert.equal((await admin.cliente.delete(`/api/admin/cursos/${vazio.body.id}`)).status, 404);
});
