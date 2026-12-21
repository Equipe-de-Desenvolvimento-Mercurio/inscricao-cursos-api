import { query } from "../Config/database.js";

// Curso com o número de inscrições ativas.
const SELECT_CURSO = `
    SELECT c.*, x.inscritos
    FROM cursos c
    CROSS JOIN LATERAL (
        SELECT COUNT(*)::int AS inscritos
        FROM inscricoes i
        WHERE i.curso_id = c.id AND i.status = 'ativa'
    ) x`;

export async function listarAbertos() {
    const { rows } = await query(`${SELECT_CURSO} WHERE c.status = 'aberto' ORDER BY c.nome ASC, c.id ASC`);
    return rows;
}

export async function buscarPorSlug(slug) {
    const { rows } = await query(`${SELECT_CURSO} WHERE c.slug = $1`, [slug]);
    return rows[0] ?? null;
}
