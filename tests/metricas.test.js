import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { iniciarContexto, clienteLogado, criarCursoDireto } from "./helpers/contexto.js";

let ctx;
let admin;
let x;
let y;

before(async () => {
    ctx = await iniciarContexto();
    admin = await clienteLogado(ctx);
    x = await criarCursoDireto(ctx.pool, { nome: "Xadrez" });
    y = await criarCursoDireto(ctx.pool, { nome: "Yoga" });

    const ev = (tipo, quando, curso, origem, sessao) => ctx.pool.query(
        "INSERT INTO eventos_pagina (tipo, criado_em, curso_id, origem, sessao) VALUES ($1, $2, $3, $4, $5)",
        [tipo, quando, curso, origem, sessao],
    );
    // Semana 2026-W50: 07/12 (seg) a 13/12 (dom), horário de Brasília (-03:00).
    await ev("visita", "2026-12-08T10:00:00-03:00", x.id, "instagram", "s1");
    await ev("visita", "2026-12-08T11:00:00-03:00", null, "whatsapp", "s2");
    await ev("visita", "2026-12-10T23:30:00-03:00", null, null, "s3"); // 11/12 em UTC
    await ev("inscricao", "2026-12-08T10:05:00-03:00", x.id, "instagram", "s1");
    await ev("inscricao", "2026-12-10T09:00:00-03:00", x.id, "whatsapp", "s2");
    await ev("inscricao", "2026-12-10T23:40:00-03:00", y.id, "whatsapp", "s3");
    // Fora da semana.
    await ev("visita", "2026-12-06T23:59:00-03:00", null, "site", "fora1");
    await ev("inscricao", "2026-12-14T00:30:00-03:00", y.id, "site", "fora2");

    await ctx.pool.query(
        `INSERT INTO cursos_status_historico (curso_id, status, criado_em) VALUES
         ($1, 'aberto', '2026-12-01T10:00:00-03:00'), ($1, 'lotado', '2026-12-09T12:30:00-03:00')`,
        [x.id],
    );
});
after(async () => { await ctx?.parar(); });

test("GET /api/admin/metricas calcula totais, conversão e quebras no fuso de São Paulo", async () => {
    const res = await admin.cliente.get("/api/admin/metricas?de=2026-12-07&ate=2026-12-13");
    assert.equal(res.status, 200);
    const m = res.body;
    assert.deepEqual(m.periodo, { de: "2026-12-07", ate: "2026-12-13" });
    assert.equal(m.visitas, 3);
    assert.equal(m.sessoes_com_visita, 3);
    assert.equal(m.inscricoes, 3);
    assert.equal(m.conversao, 100);

    assert.equal(m.por_dia.length, 7);
    assert.deepEqual(m.por_dia.find((d) => d.data === "2026-12-08"), { data: "2026-12-08", visitas: 2, inscricoes: 1 });
    assert.deepEqual(m.por_dia.find((d) => d.data === "2026-12-10"), { data: "2026-12-10", visitas: 1, inscricoes: 2 });
    assert.equal(m.por_dia.find((d) => d.data === "2026-12-11").visitas, 0);

    assert.equal(m.por_hora.length, 24);
    assert.equal(m.por_hora[23].inscricoes, 1);
    assert.equal(m.por_hora[10].inscricoes, 1);
    assert.equal(m.por_hora[9].inscricoes, 1);

    assert.deepEqual(m.por_curso, [
        { curso_id: x.id, nome: "Xadrez", inscricoes: 2 },
        { curso_id: y.id, nome: "Yoga", inscricoes: 1 },
    ]);
    assert.deepEqual(m.por_origem, [
        { origem: "whatsapp", visitas: 1, inscricoes: 2 },
        { origem: "instagram", visitas: 1, inscricoes: 1 },
        { origem: "nao_informada", visitas: 1, inscricoes: 0 },
    ]);

    assert.equal(m.lotacao.length, 1);
    assert.equal(m.lotacao[0].nome, "Xadrez");
    assert.equal(m.lotacao[0].tempo, "8 d 2 h 30 min");
});

test("GET /api/admin/metricas: padrão de 7 dias e validação", async () => {
    const padrao = await admin.cliente.get("/api/admin/metricas");
    assert.equal(padrao.status, 200);
    assert.equal(padrao.body.por_dia.length, 7);
    assert.equal(padrao.body.conversao, null);

    assert.equal((await admin.cliente.get("/api/admin/metricas?de=2026-12-10&ate=2026-12-01")).status, 400);
    assert.equal((await admin.cliente.get("/api/admin/metricas?de=2026-02-30")).status, 400);
});

test("GET /api/admin/relatorios/semanal em JSON traz destaques", async () => {
    const res = await admin.cliente.get("/api/admin/relatorios/semanal?semana=2026-W50");
    assert.equal(res.status, 200);
    assert.equal(res.body.semana, "2026-W50");
    assert.deepEqual(res.body.periodo, { de: "2026-12-07", ate: "2026-12-13" });
    assert.equal(res.body.inscricoes, 3);
    assert.deepEqual(res.body.destaques.dia_pico, { data: "2026-12-10", visitas: 1, inscricoes: 2, dia_semana: "quinta" });
    assert.equal(res.body.destaques.curso_mais_procurado.nome, "Xadrez");
    assert.equal(res.body.destaques.canal_principal.origem, "whatsapp");

    assert.equal((await admin.cliente.get("/api/admin/relatorios/semanal?semana=2026-51")).status, 400);
    assert.equal((await admin.cliente.get("/api/admin/relatorios/semanal?semana=2025-W53")).status, 400);

    const padrao = await admin.cliente.get("/api/admin/relatorios/semanal");
    assert.equal(padrao.status, 200);
    assert.match(padrao.body.semana, /^\d{4}-W\d{2}$/);
});

test("GET /api/admin/relatorios/semanal em PDF", async () => {
    const res = await admin.cliente.get("/api/admin/relatorios/semanal?semana=2026-W50&formato=pdf");
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "application/pdf");
    assert.match(res.headers.get("content-disposition"), /relatorio-semanal-2026-W50\.pdf/);
    assert.equal(res.body.subarray(0, 5).toString(), "%PDF-");
    if (process.env.SALVAR_PDF) fs.writeFileSync(process.env.SALVAR_PDF, res.body);
});
