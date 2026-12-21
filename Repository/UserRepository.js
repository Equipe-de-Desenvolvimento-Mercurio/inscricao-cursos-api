import { query } from "../Config/database.js";

const CAMPOS_PUBLICOS = "id, nome, email, ativo, ultimo_login_em, criado_em";

export async function buscarPorId(id) {
    const { rows } = await query(`SELECT ${CAMPOS_PUBLICOS} FROM usuarios WHERE id = $1`, [id]);
    return rows[0] ?? null;
}

/** Inclui senha_hash: uso exclusivo de login e troca de senha. */
export async function buscarComSenhaPorEmail(email) {
    const { rows } = await query("SELECT * FROM usuarios WHERE email = $1", [email]);
    return rows[0] ?? null;
}

export async function buscarSenhaHash(id) {
    const { rows } = await query("SELECT senha_hash FROM usuarios WHERE id = $1", [id]);
    return rows[0]?.senha_hash ?? null;
}

export async function registrarLogin(id) {
    await query("UPDATE usuarios SET ultimo_login_em = now() WHERE id = $1", [id]);
}

/** Encerra as sessões do usuário, opcionalmente mantendo uma. */
export async function encerrarSessoes(usuarioId, { exceto = null } = {}) {
    await query(
        "DELETE FROM sessoes WHERE (sess->>'userId')::int = $1 AND ($2::varchar IS NULL OR sid <> $2::varchar)",
        [usuarioId, exceto],
    );
}

export async function listar() {
    const { rows } = await query(`SELECT ${CAMPOS_PUBLICOS} FROM usuarios ORDER BY nome ASC, id ASC`);
    return rows;
}

/** Dentro de transação, passe o client como executor. */
export async function emailEmUso(email, ignorarId = null, executor = { query }) {
    const { rowCount } = await executor.query(
        "SELECT 1 FROM usuarios WHERE email = $1 AND ($2::int IS NULL OR id <> $2::int)",
        [email, ignorarId],
    );
    return rowCount > 0;
}

export async function inserir({ nome, email, senhaHash }) {
    const { rows } = await query(
        `INSERT INTO usuarios (nome, email, senha_hash) VALUES ($1, $2, $3) RETURNING ${CAMPOS_PUBLICOS}`,
        [nome, email, senhaHash],
    );
    return rows[0];
}

export async function travar(client, id) {
    const { rows } = await client.query(`SELECT ${CAMPOS_PUBLICOS} FROM usuarios WHERE id = $1 FOR UPDATE`, [id]);
    return rows[0] ?? null;
}

/** Trava e conta os usuários ativos (regra do "último usuário ativo"). */
export async function contarAtivosTravando(client) {
    const { rowCount } = await client.query("SELECT id FROM usuarios WHERE ativo FOR UPDATE");
    return rowCount;
}

const COLUNAS_EDITAVEIS = ["nome", "email", "ativo"];

export async function atualizar(client, id, campos) {
    const sets = [];
    const params = [id];
    for (const coluna of COLUNAS_EDITAVEIS) {
        if (!(coluna in campos)) continue;
        params.push(campos[coluna]);
        sets.push(`${coluna} = $${params.length}`);
    }
    if (!sets.length) return;
    await client.query(`UPDATE usuarios SET ${sets.join(", ")} WHERE id = $1`, params);
}

export async function atualizarSenha(id, senhaHash) {
    await query("UPDATE usuarios SET senha_hash = $2 WHERE id = $1", [id, senhaHash]);
}
