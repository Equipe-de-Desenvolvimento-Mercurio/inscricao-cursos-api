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
