import { env } from "../Config/env.js";
import Forbidden from "../Exceptions/Forbidden.js";

/**
 * Em produção, recusa requisições que não chegaram por HTTPS.
 * Atrás de proxy (Render, Railway, Nginx...) depende de TRUST_PROXY para ler X-Forwarded-Proto.
 */
export function exigirHttps(req, res, next) {
    if (env.forceHttps && !req.secure) {
        return next(new Forbidden("Use HTTPS"));
    }
    next();
}

/** Log de acesso sem query string, corpo, cookies ou cabeçalhos (podem ter dados pessoais). */
export function registrarRequisicao(req, res, next) {
    if (env.isTest) return next();
    const inicio = process.hrtime.bigint();
    res.on("finish", () => {
        const ms = Number(process.hrtime.bigint() - inicio) / 1e6;
        console.log(`${req.method} ${req.baseUrl}${req.path} ${res.statusCode} ${ms.toFixed(0)}ms`);
    });
    next();
}
