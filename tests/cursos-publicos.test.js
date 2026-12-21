import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { iniciarContexto, criarCursoDireto } from "./helpers/contexto.js";

let ctx;
before(async () => { ctx = await iniciarContexto(); });
after(async () => { await ctx?.parar(); });

test("GET /api/public/cursos lista vazia quando não há curso aberto", async () => {
    const res = await ctx.cliente().get("/api/public/cursos");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, []);
    assert.match(res.headers.get("cache-control"), /max-age=60/);
});

test("GET /api/public/cursos traz só abertos, por nome, com vagas_restantes", async () => {
    await criarCursoDireto(ctx.pool, { nome: "Xadrez", slug: "xadrez", vagas: 10 });
    await criarCursoDireto(ctx.pool, { nome: "Artes", slug: "artes" });
    await criarCursoDireto(ctx.pool, { nome: "Balé", slug: "bale", status: "encerrado" });

    const res = await ctx.cliente().get("/api/public/cursos");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.map((c) => c.nome), ["Artes", "Xadrez"]);
    const xadrez = res.body[1];
    assert.equal(xadrez.vagas_restantes, 10);
    assert.equal(xadrez.horario_inicio, "14:00");
    assert.equal(res.body[0].vagas_restantes, null);
    assert.equal(xadrez.status, undefined);
    assert.deepEqual(Object.keys(xadrez).sort(), [
        "carga_horaria", "descricao", "dias_semana", "horario_fim", "horario_inicio",
        "id", "local", "nome", "slug", "vagas_restantes",
    ]);
});

test("GET /api/public/cursos/:slug devolve status, inclusive de curso encerrado", async () => {
    const cliente = ctx.cliente();
    const aberto = await cliente.get("/api/public/cursos/xadrez");
    assert.equal(aberto.status, 200);
    assert.equal(aberto.body.status, "aberto");

    const encerrado = await cliente.get("/api/public/cursos/bale");
    assert.equal(encerrado.status, 200);
    assert.equal(encerrado.body.status, "encerrado");

    const inexistente = await cliente.get("/api/public/cursos/nao-existe");
    assert.equal(inexistente.status, 404);
    assert.equal(inexistente.body.error.code, "NOT_FOUND");
});
