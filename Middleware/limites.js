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
