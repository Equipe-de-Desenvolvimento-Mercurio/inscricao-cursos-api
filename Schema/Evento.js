import * as z from "zod";
import { inteiroPositivo, origem, sessao } from "./comuns.js";

const Evento = z.object({
    tipo: z.literal("visita", { error: "Só o tipo 'visita' é aceito" }),
    curso_id: z.preprocess((v) => (v === "" ? null : v), inteiroPositivo("Curso inválido").nullable())
        .optional()
        .transform((v) => v ?? null),
    origem,
    sessao,
});

export default Evento;
