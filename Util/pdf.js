import fs from "node:fs";
import PDFDocument from "pdfkit";
import { env } from "../Config/env.js";

const CINZA_LINHA = "#b8b8b8";
const CINZA_FUNDO = "#eeeeee";

/** Documento A4 retrato com páginas em buffer (para numerar no final). */
export function criarDocumento(titulo) {
    return new PDFDocument({
        size: "A4",
        layout: "portrait",
        margins: { top: 40, bottom: 50, left: 40, right: 40 },
        bufferPages: true,
        info: { Title: titulo, Author: env.colegio.nome },
    });
}

/** Finaliza o documento e devolve o PDF inteiro como Buffer. */
export function finalizar(doc) {
    return new Promise((resolve, reject) => {
        const partes = [];
        doc.on("data", (p) => partes.push(p));
        doc.on("end", () => resolve(Buffer.concat(partes)));
        doc.on("error", reject);
        doc.end();
    });
}

export function larguraUtil(doc) {
    return doc.page.width - doc.page.margins.left - doc.page.margins.right;
}

/** Logo do colégio (COLEGIO_LOGO_PATH, PNG ou JPG). Retorna a largura ocupada. */
export function desenharLogo(doc, x, y, altura = 48) {
    const caminho = env.colegio.logoPath;
    if (!caminho || !fs.existsSync(caminho)) return 0;
    try {
        const imagem = doc.openImage(caminho);
        const largura = (imagem.width / imagem.height) * altura;
        doc.image(imagem, x, y, { height: altura });
        return largura + 12;
    } catch (error) {
        console.warn("[pdf] Não foi possível usar o logo:", error.message);
        return 0;
    }
}

/** "Página X de Y" no rodapé de todas as páginas, com texto opcional à esquerda. */
export function numerarPaginas(doc, textoEsquerda = "") {
    const { start, count } = doc.bufferedPageRange();
    for (let i = start; i < start + count; i++) {
        doc.switchToPage(i);
        const margemInferior = doc.page.margins.bottom;
        doc.page.margins.bottom = 0; // escrever no rodapé sem abrir página nova
        const y = doc.page.height - 32;
        const x = doc.page.margins.left;
        const largura = larguraUtil(doc);
        doc.font("Helvetica").fontSize(8).fillColor("#555555");
        if (textoEsquerda) doc.text(textoEsquerda, x, y, { width: largura / 2, lineBreak: false, ellipsis: true });
        doc.text(`Página ${i - start + 1} de ${count}`, x, y, { width: largura, align: "right", lineBreak: false });
        doc.page.margins.bottom = margemInferior;
    }
    doc.fillColor("black");
}

/**
 * Tabela simples com quebra de página. `colunas`: [{ titulo, largura, alinhar }]; uma coluna
 * com largura "*" ocupa o espaço restante. `aoNovaPagina` desenha o que vem antes da tabela
 * nas páginas seguintes.
 */
export function desenharTabela(doc, { colunas, linhas, alturaLinha = 22, tamanhoFonte = 9, aoNovaPagina }) {
    const x0 = doc.page.margins.left;
    const total = larguraUtil(doc);
    const fixas = colunas.filter((c) => c.largura !== "*").reduce((s, c) => s + c.largura, 0);
    const larguras = colunas.map((c) => (c.largura === "*" ? total - fixas : c.largura));

    const limite = () => doc.page.height - doc.page.margins.bottom;
    let y = doc.y;

    const linha = (valores, { cabecalho = false } = {}) => {
        if (cabecalho) doc.rect(x0, y, total, alturaLinha).fill(CINZA_FUNDO);
        doc.lineWidth(0.5).strokeColor(CINZA_LINHA);
        let x = x0;
        valores.forEach((valor, i) => {
            doc.rect(x, y, larguras[i], alturaLinha).stroke();
            doc.fillColor("black")
                .font(cabecalho ? "Helvetica-Bold" : "Helvetica")
                .fontSize(tamanhoFonte)
                .text(String(valor ?? ""), x + 4, y + (alturaLinha - tamanhoFonte) / 2 - 1, {
                    width: larguras[i] - 8,
                    align: colunas[i].alinhar ?? "left",
                    lineBreak: false,
                    ellipsis: true,
                });
            x += larguras[i];
        });
        y += alturaLinha;
    };

    const cabecalho = () => linha(colunas.map((c) => c.titulo), { cabecalho: true });

    if (y + alturaLinha * 2 > limite()) {
        doc.addPage();
        aoNovaPagina?.();
        y = doc.y;
    }
    cabecalho();
    for (const valores of linhas) {
        if (y + alturaLinha > limite()) {
            doc.addPage();
            aoNovaPagina?.();
            y = doc.y;
            cabecalho();
        }
        linha(valores);
    }
    doc.x = x0;
    doc.y = y + 10;
}
