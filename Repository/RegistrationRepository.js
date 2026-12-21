import { query } from "../Config/database.js";

export const INDICE_DUPLICIDADE = "uq_inscricao_curso_telefone";

/** Trava a linha do curso até o fim da transação (controle de vagas). */
export async function travarCurso(client, cursoId) {
    const { rows } = await client.query("SELECT * FROM cursos WHERE id = $1 FOR UPDATE", [cursoId]);
    return rows[0] ?? null;
}

export async function contarAtivas(client, cursoId) {
    const { rows } = await client.query(
        "SELECT COUNT(*)::int AS total FROM inscricoes WHERE curso_id = $1 AND status = 'ativa'",
        [cursoId],
    );
    return rows[0].total;
}

export async function existeAtiva(client, { cursoId, telefone, ignorarId = null }) {
    const { rowCount } = await client.query(
        `SELECT 1 FROM inscricoes
         WHERE curso_id = $1 AND telefone = $2 AND status = 'ativa' AND ($3::int IS NULL OR id <> $3::int)`,
        [cursoId, telefone, ignorarId],
    );
    return rowCount > 0;
}

export async function inserir(client, dados) {
    const { rows } = await client.query(
        `INSERT INTO inscricoes (curso_id, nome, sobrenome, telefone, consentimento_lgpd, consentimento_em, origem)
         VALUES ($1, $2, $3, $4, true, now(), $5)
         RETURNING *`,
        [dados.curso_id, dados.nome, dados.sobrenome, dados.telefone, dados.origem],
    );
    return rows[0];
}

export async function atualizarStatusCurso(client, cursoId, status, usuarioId) {
    await client.query(
        `UPDATE cursos SET status = $2, atualizado_em = now(),
                atualizado_por = COALESCE($3, atualizado_por)
         WHERE id = $1`,
        [cursoId, status, usuarioId ?? null],
    );
}

export async function buscarPorId(id) {
    const { rows } = await query("SELECT * FROM inscricoes WHERE id = $1", [id]);
    return rows[0] ?? null;
}
