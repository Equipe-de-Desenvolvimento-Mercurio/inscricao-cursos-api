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

// ---------- Admin ----------

function filtrosAdmin({ busca, status }) {
    const where = [];
    const params = [];
    if (busca) {
        params.push(busca);
        where.push(`sem_acento(c.nome) LIKE '%' || sem_acento($${params.length}) || '%'`);
    }
    if (status) {
        params.push(status);
        where.push(`c.status = $${params.length}::status_curso`);
    }
    return { sql: where.length ? `WHERE ${where.join(" AND ")}` : "", params };
}

/** `busca` já deve vir escapada para LIKE; `orderBy` vem de lista fechada. */
export async function listarAdmin({ busca, status, orderBy, limit, offset }) {
    const filtro = filtrosAdmin({ busca, status });
    const n = filtro.params.length;
    const [lista, total] = await Promise.all([
        query(
            `${SELECT_CURSO} ${filtro.sql} ORDER BY ${orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`,
            [...filtro.params, limit, offset],
        ),
        query(`SELECT COUNT(*)::int AS total FROM cursos c ${filtro.sql}`, filtro.params),
    ]);
    return { rows: lista.rows, total: total.rows[0].total };
}

export async function buscarDetalhe(id) {
    const { rows } = await query(
        `SELECT x.*, uc.nome AS criado_por_nome, ua.nome AS atualizado_por_nome
         FROM (${SELECT_CURSO} WHERE c.id = $1) x
         LEFT JOIN usuarios uc ON uc.id = x.criado_por
         LEFT JOIN usuarios ua ON ua.id = x.atualizado_por`,
        [id],
    );
    return rows[0] ?? null;
}

/** Slugs já usados iguais à base ou no formato base-N. */
export async function slugsComBase(base) {
    const { rows } = await query(
        "SELECT slug FROM cursos WHERE slug = $1 OR slug ~ ('^' || $1 || '-[0-9]+$')",
        [base],
    );
    return rows.map((r) => r.slug);
}

export async function inserir(dados, usuarioId) {
    const { rows } = await query(
        `INSERT INTO cursos (nome, slug, descricao, dias_semana, horario_inicio, horario_fim,
                             carga_horaria, local, vagas, status, criado_por, atualizado_por)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'aberto', $10, $10)
         RETURNING id`,
        [dados.nome, dados.slug, dados.descricao ?? null, dados.dias_semana, dados.horario_inicio,
            dados.horario_fim, dados.carga_horaria ?? null, dados.local, dados.vagas ?? null, usuarioId],
    );
    return rows[0].id;
}

const COLUNAS_EDITAVEIS = ["nome", "descricao", "dias_semana", "horario_inicio", "horario_fim",
    "carga_horaria", "local", "vagas", "status"];

/** Atualiza só as colunas informadas (lista fechada) e grava quem alterou. */
export async function atualizar(client, id, campos, usuarioId) {
    const sets = [];
    const params = [id];
    for (const coluna of COLUNAS_EDITAVEIS) {
        if (!(coluna in campos)) continue;
        params.push(campos[coluna]);
        sets.push(`${coluna} = $${params.length}`);
    }
    params.push(usuarioId);
    sets.push(`atualizado_por = $${params.length}`, "atualizado_em = now()");
    await client.query(`UPDATE cursos SET ${sets.join(", ")} WHERE id = $1`, params);
}

export async function contarInscricoes(client, id) {
    const { rows } = await client.query("SELECT COUNT(*)::int AS total FROM inscricoes WHERE curso_id = $1", [id]);
    return rows[0].total;
}

export async function excluir(client, id) {
    await client.query("DELETE FROM cursos WHERE id = $1", [id]);
}
