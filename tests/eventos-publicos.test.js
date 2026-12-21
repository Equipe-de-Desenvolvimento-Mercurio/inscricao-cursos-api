import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { iniciarContexto, criarCursoDireto } from "./helpers/contexto.js";

let ctx;
before(async () => { ctx = await iniciarContexto(); });
after(async () => { await ctx?.parar(); });

async function eventos() {
    const { rows } = await ctx.pool.query("SELECT tipo, curso_id, origem, sessao FROM eventos_pagina ORDER BY id");
    return rows;
}

test("POST /api/public/eventos grava visita e ignora repetição da sessão em 30 min", async () => {
    const curso = await criarCursoDireto(ctx.pool);
    const cliente = ctx.cliente();

    const r1 = await cliente.post("/api/public/eventos", { tipo: "visita", curso_id: curso.id, origem: "Instagram", sessao: "abc" });
    assert.equal(r1.status, 204);
    assert.equal(r1.body.length, 0);

    const r2 = await cliente.post("/api/public/eventos", { tipo: "visita", sessao: "abc" });
    assert.equal(r2.status, 204);

    assert.deepEqual(await eventos(), [{ tipo: "visita", curso_id: curso.id, origem: "instagram", sessao: "abc" }]);

    // Mesma sessão depois de 30 min conta de novo.
    await ctx.pool.query("UPDATE eventos_pagina SET criado_em = now() - interval '31 minutes'");
    await cliente.post("/api/public/eventos", { tipo: "visita", sessao: "abc", origem: "link-estranho" });
    const lista = await eventos();
    assert.equal(lista.length, 2);
    assert.equal(lista[1].origem, "outro");
});

test("POST /api/public/eventos valida tipo e sessão; curso inexistente vira null", async () => {
    const cliente = ctx.cliente();
    const semSessao = await cliente.post("/api/public/eventos", { tipo: "visita" });
    assert.equal(semSessao.status, 400);
    assert.equal(semSessao.body.error.code, "VALIDATION_ERROR");
    assert.ok(semSessao.body.error.fields.sessao);

    const tipoErrado = await cliente.post("/api/public/eventos", { tipo: "inscricao", sessao: "x" });
    assert.equal(tipoErrado.status, 400);
    assert.ok(tipoErrado.body.error.fields.tipo);

    const r = await cliente.post("/api/public/eventos", { tipo: "visita", curso_id: 99999, sessao: "nova" });
    assert.equal(r.status, 204);
    const ultimo = (await eventos()).at(-1);
    assert.equal(ultimo.curso_id, null);
});
