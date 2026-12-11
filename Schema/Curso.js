import * as z from "zod";

const Curso = z.object({
    nome: z.string({ error: "O nome deve ser um texto" })
        .trim()
        .min(3, { error: "O nome deve ter pelo menos 3 caracteres" })
        .max(120, { error: "O nome deve ter no máximo 120 caracteres" }),
    descricao: z.string({ error: "A descrição deve ser um texto" })
        .trim()
        .min(1, { error: "A descrição é obrigatória" }),
    dias_semana: z.string({ error: "Os dias da semana devem ser um texto" })
        .trim()
        .min(1, { error: "Informe os dias da semana" }),
    horario_inicio: z.string({ error: "O horário de início deve ser um texto" })
        .regex(
            /^([01]\d|2[0-3]):([0-5]\d)$/,
            "Informe um horário válido no formato HH:MM"
        ),
    horario_fim: z.string({ error: "O horário de fim deve ser um texto" })
        .regex(
            /^([01]\d|2[0-3]):([0-5]\d)$/,
            "Informe um horário válido no formato HH:MM"
        ),
    carga_horaria: z.int({ error: "A carga horária deve ser um número inteiro" }),
    local: z.string({ error: "O local deve ser um texto" })
        .trim()
        .min(1, { error: "O local é obrigatório" }),
    vagas: z.int({ error: "O número de vagas deve ser um número inteiro" })
});

export default Curso;   