import * as z from "zod";
import { inteiroPositivo, texto } from "./comuns.js";

export const STATUS_CURSO = ["aberto", "lotado", "encerrado"];

const hora = z.string({ error: "Informe o horário" })
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Use o formato HH:mm" });

/** Campo opcional em que "" ou null significam "sem valor". */
function anulavel(schema) {
    return z.preprocess(
        (v) => (v === "" || (typeof v === "string" && v.trim() === "") ? null : v),
        schema.nullable(),
    ).optional();
}

const campos = {
    nome: texto("o nome", 3, 120),
    descricao: anulavel(z.string({ error: "Deve ser um texto" }).trim().max(2000, { error: "Deve ter no máximo 2.000 caracteres" })),
    dias_semana: texto("os dias da semana", 1, 80),
    horario_inicio: hora,
    horario_fim: hora,
    carga_horaria: anulavel(inteiroPositivo("Deve ser um número inteiro de horas maior que zero", 32767)),
    local: texto("o local", 1, 160),
    vagas: anulavel(inteiroPositivo("Deve ser um número inteiro maior que zero", 32767)),
};

export const MENSAGEM_HORARIO = "Deve ser depois do horário de início";

export const CursoCriacao = z.object(campos).refine(
    (c) => c.horario_fim > c.horario_inicio,
    { path: ["horario_fim"], error: MENSAGEM_HORARIO },
);

/** Edição: qualquer subconjunto dos campos de criação. */
export const CursoEdicao = z.object(campos).partial();

export const StatusCurso = z.object({
    status: z.enum(STATUS_CURSO, { error: "Use aberto, lotado ou encerrado" }),
});
