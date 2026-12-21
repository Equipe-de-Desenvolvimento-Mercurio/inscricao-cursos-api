import { env } from "../Config/env.js";
import * as ReportRepository from "../Repository/ReportRepository.js";
import BadRequest from "../Exceptions/BadRequest.js";
import { hoje, somarDias, lerData, diasEntre, formatarDuracao } from "../Util/datas.js";

const MAX_DIAS = 366;

/** Lê de/ate da query. Padrão: últimos 7 dias (hoje incluído) no fuso do colégio. */
export function lerPeriodo(query) {
    let de = lerData(query.de, "de");
    let ate = lerData(query.ate, "ate");
    if (!ate) ate = de ? somarDias(de, 6) : hoje();
    if (!de) de = somarDias(ate, -6);
    if (de > ate) throw new BadRequest("Período inválido", { ate: "Deve ser igual ou posterior a 'de'" });
    if (diasEntre(de, ate) + 1 > MAX_DIAS) {
        throw new BadRequest("Período muito longo", { de: `O período pode ter no máximo ${MAX_DIAS} dias` });
    }
    return { de, ate };
}

function percentual(parte, total) {
    if (!total) return null;
    return Math.round((parte / total) * 10000) / 100;
}

/**
 * Métricas do período a partir de eventos_pagina (sem dados pessoais).
 * Inscrições contam pelo evento 'inscricao', então continuam no histórico mesmo
 * se a inscrição for apagada depois (LGPD).
 */
export async function calcularMetricas({ de, ate }) {
    const tz = env.timezone;
    const { inicio, fim } = await ReportRepository.limitesDoPeriodo(de, ate, tz);

    const [porDiaTipo, sessoes, porHora, porCurso, porOrigem, lotacoes] = await Promise.all([
        ReportRepository.eventosPorDiaETipo(inicio, fim, tz),
        ReportRepository.sessoesComVisita(inicio, fim),
        ReportRepository.inscricoesPorHora(inicio, fim, tz),
        ReportRepository.inscricoesPorCurso(inicio, fim),
        ReportRepository.porOrigem(inicio, fim),
        ReportRepository.lotacoes(inicio, fim),
    ]);

    const por_dia = [];
    for (let d = de; d <= ate; d = somarDias(d, 1)) {
        const doDia = porDiaTipo.filter((r) => r.dia === d);
        por_dia.push({
            data: d,
            visitas: doDia.find((r) => r.tipo === "visita")?.total ?? 0,
            inscricoes: doDia.find((r) => r.tipo === "inscricao")?.total ?? 0,
        });
    }
    const visitas = por_dia.reduce((s, d) => s + d.visitas, 0);
    const inscricoes = por_dia.reduce((s, d) => s + d.inscricoes, 0);

    return {
        periodo: { de, ate },
        visitas,
        sessoes_com_visita: sessoes,
        inscricoes,
        conversao: percentual(inscricoes, sessoes),
        por_dia,
        por_hora: Array.from({ length: 24 }, (_, hora) => ({
            hora,
            inscricoes: porHora.find((r) => r.hora === hora)?.total ?? 0,
        })),
        por_curso: porCurso.map((c) => ({ curso_id: c.curso_id, nome: c.nome, inscricoes: c.inscricoes })),
        por_origem: porOrigem.map((o) => ({
            origem: o.origem,
            visitas: o.visitas,
            inscricoes: o.inscricoes,
        })),
        lotacao: lotacoes.map((l) => {
            const segundos = l.abriu_em ? Math.round((l.lotou_em - l.abriu_em) / 1000) : null;
            return {
                curso_id: l.curso_id,
                nome: l.nome,
                abriu_em: l.abriu_em,
                lotou_em: l.lotou_em,
                tempo_segundos: segundos,
                tempo: segundos === null ? null : formatarDuracao(segundos),
            };
        }),
    };
}
