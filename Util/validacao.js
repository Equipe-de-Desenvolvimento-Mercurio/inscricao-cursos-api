import BadRequest from "../Exceptions/BadRequest.js";

/** Converte os issues do zod em { campo: "motivo" } (primeira mensagem de cada campo). */
export function camposDoErro(error) {
    const fields = {};
    for (const issue of error.issues) {
        const campo = issue.path.length ? issue.path.join(".") : "_";
        if (!(campo in fields)) fields[campo] = issue.message;
    }
    return fields;
}

/** Valida `dados` com o schema; em caso de erro lança 400 VALIDATION_ERROR com `fields`. */
export function validar(schema, dados, mensagem = "Verifique os campos informados") {
    const resultado = schema.safeParse(dados ?? {});
    if (!resultado.success) {
        throw new BadRequest(mensagem, camposDoErro(resultado.error));
    }
    return resultado.data;
}

/** Lê um id numérico da rota. */
export function lerId(valor, campo = "id") {
    if (!/^\d{1,9}$/.test(String(valor)) || Number(valor) < 1) {
        throw new BadRequest("Identificador inválido", { [campo]: "Deve ser um número inteiro positivo" });
    }
    return Number(valor);
}

/** Escapa %, _ e \ para uso seguro dentro de LIKE. */
export function escaparLike(texto) {
    return String(texto).replace(/[\\%_]/g, (c) => `\\${c}`);
}
