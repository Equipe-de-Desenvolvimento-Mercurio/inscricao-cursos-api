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

// ---------- Admin ----------

export async function travarInscricao(client, id) {
    const { rows } = await client.query("SELECT * FROM inscricoes WHERE id = $1 FOR UPDATE", [id]);
    return rows[0] ?? null;
}

/**
 * Filtros: busca (nome/sobrenome sem acento, já escapada para LIKE), buscaDigitos (parte do
 * telefone), curso_id, status, de/ate (datas AAAA-MM-DD no fuso do colégio).
 */
export async function listarAdmin(f, timezone) {
    const where = [];
    const params = [];
    const p = (valor) => { params.push(valor); return `$${params.length}`; };

    if (f.busca) {
        const nome = `sem_acento(i.nome || ' ' || i.sobrenome) LIKE '%' || sem_acento(${p(f.busca)}) || '%'`;
        where.push(f.buscaDigitos ? `(${nome} OR i.telefone LIKE '%' || ${p(f.buscaDigitos)} || '%')` : nome);
    }
    if (f.curso_id) where.push(`i.curso_id = ${p(f.curso_id)}`);
    if (f.status) where.push(`i.status = ${p(f.status)}::status_inscricao`);
    if (f.de) where.push(`i.criado_em >= (${p(f.de)}::date)::timestamp AT TIME ZONE ${p(timezone)}`);
    if (f.ate) where.push(`i.criado_em < ((${p(f.ate)}::date) + 1)::timestamp AT TIME ZONE ${p(timezone)}`);
    const filtro = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const filtroParams = [...params];

    const lista = await query(
        `SELECT i.*, c.nome AS curso_nome, ue.status AS whatsapp_status
         FROM inscricoes i
         JOIN cursos c ON c.id = i.curso_id
         LEFT JOIN LATERAL (
             SELECT e.status FROM envios_whatsapp e
             WHERE e.inscricao_id = i.id
             ORDER BY e.criado_em DESC, e.id DESC LIMIT 1
         ) ue ON true
         ${filtro}
         ORDER BY ${f.orderBy}
         LIMIT ${p(f.limit)} OFFSET ${p(f.offset)}`,
        params,
    );
    const total = await query(
        `SELECT COUNT(*)::int AS total FROM inscricoes i JOIN cursos c ON c.id = i.curso_id ${filtro}`,
        filtroParams,
    );
    return { rows: lista.rows, total: total.rows[0].total };
}

export async function buscarDetalhe(id) {
    const { rows } = await query(
        `SELECT i.*, u.nome AS atualizado_por_nome
         FROM inscricoes i
         LEFT JOIN usuarios u ON u.id = i.atualizado_por
         WHERE i.id = $1`,
        [id],
    );
    return rows[0] ?? null;
}

const COLUNAS_EDITAVEIS = ["nome", "sobrenome", "telefone", "curso_id", "status"];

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
    await client.query(`UPDATE inscricoes SET ${sets.join(", ")} WHERE id = $1`, params);
}

/** Apaga a inscrição; os envios caem junto (ON DELETE CASCADE). */
export async function excluir(client, id) {
    await client.query("DELETE FROM inscricoes WHERE id = $1", [id]);
}
