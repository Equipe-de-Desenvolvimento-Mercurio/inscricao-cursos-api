import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { iniciarContexto, criarCursoDireto } from "./helpers/contexto.js";

let ctx;
before(async () => { ctx = await iniciarContexto({ LIMITE_INSCRICOES_POR_IP: "1000" }); });
after(async () => { await ctx?.parar(); });

let seq = 0;
function inscricao(cursoId, extra = {}) {
    seq++;
    return {
        curso_id: cursoId,
        nome: "  Maria  ",
        sobrenome: "Silva",
        telefone: `(11) 9${String(80000000 + seq).padStart(8, "0").slice(0, 4)}-${String(seq).padStart(4, "0")}`,
        consentimento_lgpd: true,
        origem: "whatsapp",
        captcha_token: "token-de-teste",
        sessao: "sessao-1",
        ...extra,
    };
}

test("cria inscrição, devolve comprovante sem telefone e grava evento e envio pendente", async () => {
    const curso = await criarCursoDireto(ctx.pool, { nome: "Robótica", vagas: 10 });
    const res = await ctx.cliente().post("/api/public/inscricoes", inscricao(curso.id, { telefone: "+55 (21) 98888-7777" }));

    assert.equal(res.status, 201);
    assert.equal(res.body.nome, "Maria");
    assert.equal(res.body.telefone, undefined);
    assert.deepEqual(res.body.curso, {
        nome: "Robótica", dias_semana: "Terças e Quintas", horario_inicio: "14:00", horario_fim: "15:30", local: "Laboratório",
    });
    assert.ok(res.body.criado_em);

    const { rows: [salva] } = await ctx.pool.query("SELECT * FROM inscricoes WHERE id = $1", [res.body.id]);
    assert.equal(salva.telefone, "5521988887777");
    assert.equal(salva.status, "ativa");
    assert.equal(salva.origem, "whatsapp");
    assert.ok(salva.consentimento_em);

    const eventos = await ctx.pool.query("SELECT tipo, curso_id, origem FROM eventos_pagina WHERE tipo = 'inscricao'");
    assert.deepEqual(eventos.rows, [{ tipo: "inscricao", curso_id: curso.id, origem: "whatsapp" }]);

    const envios = await ctx.pool.query("SELECT status, tentativas FROM envios_whatsapp WHERE inscricao_id = $1", [res.body.id]);
    assert.deepEqual(envios.rows, [{ status: "pendente", tentativas: 0 }]);
});

test("valida os campos com mensagens por campo", async () => {
    const res = await ctx.cliente().post("/api/public/inscricoes", {
        curso_id: "abc", nome: "A", telefone: "1133334444", consentimento_lgpd: false,
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "VALIDATION_ERROR");
    const campos = Object.keys(res.body.error.fields).sort();
    assert.deepEqual(campos, ["captcha_token", "consentimento_lgpd", "curso_id", "nome", "sobrenome", "telefone"]);
});

test("curso inexistente é erro de validação", async () => {
    const res = await ctx.cliente().post("/api/public/inscricoes", inscricao(999999));
    assert.equal(res.status, 400);
    assert.ok(res.body.error.fields.curso_id);
});

test("mesmo telefone no mesmo curso → 409; depois de cancelada pode de novo", async () => {
    const curso = await criarCursoDireto(ctx.pool);
    const dados = inscricao(curso.id, { telefone: "11 97777-6666" });
    const cliente = ctx.cliente();
    const primeira = await cliente.post("/api/public/inscricoes", dados);
    assert.equal(primeira.status, 201);

    const repetida = await cliente.post("/api/public/inscricoes", { ...dados, telefone: "5511977776666" });
    assert.equal(repetida.status, 409);
    assert.equal(repetida.body.error.code, "CONFLICT");
    assert.equal(repetida.body.error.message, "Você já está inscrito neste curso");

    await ctx.pool.query("UPDATE inscricoes SET status = 'cancelada' WHERE id = $1", [primeira.body.id]);
    const nova = await cliente.post("/api/public/inscricoes", dados);
    assert.equal(nova.status, 201);
});

test("ocupar a última vaga muda o curso para lotado; a seguinte recebe 409", async () => {
    const curso = await criarCursoDireto(ctx.pool, { vagas: 2 });
    const cliente = ctx.cliente();
    assert.equal((await cliente.post("/api/public/inscricoes", inscricao(curso.id))).status, 201);
    assert.equal((await cliente.post("/api/public/inscricoes", inscricao(curso.id))).status, 201);

    const { rows: [c] } = await ctx.pool.query("SELECT status FROM cursos WHERE id = $1", [curso.id]);
    assert.equal(c.status, "lotado");

    const recusada = await cliente.post("/api/public/inscricoes", inscricao(curso.id));
    assert.equal(recusada.status, 409);
    assert.match(recusada.body.error.message, /lotado/);
});

test("curso encerrado → 409", async () => {
    const curso = await criarCursoDireto(ctx.pool, { status: "encerrado" });
    const res = await ctx.cliente().post("/api/public/inscricoes", inscricao(curso.id));
    assert.equal(res.status, 409);
    assert.match(res.body.error.message, /encerradas/);
});

test("duas inscrições simultâneas na última vaga: só uma passa", async () => {
    const curso = await criarCursoDireto(ctx.pool, { vagas: 1 });
    const cliente = ctx.cliente();
    const respostas = await Promise.all([
        cliente.post("/api/public/inscricoes", inscricao(curso.id)),
        cliente.post("/api/public/inscricoes", inscricao(curso.id)),
    ]);
    assert.deepEqual(respostas.map((r) => r.status).sort(), [201, 409]);
    const { rows: [c] } = await ctx.pool.query(
        "SELECT status, (SELECT COUNT(*)::int FROM inscricoes WHERE curso_id = $1) AS total FROM cursos WHERE id = $1",
        [curso.id],
    );
    assert.deepEqual(c, { status: "lotado", total: 1 });
});

test("curso aberto mas já cheio (inconsistente) é corrigido para lotado", async () => {
    const curso = await criarCursoDireto(ctx.pool, { vagas: 1 });
    await ctx.pool.query(
        `INSERT INTO inscricoes (curso_id, nome, sobrenome, telefone, consentimento_lgpd)
         VALUES ($1, 'Ana', 'Souza', '5511900000001', true)`,
        [curso.id],
    );
    const res = await ctx.cliente().post("/api/public/inscricoes", inscricao(curso.id));
    assert.equal(res.status, 409);
    const { rows: [c] } = await ctx.pool.query("SELECT status FROM cursos WHERE id = $1", [curso.id]);
    assert.equal(c.status, "lotado");
});
