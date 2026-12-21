import crypto from "node:crypto";
import * as UserRepository from "../Repository/UserRepository.js";
import Unauthenticated from "../Exceptions/Unauthenticated.js";
import Forbidden from "../Exceptions/Forbidden.js";
import { destruir } from "./sessao.js";

/** Exige sessão de usuário ativo; coloca o usuário em req.usuario. */
export async function exigirLogin(req, res, next) {
    const usuarioId = req.session?.userId;
    if (!usuarioId) throw new Unauthenticated();

    const usuario = await UserRepository.buscarPorId(usuarioId);
    if (!usuario || !usuario.ativo) {
        await destruir(req);
        throw new Unauthenticated("Sessão encerrada. Faça login novamente.");
    }
    req.usuario = usuario;
    if (req.session.csrfToken) res.set("X-CSRF-Token", req.session.csrfToken);
    next();
}

const METODOS_SEGUROS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Proteção contra CSRF (o cookie usa SameSite=None): POST, PATCH e DELETE precisam
 * do cabeçalho X-CSRF-Token igual ao token da sessão, que o front recebe no login,
 * em GET /api/auth/me e em GET /api/auth/csrf (cabeçalho X-CSRF-Token).
 */
export function exigirCsrf(req, res, next) {
    if (METODOS_SEGUROS.has(req.method)) return next();
    const esperado = req.session?.csrfToken;
    const recebido = req.get("X-CSRF-Token");
    const valido = esperado && recebido
        && esperado.length === recebido.length
        && crypto.timingSafeEqual(Buffer.from(esperado), Buffer.from(recebido));
    if (!valido) throw new Forbidden("Token CSRF ausente ou inválido. Recarregue a página.");
    next();
}
