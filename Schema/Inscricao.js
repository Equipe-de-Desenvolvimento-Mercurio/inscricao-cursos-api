import * as z from "zod";
import { inteiroPositivo, origem, sessao, texto } from "./comuns.js";
import { normalizarTelefone } from "../Util/telefone.js";

export const telefone = z.string({ error: "Informe o telefone" })
    .transform(normalizarTelefone)
    .refine((v) => v !== null, { error: "Informe um celular válido com DDD, ex.: (11) 98765-4321" });

/** Inscrição feita pela página pública. */
const Inscricao = z.object({
    curso_id: inteiroPositivo("Escolha um curso"),
    nome: texto("o nome", 2, 80),
    sobrenome: texto("o sobrenome", 2, 120),
    telefone,
    consentimento_lgpd: z.literal(true, { error: "É preciso aceitar o uso dos dados para se inscrever" }),
    origem,
    captcha_token: z.string({ error: "Confirme que você não é um robô" })
        .trim()
        .min(1, { error: "Confirme que você não é um robô" })
        .max(4096, { error: "Token do captcha inválido" }),
    sessao: sessao.optional().transform((v) => v ?? null),
});

/** Edição pela secretaria: qualquer subconjunto dos campos. */
export const InscricaoEdicao = z.object({
    nome: texto("o nome", 2, 80).optional(),
    sobrenome: texto("o sobrenome", 2, 120).optional(),
    telefone: telefone.optional(),
    curso_id: inteiroPositivo("Escolha um curso").optional(),
    forcar: z.boolean({ error: "Deve ser true ou false" }).optional().default(false),
});

export default Inscricao;
