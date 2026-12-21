import ExcelJS from "exceljs";
import { env } from "../Config/env.js";
import { query } from "../Config/database.js";
import * as CourseRepository from "../Repository/CourseRepository.js";
import BadRequest from "../Exceptions/BadRequest.js";
import NotFound from "../Exceptions/NotFound.js";
import { formatarTelefone } from "../Util/telefone.js";
import { formatarHora, formatarDataBr, hoje } from "../Util/datas.js";
import { criarDocumento, finalizar, desenharLogo, desenharTabela, numerarPaginas, larguraUtil } from "../Util/pdf.js";

const FORMATOS = {
    pdf: "application/pdf",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    csv: "text/csv; charset=utf-8",
};

const ordemAlfabetica = new Intl.Collator("pt-BR", { sensitivity: "base" });

async function inscritosAtivos(cursoId) {
    const { rows } = await query(
        "SELECT nome, sobrenome, telefone FROM inscricoes WHERE curso_id = $1 AND status = 'ativa'",
        [cursoId],
    );
    return rows
        .map((r) => ({ nomeCompleto: `${r.nome} ${r.sobrenome}`, telefone: formatarTelefone(r.telefone) }))
        .sort((a, b) => ordemAlfabetica.compare(a.nomeCompleto, b.nomeCompleto));
}

function horario(curso) {
    return `${formatarHora(curso.horario_inicio)} às ${formatarHora(curso.horario_fim)}`;
}

// ---------- PDF ----------

async function gerarPdf(curso, alunos, { incluirTelefone, dataEmissao }) {
    const doc = criarDocumento(`Lista de presença — ${curso.nome}`);
    const x = doc.page.margins.left;

    const cabecalhoCompleto = () => {
        const yTopo = doc.page.margins.top;
        const deslocamento = desenharLogo(doc, x, yTopo);
        const xt = x + deslocamento;
        const largura = larguraUtil(doc) - deslocamento;
        doc.fillColor("black").font("Helvetica-Bold").fontSize(11).text(env.colegio.nome, xt, yTopo, { width: largura });
        doc.font("Helvetica-Bold").fontSize(16).text("Lista de presença", xt, doc.y + 2, { width: largura });
        doc.font("Helvetica-Bold").fontSize(12).text(curso.nome, xt, doc.y + 2, { width: largura });
        doc.font("Helvetica").fontSize(9)
            .text(`${curso.dias_semana} · ${horario(curso)} · ${curso.local}`, xt, doc.y + 2, { width: largura })
            .text(`Data: ____/____/________          Emitida em ${formatarDataBr(dataEmissao)}`, xt, doc.y + 4, { width: largura });
        const yLinha = Math.max(doc.y, yTopo + 48) + 8;
        doc.moveTo(x, yLinha).lineTo(x + larguraUtil(doc), yLinha).lineWidth(1).strokeColor("#333333").stroke();
        doc.x = x;
        doc.y = yLinha + 10;
    };

    const cabecalhoContinuacao = () => {
        doc.font("Helvetica-Bold").fontSize(10).fillColor("black")
            .text(`Lista de presença — ${curso.nome} (continuação)`, x, doc.page.margins.top);
        doc.y += 6;
    };

    cabecalhoCompleto();

    const colunas = [{ titulo: "Nº", largura: 28, alinhar: "center" }, { titulo: "Nome completo", largura: "*" }];
    if (incluirTelefone) colunas.push({ titulo: "Telefone", largura: 100 });
    colunas.push({ titulo: "Assinatura", largura: incluirTelefone ? 170 : 220 });

    if (alunos.length === 0) {
        doc.font("Helvetica-Oblique").fontSize(10).text("Nenhuma inscrição ativa neste curso.", x, doc.y);
    } else {
        const linhas = alunos.map((a, i) => {
            const linha = [i + 1, a.nomeCompleto];
            if (incluirTelefone) linha.push(a.telefone);
            linha.push("");
            return linha;
        });
        desenharTabela(doc, { colunas, linhas, alturaLinha: 26, tamanhoFonte: 10, aoNovaPagina: cabecalhoContinuacao });
    }

    numerarPaginas(doc, `${curso.nome} · ${alunos.length} inscrito(s)`);
    return finalizar(doc);
}

// ---------- XLSX ----------

async function gerarXlsx(curso, alunos, { incluirTelefone, dataEmissao }) {
    const wb = new ExcelJS.Workbook();
    wb.creator = env.colegio.nome;
    const ws = wb.addWorksheet("Presença", {
        pageSetup: {
            paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0,
            margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 },
        },
        headerFooter: { oddFooter: `&L${curso.nome}&RPágina &P de &N` },
    });

    const cabecalhos = ["Nº", "Nome completo", ...(incluirTelefone ? ["Telefone"] : []), "Assinatura"];
    ws.columns = [
        { width: 6 }, { width: 42 }, ...(incluirTelefone ? [{ width: 18 }] : []), { width: 40 },
    ];
    const ultimaColuna = cabecalhos.length;

    const titulo = (texto, tamanho, negrito = true) => {
        const row = ws.addRow([texto]);
        ws.mergeCells(row.number, 1, row.number, ultimaColuna);
        row.getCell(1).font = { bold: negrito, size: tamanho };
    };
    titulo(env.colegio.nome, 11);
    titulo(`Lista de presença — ${curso.nome}`, 14);
    titulo(`${curso.dias_semana} · ${horario(curso)} · ${curso.local}`, 10, false);
    titulo(`Emitida em ${formatarDataBr(dataEmissao)}`, 9, false);
    ws.addRow([]);

    const borda = { style: "thin", color: { argb: "FF999999" } };
    const bordas = { top: borda, left: borda, bottom: borda, right: borda };

    const header = ws.addRow(cabecalhos);
    header.eachCell((cell) => {
        cell.font = { bold: true };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEEEEE" } };
        cell.border = bordas;
    });
    ws.pageSetup.printTitlesRow = `${header.number}:${header.number}`;

    alunos.forEach((a, i) => {
        const row = ws.addRow([i + 1, a.nomeCompleto, ...(incluirTelefone ? [a.telefone] : []), ""]);
        row.height = 24;
        row.eachCell({ includeEmpty: true }, (cell) => {
            cell.border = bordas;
            cell.alignment = { vertical: "middle" };
        });
        row.getCell(1).alignment = { vertical: "middle", horizontal: "center" };
    });

    return Buffer.from(await wb.xlsx.writeBuffer());
}

// ---------- CSV ----------

/** Aspas para o CSV e proteção contra fórmulas ao abrir no Excel. */
function celulaCsv(valor) {
    let texto = String(valor ?? "");
    if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
    return /[;"\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

function gerarCsv(curso, alunos, { incluirTelefone }) {
    const linhas = [["Nº", "Nome completo", ...(incluirTelefone ? ["Telefone"] : []), "Assinatura"]];
    alunos.forEach((a, i) => linhas.push([i + 1, a.nomeCompleto, ...(incluirTelefone ? [a.telefone] : []), ""]));
    const csv = linhas.map((l) => l.map(celulaCsv).join(";")).join("\r\n");
    return Buffer.from(`\uFEFF${csv}\r\n`, "utf8"); // BOM: acentos certos no Excel
}

// ---------- Entrada ----------

export async function gerarListaPresenca(cursoId, query) {
    const formato = String(query.formato || "pdf").toLowerCase();
    if (!(formato in FORMATOS)) {
        throw new BadRequest("Formato inválido", { formato: "Use pdf, xlsx ou csv" });
    }
    const incluirTelefone = String(query.incluir_telefone ?? "false").toLowerCase() === "true";

    const curso = await CourseRepository.buscarDetalhe(cursoId);
    if (!curso) throw new NotFound("Curso não encontrado");

    const alunos = await inscritosAtivos(cursoId);
    const dataEmissao = hoje();
    const opcoes = { incluirTelefone, dataEmissao };

    const geradores = { pdf: gerarPdf, xlsx: gerarXlsx, csv: gerarCsv };
    const conteudo = await geradores[formato](curso, alunos, opcoes);

    return {
        conteudo,
        contentType: FORMATOS[formato],
        nomeArquivo: `lista-presenca-${curso.slug}-${dataEmissao}.${formato}`,
    };
}
