import { query } from "../Config/database.js";

// ---------- Dashboard ----------

export async function totaisInscricoes(timezone) {
    const { rows } = await query(
        `SELECT COUNT(*) FILTER (WHERE status = 'ativa')::int AS total_inscritos,
                COUNT(*) FILTER (WHERE status = 'ativa'
                    AND (criado_em AT TIME ZONE $1)::date = (now() AT TIME ZONE $1)::date)::int AS inscritos_hoje
         FROM inscricoes`,
        [timezone],
    );
    return rows[0];
}

export async function cursosPorStatus() {
    const { rows } = await query("SELECT status, COUNT(*)::int AS total FROM cursos GROUP BY status");
    return rows;
}

export async function resumoPorCurso() {
    const { rows } = await query(
        `SELECT c.id, c.nome, c.status, c.vagas,
                COUNT(i.id) FILTER (WHERE i.status = 'ativa')::int AS inscritos
         FROM cursos c
         LEFT JOIN inscricoes i ON i.curso_id = c.id
         GROUP BY c.id
         ORDER BY c.nome ASC, c.id ASC`,
    );
    return rows;
}

export async function ultimasInscricoes(limite = 10) {
    const { rows } = await query(
        `SELECT i.id, i.nome, i.sobrenome, i.status, i.criado_em, c.id AS curso_id, c.nome AS curso_nome
         FROM inscricoes i JOIN cursos c ON c.id = i.curso_id
         ORDER BY i.criado_em DESC, i.id DESC
         LIMIT $1`,
        [limite],
    );
    return rows;
}

/** Inscrições cujo envio mais recente está em 'falhou' (falhas já resolvidas por reenvio não contam). */
export async function enviosComFalha() {
    const { rows } = await query(
        `SELECT COUNT(*)::int AS total
         FROM envios_whatsapp e
         WHERE e.status = 'falhou'
           AND NOT EXISTS (
               SELECT 1 FROM envios_whatsapp n
               WHERE n.inscricao_id = e.inscricao_id
                 AND (n.criado_em, n.id) > (e.criado_em, e.id)
           )`,
    );
    return rows[0].total;
}

// ---------- Métricas (eventos_pagina, sem dados pessoais) ----------
// inicio/fim são timestamptz já calculados no fuso do colégio.

export async function eventosPorDiaETipo(inicio, fim, timezone) {
    const { rows } = await query(
        `SELECT to_char((criado_em AT TIME ZONE $3)::date, 'YYYY-MM-DD') AS dia, tipo, COUNT(*)::int AS total
         FROM eventos_pagina
         WHERE criado_em >= $1 AND criado_em < $2
         GROUP BY 1, 2`,
        [inicio, fim, timezone],
    );
    return rows;
}

export async function sessoesComVisita(inicio, fim) {
    const { rows } = await query(
        `SELECT COUNT(DISTINCT sessao)::int AS total
         FROM eventos_pagina
         WHERE tipo = 'visita' AND criado_em >= $1 AND criado_em < $2`,
        [inicio, fim],
    );
    return rows[0].total;
}

export async function inscricoesPorHora(inicio, fim, timezone) {
    const { rows } = await query(
        `SELECT EXTRACT(HOUR FROM criado_em AT TIME ZONE $3)::int AS hora, COUNT(*)::int AS total
         FROM eventos_pagina
         WHERE tipo = 'inscricao' AND criado_em >= $1 AND criado_em < $2
         GROUP BY 1`,
        [inicio, fim, timezone],
    );
    return rows;
}

export async function inscricoesPorCurso(inicio, fim) {
    const { rows } = await query(
        `SELECT e.curso_id, COALESCE(c.nome, 'Curso removido') AS nome, COUNT(*)::int AS inscricoes
         FROM eventos_pagina e
         LEFT JOIN cursos c ON c.id = e.curso_id
         WHERE e.tipo = 'inscricao' AND e.criado_em >= $1 AND e.criado_em < $2
         GROUP BY e.curso_id, c.nome
         ORDER BY inscricoes DESC, nome ASC`,
        [inicio, fim],
    );
    return rows;
}

export async function porOrigem(inicio, fim) {
    const { rows } = await query(
        `SELECT COALESCE(origem, 'nao_informada') AS origem,
                COUNT(*) FILTER (WHERE tipo = 'visita')::int AS visitas,
                COUNT(*) FILTER (WHERE tipo = 'inscricao')::int AS inscricoes
         FROM eventos_pagina
         WHERE criado_em >= $1 AND criado_em < $2
         GROUP BY 1
         ORDER BY inscricoes DESC, visitas DESC, origem ASC`,
        [inicio, fim],
    );
    return rows;
}

/** Para cada vez que um curso lotou no período: quando abriu (última abertura antes) e quando lotou. */
export async function lotacoes(inicio, fim) {
    const { rows } = await query(
        `SELECT h.curso_id, c.nome, h.criado_em AS lotou_em,
                (SELECT MAX(a.criado_em) FROM cursos_status_historico a
                 WHERE a.curso_id = h.curso_id AND a.status = 'aberto' AND a.criado_em <= h.criado_em) AS abriu_em
         FROM cursos_status_historico h
         JOIN cursos c ON c.id = h.curso_id
         WHERE h.status = 'lotado' AND h.criado_em >= $1 AND h.criado_em < $2
         ORDER BY h.criado_em ASC`,
        [inicio, fim],
    );
    return rows;
}

/** Converte datas AAAA-MM-DD (início do dia `de`, fim do dia `ate`) para instantes no fuso. */
export async function limitesDoPeriodo(de, ate, timezone) {
    const { rows } = await query(
        `SELECT ($1::date)::timestamp AT TIME ZONE $3 AS inicio,
                (($2::date) + 1)::timestamp AT TIME ZONE $3 AS fim`,
        [de, ate, timezone],
    );
    return rows[0];
}
