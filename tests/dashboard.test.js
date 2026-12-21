import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { iniciarContexto, clienteLogado, criarCursoDireto } from "./helpers/contexto.js";

let ctx;
let admin;
before(async () => {
    ctx = await iniciarContexto();
    admin = await clienteLogado(ctx);
});
after(async () => { await ctx?.parar(); });

async function inscricao(cursoId, telefone, { status = "ativa", criado = "now()" } = {}) {
    const { rows: [i] } = await ctx.pool.query(
        `INSERT INTO inscricoes (curso_id, nome, sobrenome, telefone, consentimento_lgpd, status, criado_em)
         VALUES ($1, 'Nome', 'Sobrenome', $2, true, $3, ${criado}) RETURNING id`,
        [cursoId, telefone, status],
    );
    return i.id;
}

test("GET /api/admin/dashboard", async () => {
    const a = await criarCursoDireto(ctx.pool, { nome: "A", vagas: 3 });
    const b = await criarCursoDireto(ctx.pool, { nome: "B", status: "lotado", vagas: 1 });
    await criarCursoDireto(ctx.pool, { nome: "C", status: "encerrado" });

    await inscricao(a.id, "5511900000001");
    await inscricao(a.id, "5511900000002", { criado: "now() - interval '3 days'" });
    await inscricao(a.id, "5511900000003", { status: "cancelada" });
    const comFalha = await inscricao(b.id, "5511900000004");
    const resolvida = await inscricao(a.id, "5511900000005", { criado: "now() - interval '2 days'" });

    await ctx.pool.query("INSERT INTO envios_whatsapp (inscricao_id, status, criado_em) VALUES ($1, 'falhou', now())", [comFalha]);
    await ctx.pool.query("INSERT INTO envios_whatsapp (inscricao_id, status, criado_em) VALUES ($1, 'falhou', now() - interval '1 hour')", [resolvida]);
    await ctx.pool.query("INSERT INTO envios_whatsapp (inscricao_id, status, criado_em) VALUES ($1, 'enviado', now())", [resolvida]);

    const res = await admin.cliente.get("/api/admin/dashboard");
    assert.equal(res.status, 200);
    const d = res.body;
    assert.equal(d.total_inscritos, 4);
    assert.equal(d.inscritos_hoje, 2);
    assert.deepEqual(d.cursos_por_status, { aberto: 1, lotado: 1, encerrado: 1 });
    assert.deepEqual(d.por_curso.find((c) => c.nome === "A"),
        { id: a.id, nome: "A", status: "aberto", inscritos: 3, vagas: 3, vagas_restantes: 0 });
    assert.equal(d.ultimas_inscricoes.length, 5);
    assert.equal(d.ultimas_inscricoes.at(-1).curso.nome, "A");
    assert.equal(d.envios_com_falha, 1);
});
