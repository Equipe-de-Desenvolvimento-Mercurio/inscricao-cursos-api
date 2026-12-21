import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { iniciarContexto, criarCursoDireto } from "./helpers/contexto.js";
import { iniciarBotConversaFalso } from "./helpers/botconversa-falso.js";

let ctx;
let bot;
let worker;

before(async () => {
    bot = await iniciarBotConversaFalso();
    ctx = await iniciarContexto({
        BOTCONVERSA_BASE_URL: bot.url,
        BOTCONVERSA_API_KEY: "chave-teste",
        BOTCONVERSA_FLOW_ID: "777",
        BOTCONVERSA_FIELD_CURSO_NOME_ID: "11",
        BOTCONVERSA_FIELD_CURSO_LOCAL_ID: "15",
    });
    worker = await import("../Service/WhatsappWorker.js");
});
after(async () => {
    await ctx?.parar();
    await bot?.parar();
});
beforeEach(() => { bot.estado.chamadas.length = 0; });

async function inscrever(curso, telefone) {
    const res = await ctx.cliente().post("/api/public/inscricoes", {
        curso_id: curso.id, nome: "Lia", sobrenome: "Costa", telefone,
        consentimento_lgpd: true, captcha_token: "t",
    });
    assert.equal(res.status, 201);
    return res.body.id;
}

async function envioDa(inscricaoId) {
    const { rows } = await ctx.pool.query(
        "SELECT * FROM envios_whatsapp WHERE inscricao_id = $1 ORDER BY id DESC LIMIT 1",
        [inscricaoId],
    );
    return rows[0];
}

test("cria o contato, preenche campos, dispara o fluxo e marca enviado", async () => {
    const curso = await criarCursoDireto(ctx.pool, { nome: "Teatro", local: "Auditório" });
    const id = await inscrever(curso, "11 91234-5678");

    assert.equal(await worker.processarFila(), 1);
    const envio = await envioDa(id);
    assert.equal(envio.status, "enviado");
    assert.equal(envio.tentativas, 1);
    assert.equal(envio.subscriber_id, "1000");
    assert.ok(envio.enviado_em);

    const rotas = bot.estado.chamadas.map((c) => `${c.metodo} ${c.url}`);
    assert.deepEqual(rotas, [
        "GET /subscriber/get_by_phone/5511912345678/",
        "POST /subscriber/",
        "POST /subscriber/1000/custom_fields/11/",
        "POST /subscriber/1000/custom_fields/15/",
        "POST /subscriber/1000/send_flow/",
    ]);
    assert.ok(bot.estado.chamadas.every((c) => c.apiKey === "chave-teste"));
    assert.deepEqual(bot.estado.chamadas[1].corpo, { phone: "5511912345678", first_name: "Lia", last_name: "Costa" });
    assert.deepEqual(bot.estado.chamadas[2].corpo, { value: "Teatro" });
    assert.deepEqual(bot.estado.chamadas[4].corpo, { flow: 777 });
});

test("contato existente é reaproveitado", async () => {
    const curso = await criarCursoDireto(ctx.pool);
    await inscrever(curso, "11 91234-5678");
    await worker.processarFila();
    assert.ok(!bot.estado.chamadas.some((c) => c.url === "/subscriber/"));
});

test("falhas reagendam em 1, 5 e 15 min e depois marcam falhou", async () => {
    const curso = await criarCursoDireto(ctx.pool);
    const id = await inscrever(curso, "21 99999-0000");
    bot.estado.falhar = 10;

    const esperas = [];
    for (let i = 0; i < 4; i++) {
        await ctx.pool.query("UPDATE envios_whatsapp SET proxima_tentativa_em = now() WHERE inscricao_id = $1", [id]);
        assert.equal(await worker.processarFila(), 1);
        const envio = await envioDa(id);
        if (i < 3) {
            assert.equal(envio.status, "pendente");
            const { rows: [r] } = await ctx.pool.query(
                "SELECT round(extract(epoch FROM proxima_tentativa_em - now()) / 60)::int AS min FROM envios_whatsapp WHERE id = $1",
                [envio.id],
            );
            esperas.push(r.min);
        } else {
            assert.equal(envio.status, "falhou");
            assert.equal(envio.tentativas, 4);
            assert.match(envio.erro, /Disparar fluxo/);
            assert.doesNotMatch(envio.erro, /21999990000/);
        }
    }
    assert.deepEqual(esperas, [1, 5, 15]);
    bot.estado.falhar = 0;
});

test("envio de inscrição cancelada não é disparado", async () => {
    const curso = await criarCursoDireto(ctx.pool);
    const id = await inscrever(curso, "31 98888-1111");
    await ctx.pool.query("UPDATE inscricoes SET status = 'cancelada' WHERE id = $1", [id]);
    await worker.processarFila();
    const envio = await envioDa(id);
    assert.equal(envio.status, "falhou");
    assert.equal(bot.estado.chamadas.length, 0);
});

test("envio que ainda não chegou a hora fica na fila", async () => {
    const curso = await criarCursoDireto(ctx.pool);
    const id = await inscrever(curso, "41 97777-2222");
    await ctx.pool.query("UPDATE envios_whatsapp SET proxima_tentativa_em = now() + interval '1 hour' WHERE inscricao_id = $1", [id]);
    assert.equal(await worker.processarFila(), 0);
    assert.equal((await envioDa(id)).status, "pendente");
});
