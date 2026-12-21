import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { iniciarContexto, criarCursoDireto } from "./helpers/contexto.js";

let ctx;
before(async () => { ctx = await iniciarContexto({ LIMITE_INSCRICOES_POR_IP: "2" }); });
after(async () => { await ctx?.parar(); });

test("POST /api/public/inscricoes responde 429 acima do limite por IP", async () => {
    const curso = await criarCursoDireto(ctx.pool);
    const cliente = ctx.cliente();
    const corpo = (n) => ({
        curso_id: curso.id, nome: "Joao", sobrenome: "Lima", telefone: `1198765432${n}`,
        consentimento_lgpd: true, captcha_token: "t",
    });
    assert.equal((await cliente.post("/api/public/inscricoes", corpo(1))).status, 201);
    assert.equal((await cliente.post("/api/public/inscricoes", corpo(2))).status, 201);
    const bloqueada = await cliente.post("/api/public/inscricoes", corpo(3));
    assert.equal(bloqueada.status, 429);
    assert.equal(bloqueada.body.error.code, "RATE_LIMITED");
});
