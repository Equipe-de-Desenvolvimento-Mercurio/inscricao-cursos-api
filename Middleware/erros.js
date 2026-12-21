import AppError from "../Exceptions/AppError.js";
import BadRequest from "../Exceptions/BadRequest.js";
import Conflict from "../Exceptions/Conflict.js";
import NotFound from "../Exceptions/NotFound.js";

export function rotaNaoEncontrada(req, res, next) {
    next(new NotFound("Rota não encontrada"));
}

// eslint-disable-next-line no-unused-vars
export function tratarErros(err, req, res, next) {
    let erro = err;

    if (!(erro instanceof AppError)) {
        if (err.type === "entity.parse.failed") {
            erro = new BadRequest("JSON inválido no corpo da requisição");
        } else if (err.type === "entity.too.large") {
            erro = new BadRequest("Corpo da requisição muito grande");
        } else if (err.code === "23505") {
            // Violação de unicidade que escapou das verificações do serviço.
            erro = new Conflict("Registro duplicado");
        } else {
            // Loga só nome, código e mensagem: o `detail` do Postgres pode conter dados pessoais.
            console.error(`[erro] ${req.method} ${req.path}:`, err.name, err.code ?? "", err.message);
            if (err.stack && process.env.NODE_ENV !== "production") console.error(err.stack);
            erro = new AppError(500, "INTERNAL_ERROR", "Erro interno. Tente novamente em instantes.");
        }
    }

    if (res.headersSent) return;
    res.status(erro.status).json(erro.toJSON());
}
