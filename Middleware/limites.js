import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import RateLimited from "../Exceptions/RateLimited.js";

function limite({ minutos, max, mensagem, ...opcoes }) {
    return rateLimit({
        windowMs: minutos * 60 * 1000,
        limit: max,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        handler: (req, res, next) => next(new RateLimited(mensagem)),
        ...opcoes,
    });
}

/** Visitas: só contra abuso (o front manda uma por carregamento de página). */
export const limiteEventos = limite({
    minutos: 1,
    max: 60,
    mensagem: "Muitas requisições. Tente novamente em instantes.",
});

/** POST /api/public/inscricoes: 10 por IP a cada 10 min. */
export const limiteInscricoes = limite({
    minutos: 10,
    max: Number(process.env.LIMITE_INSCRICOES_POR_IP || 10),
    mensagem: "Muitas inscrições deste dispositivo. Tente novamente em alguns minutos.",
    keyGenerator: (req) => ipKeyGenerator(req.ip),
});

/** Login: 5 tentativas sem sucesso por e-mail + IP a cada 15 min. */
export const limiteLogin = limite({
    minutos: 15,
    max: 5,
    mensagem: "Muitas tentativas de login. Aguarde 15 minutos e tente novamente.",
    skipSuccessfulRequests: true,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${String(req.body?.email ?? "").trim().toLowerCase()}`,
});
