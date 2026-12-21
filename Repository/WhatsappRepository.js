import { query } from "../Config/database.js";

/** Cria um envio pendente. Aceita client de transação ou usa o pool. */
export async function criarPendente(inscricaoId, client = null) {
    const executor = client ?? { query };
    const { rows } = await executor.query(
        `INSERT INTO envios_whatsapp (inscricao_id, status, proxima_tentativa_em)
         VALUES ($1, 'pendente', now())
         RETURNING *`,
        [inscricaoId],
    );
    return rows[0];
}
