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

/**
 * Reserva o próximo envio pendente cuja hora chegou. A reserva empurra
 * proxima_tentativa_em em 10 min: se o processo cair no meio, o envio volta à fila.
 * SKIP LOCKED permite mais de uma instância da API sem enviar duas vezes.
 */
export async function reservarProximo() {
    const { rows } = await query(
        `UPDATE envios_whatsapp
         SET proxima_tentativa_em = now() + interval '10 minutes', atualizado_em = now()
         WHERE id = (
             SELECT id FROM envios_whatsapp
             WHERE status = 'pendente' AND proxima_tentativa_em <= now()
             ORDER BY proxima_tentativa_em, id
             LIMIT 1
             FOR UPDATE SKIP LOCKED
         )
         RETURNING *`,
    );
    return rows[0] ?? null;
}

/** Dados da inscrição e do curso necessários para a mensagem. */
export async function buscarDadosDoEnvio(envioId) {
    const { rows } = await query(
        `SELECT i.id AS inscricao_id, i.nome, i.sobrenome, i.telefone, i.status AS inscricao_status,
                c.nome AS curso_nome, c.dias_semana, c.horario_inicio, c.horario_fim, c.local
         FROM envios_whatsapp e
         JOIN inscricoes i ON i.id = e.inscricao_id
         JOIN cursos c ON c.id = i.curso_id
         WHERE e.id = $1`,
        [envioId],
    );
    return rows[0] ?? null;
}

export async function salvarSubscriber(envioId, subscriberId) {
    await query(
        "UPDATE envios_whatsapp SET subscriber_id = $2, atualizado_em = now() WHERE id = $1",
        [envioId, subscriberId],
    );
}

export async function marcarEnviado(envioId) {
    await query(
        `UPDATE envios_whatsapp
         SET status = 'enviado', tentativas = tentativas + 1, enviado_em = now(), erro = NULL, atualizado_em = now()
         WHERE id = $1`,
        [envioId],
    );
}

/** Falha numa tentativa: reagenda (esperaMinutos) ou encerra como falhou (esperaMinutos = null). */
export async function registrarFalha(envioId, erro, esperaMinutos, { contarTentativa = true } = {}) {
    await query(
        `UPDATE envios_whatsapp
         SET tentativas = tentativas + $4,
             erro = $2,
             status = CASE WHEN $3::int IS NULL THEN 'falhou'::status_envio ELSE 'pendente'::status_envio END,
             proxima_tentativa_em = CASE WHEN $3::int IS NULL THEN proxima_tentativa_em
                                         ELSE now() + make_interval(mins => $3::int) END,
             atualizado_em = now()
         WHERE id = $1`,
        [envioId, String(erro).slice(0, 1000), esperaMinutos, contarTentativa ? 1 : 0],
    );
}

export async function listarPorInscricao(inscricaoId) {
    const { rows } = await query(
        "SELECT * FROM envios_whatsapp WHERE inscricao_id = $1 ORDER BY criado_em DESC, id DESC",
        [inscricaoId],
    );
    return rows;
}

/** Último envio criado nos últimos `minutos` minutos (limite de reenvio). */
export async function envioRecente(client, inscricaoId, minutos) {
    const { rows } = await client.query(
        `SELECT id FROM envios_whatsapp
         WHERE inscricao_id = $1 AND criado_em > now() - make_interval(mins => $2::int)
         LIMIT 1`,
        [inscricaoId, minutos],
    );
    return rows[0] ?? null;
}
