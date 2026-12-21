import * as z from "zod";

export const ORIGENS = ["whatsapp", "instagram", "cartaz", "site", "outro"];

/** Texto obrigatório: tira espaços das pontas e junta espaços repetidos. */
export function texto(rotulo, min, max) {
    return z.string({ error: `Informe ${rotulo}` })
        .transform((v) => v.trim().replace(/\s+/g, " "))
        .pipe(z.string()
            .min(min, { error: `Deve ter pelo menos ${min} caracteres` })
            .max(max, { error: `Deve ter no máximo ${max} caracteres` }));
}

/** Inteiro positivo; aceita também número em texto ("3"). */
export function inteiroPositivo(mensagem, max = 2147483647) {
    return z.coerce.number({ error: mensagem })
        .int({ error: mensagem })
        .positive({ error: mensagem })
        .max(max, { error: `Deve ser no máximo ${max}` });
}

/**
 * Origem vinda do ?origem= do link. Valor fora da lista vira "outro" para não
 * bloquear uma inscrição por causa de um link mal escrito; vazio vira null.
 */
export const origem = z.preprocess(
    (v) => {
        if (v === undefined || v === null) return null;
        const t = String(v).trim().toLowerCase();
        if (!t) return null;
        return ORIGENS.includes(t) ? t : "outro";
    },
    z.enum(ORIGENS).nullable(),
).optional().transform((v) => v ?? null);

export const sessao = z.string({ error: "Informe a sessão" })
    .trim()
    .min(1, { error: "Informe a sessão" })
    .max(64, { error: "Deve ter no máximo 64 caracteres" });
