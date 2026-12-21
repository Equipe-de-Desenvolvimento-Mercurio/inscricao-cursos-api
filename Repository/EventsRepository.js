import { query } from "../Config/database.js";

/**
 * Registra uma visita, a menos que a mesma sessão já tenha visitado nos últimos 30 min.
 * Curso inexistente é gravado como null. Retorna true se gravou.
 */
export async function registrarVisita({ curso_id, origem, sessao }) {
    const { rowCount } = await query(
        `INSERT INTO eventos_pagina (tipo, curso_id, origem, sessao)
         SELECT 'visita', (SELECT id FROM cursos WHERE id = $1::int), $2::varchar, $3::varchar
         WHERE NOT EXISTS (
             SELECT 1 FROM eventos_pagina
             WHERE sessao = $3::varchar AND tipo = 'visita' AND criado_em > now() - interval '30 minutes'
         )`,
        [curso_id, origem, sessao],
    );
    return rowCount > 0;
}

/** Evento de inscrição, gravado na mesma transação da inscrição. */
export async function registrarInscricao(client, { curso_id, origem, sessao }) {
    await client.query(
        "INSERT INTO eventos_pagina (tipo, curso_id, origem, sessao) VALUES ('inscricao', $1, $2, $3)",
        [curso_id, origem, sessao],
    );
}
