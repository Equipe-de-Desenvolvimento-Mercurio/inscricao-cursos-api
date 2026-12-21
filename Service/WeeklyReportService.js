import { env } from "../Config/env.js";
import BadRequest from "../Exceptions/BadRequest.js";
import { calcularMetricas } from "./MetricsService.js";
import { hoje, somarDias, segundaDaSemana, semanaIso, intervaloDaSemanaIso, formatarDataBr } from "../Util/datas.js";
import { criarDocumento, finalizar, desenharTabela, numerarPaginas, desenharLogo, larguraUtil } from "../Util/pdf.js";

const DIAS_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const NOMES_ORIGEM = {
    whatsapp: "WhatsApp", instagram: "Instagram", cartaz: "Cartaz", site: "Site", outro: "Outro",
    nao_informada: "Não informada",
};

function diaDaSemana(data) {
    return DIAS_SEMANA[new Date(`${data}T00:00:00Z`).getUTCDay()];
}

/** Semana AAAA-Www; padrão: semana anterior (segunda a domingo). */
function lerSemana(query) {
    const semana = query.semana ? String(query.semana).toUpperCase() : semanaIso(somarDias(segundaDaSemana(hoje()), -7));
    const intervalo = intervaloDaSemanaIso(semana);
    if (!intervalo) throw new BadRequest("Semana inválida", { semana: "Use o formato AAAA-Www, ex.: 2026-W51" });
    return { semana, ...intervalo };
}

function maior(lista, chaves) {
    const ordenada = [...lista].sort((a, b) => {
        for (const c of chaves) if (b[c] !== a[c]) return b[c] - a[c];
        return 0;
    });
    const primeiro = ordenada[0];
    return primeiro && chaves.some((c) => primeiro[c] > 0) ? primeiro : null;
}

export async function montarRelatorioSemanal(query) {
    const { semana, de, ate } = lerSemana(query);
    const metricas = await calcularMetricas({ de, ate });

    const pico = maior(metricas.por_dia, ["inscricoes", "visitas"]);
    const curso = maior(metricas.por_curso, ["inscricoes"]);
    const canal = maior(metricas.por_origem, ["inscricoes", "visitas"]);

    return {
        semana,
        ...metricas,
        destaques: {
            dia_pico: pico ? { ...pico, dia_semana: diaDaSemana(pico.data) } : null,
            curso_mais_procurado: curso,
            canal_principal: canal,
        },
    };
}

// ---------- PDF ----------

function titulo(doc, texto) {
    if (doc.y + 70 > doc.page.height - doc.page.margins.bottom) doc.addPage();
    doc.moveDown(0.6);
    doc.font("Helvetica-Bold").fontSize(12).fillColor("black").text(texto, doc.page.margins.left, doc.y);
    doc.moveDown(0.3);
}

function porcentagem(valor) {
    return valor === null ? "—" : `${valor.toLocaleString("pt-BR")}%`;
}

export async function gerarPdfRelatorio(r) {
    const doc = criarDocumento(`Relatório semanal ${r.semana}`);
    const x = doc.page.margins.left;
    const largura = larguraUtil(doc);

    const deslocamento = desenharLogo(doc, x, doc.page.margins.top);
    doc.font("Helvetica-Bold").fontSize(11).text(env.colegio.nome, x + deslocamento, doc.page.margins.top);
    doc.font("Helvetica-Bold").fontSize(16).text("Relatório semanal de inscrições", x + deslocamento, doc.y + 2);
    doc.font("Helvetica").fontSize(10)
        .text(`Semana ${r.semana} · ${formatarDataBr(r.periodo.de)} a ${formatarDataBr(r.periodo.ate)}`, x + deslocamento, doc.y + 2);
    const yLinha = Math.max(doc.y, doc.page.margins.top + 48) + 8;
    doc.moveTo(x, yLinha).lineTo(x + largura, yLinha).lineWidth(1).strokeColor("#333333").stroke();
    doc.y = yLinha + 6;

    titulo(doc, "Resumo");
    desenharTabela(doc, {
        colunas: [
            { titulo: "Visitas", largura: "*", alinhar: "center" },
            { titulo: "Sessões com visita", largura: 130, alinhar: "center" },
            { titulo: "Inscrições", largura: 120, alinhar: "center" },
            { titulo: "Conversão", largura: 120, alinhar: "center" },
        ],
        linhas: [[r.visitas, r.sessoes_com_visita, r.inscricoes, porcentagem(r.conversao)]],
    });

    titulo(doc, "Destaques");
    const d = r.destaques;
    doc.font("Helvetica").fontSize(10).list([
        d.dia_pico
            ? `Dia de pico: ${d.dia_pico.dia_semana}, ${formatarDataBr(d.dia_pico.data)} — ${d.dia_pico.inscricoes} inscrição(ões), ${d.dia_pico.visitas} visita(s)`
            : "Dia de pico: sem movimento na semana",
        d.curso_mais_procurado
            ? `Curso mais procurado: ${d.curso_mais_procurado.nome} — ${d.curso_mais_procurado.inscricoes} inscrição(ões)`
            : "Curso mais procurado: nenhuma inscrição na semana",
        d.canal_principal
            ? `Canal principal: ${NOMES_ORIGEM[d.canal_principal.origem] ?? d.canal_principal.origem} — ${d.canal_principal.inscricoes} inscrição(ões), ${d.canal_principal.visitas} visita(s)`
            : "Canal principal: sem movimento na semana",
    ], x, doc.y, { bulletRadius: 2, textIndent: 10, width: largura });

    titulo(doc, "Por dia");
    desenharTabela(doc, {
        colunas: [
            { titulo: "Data", largura: 90 }, { titulo: "Dia", largura: "*" },
            { titulo: "Visitas", largura: 100, alinhar: "right" }, { titulo: "Inscrições", largura: 100, alinhar: "right" },
        ],
        linhas: r.por_dia.map((p) => [formatarDataBr(p.data), diaDaSemana(p.data), p.visitas, p.inscricoes]),
    });

    titulo(doc, "Por curso");
    desenharTabela(doc, {
        colunas: [{ titulo: "Curso", largura: "*" }, { titulo: "Inscrições", largura: 100, alinhar: "right" }],
        linhas: r.por_curso.length ? r.por_curso.map((c) => [c.nome, c.inscricoes]) : [["Nenhuma inscrição", ""]],
    });

    titulo(doc, "Por canal de origem");
    desenharTabela(doc, {
        colunas: [
            { titulo: "Canal", largura: "*" },
            { titulo: "Visitas", largura: 100, alinhar: "right" }, { titulo: "Inscrições", largura: 100, alinhar: "right" },
        ],
        linhas: r.por_origem.length
            ? r.por_origem.map((o) => [NOMES_ORIGEM[o.origem] ?? o.origem, o.visitas, o.inscricoes])
            : [["Sem movimento", "", ""]],
    });

    titulo(doc, "Inscrições por hora do dia");
    const horas = r.por_hora.filter((h) => h.inscricoes > 0);
    desenharTabela(doc, {
        colunas: [{ titulo: "Hora", largura: "*" }, { titulo: "Inscrições", largura: 100, alinhar: "right" }],
        linhas: horas.length
            ? horas.map((h) => [`${String(h.hora).padStart(2, "0")}:00 – ${String(h.hora).padStart(2, "0")}:59`, h.inscricoes])
            : [["Nenhuma inscrição", ""]],
    });

    titulo(doc, "Cursos que lotaram");
    desenharTabela(doc, {
        colunas: [
            { titulo: "Curso", largura: "*" }, { titulo: "Lotou em", largura: 110 }, { titulo: "Tempo até lotar", largura: 120 },
        ],
        linhas: r.lotacao.length
            ? r.lotacao.map((l) => [l.nome, new Date(l.lotou_em).toLocaleString("pt-BR", { timeZone: env.timezone, dateStyle: "short", timeStyle: "short" }), l.tempo ?? "—"])
            : [["Nenhum curso lotou na semana", "", ""]],
    });

    numerarPaginas(doc, `Relatório semanal ${r.semana}`);
    return finalizar(doc);
}
