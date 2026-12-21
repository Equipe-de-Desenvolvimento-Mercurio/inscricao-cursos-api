import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ExcelJS from "exceljs";
import { iniciarContexto, clienteLogado, criarCursoDireto } from "./helpers/contexto.js";

let ctx;
let admin;
let curso;
before(async () => {
    ctx = await iniciarContexto();
    admin = await clienteLogado(ctx);
    curso = await criarCursoDireto(ctx.pool, { nome: "Robótica Educacional", slug: "robotica-educacional" });
    const nomes = [["Zé", "Silva"], ["Álvaro", "Souza"], ["beatriz", "Lima"], ["Carlos", "=HYPERLINK(1)"]];
    for (const [i, [nome, sobrenome]] of nomes.entries()) {
        await ctx.pool.query(
            `INSERT INTO inscricoes (curso_id, nome, sobrenome, telefone, consentimento_lgpd, status)
             VALUES ($1, $2, $3, $4, true, $5)`,
            [curso.id, nome, sobrenome, `551198765432${i}`, "ativa"],
        );
    }
    await ctx.pool.query(
        `INSERT INTO inscricoes (curso_id, nome, sobrenome, telefone, consentimento_lgpd, status)
         VALUES ($1, 'Cancelado', 'Fora', '5511900000000', true, 'cancelada')`,
        [curso.id],
    );
});
after(async () => { await ctx?.parar(); });

const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

test("CSV: UTF-8 com BOM, separador ;, ordem alfabética, só ativas, sem telefone por padrão", async () => {
    const res = await admin.cliente.get(`/api/admin/cursos/${curso.id}/lista-presenca?formato=csv`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-disposition"),
        new RegExp(`^attachment; filename="?lista-presenca-robotica-educacional-${hoje()}\\.csv"?$`));
    assert.deepEqual([...res.body.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
    const texto = res.body.toString("utf8");
    const linhas = texto.replace(/^\uFEFF/, "").trim().split("\r\n");
    assert.equal(linhas[0], "Nº;Nome completo;Assinatura");
    assert.deepEqual(linhas.slice(1), [
        "1;Álvaro Souza;", "2;beatriz Lima;", "3;Carlos =HYPERLINK(1);", "4;Zé Silva;",
    ]);
});

test("CSV com telefone formatado", async () => {
    const res = await admin.cliente.get(`/api/admin/cursos/${curso.id}/lista-presenca?formato=csv&incluir_telefone=true`);
    const texto = res.body.toString("utf8").replace(/^\uFEFF/, "");
    assert.match(texto, /^Nº;Nome completo;Telefone;Assinatura/);
    assert.match(texto, /1;Álvaro Souza;\(11\) 98765-4321;/);
});

test("PDF (padrão) e XLSX são gerados", async () => {
    const pdf = await admin.cliente.get(`/api/admin/cursos/${curso.id}/lista-presenca`);
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers.get("content-type"), "application/pdf");
    assert.equal(pdf.body.subarray(0, 5).toString(), "%PDF-");
    if (process.env.SALVAR_PDF) fs.writeFileSync(process.env.SALVAR_PDF, pdf.body);

    const xlsx = await admin.cliente.get(`/api/admin/cursos/${curso.id}/lista-presenca?formato=xlsx&incluir_telefone=true`);
    assert.equal(xlsx.status, 200);
    assert.match(xlsx.headers.get("content-disposition"), /\.xlsx"?$/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsx.body);
    const ws = wb.getWorksheet("Presença");
    const valores = [];
    ws.eachRow((row) => valores.push(row.getCell(2).value, row.getCell(3).value));
    assert.ok(valores.includes("Álvaro Souza"));
    assert.ok(valores.includes("(11) 98765-4321"));
});

test("formato inválido → 400; curso inexistente → 404", async () => {
    assert.equal((await admin.cliente.get(`/api/admin/cursos/${curso.id}/lista-presenca?formato=doc`)).status, 400);
    assert.equal((await admin.cliente.get("/api/admin/cursos/99999/lista-presenca")).status, 404);
});
