import { env } from "../Config/env.js";
import ExternalServiceError from "../Exceptions/ExternalServiceError.js";

/*
 * Cliente da API de webhook do Bot Conversa.
 * Base: https://backend.botconversa.com.br/api/v1/webhook/ — cabeçalho API-KEY.
 * As mensagens de erro não levam telefone nem nome: vão para envios_whatsapp.erro e para o log.
 */

export function estaConfigurado() {
    return Boolean(env.botconversa.apiKey && env.botconversa.flowId);
}

async function chamar(metodo, caminho, corpo, descricao) {
    let res;
    try {
        res = await fetch(`${env.botconversa.baseUrl}${caminho}`, {
            method: metodo,
            headers: {
                "API-KEY": env.botconversa.apiKey,
                accept: "application/json",
                ...(corpo ? { "Content-Type": "application/json" } : {}),
            },
            body: corpo ? JSON.stringify(corpo) : undefined,
            signal: AbortSignal.timeout(15000),
        });
    } catch (error) {
        const motivo = error.name === "TimeoutError" ? "tempo esgotado" : "falha de conexão";
        throw new ExternalServiceError("Bot Conversa", `${descricao}: ${motivo}`);
    }
    return res;
}

async function lerJson(res, descricao) {
    try {
        return await res.json();
    } catch {
        throw new ExternalServiceError("Bot Conversa", `${descricao}: resposta inválida`, res.status);
    }
}

/** Busca o contato pelo telefone; se não existir, cria. Retorna o subscriber_id. */
export async function buscarOuCriarContato({ telefone, nome, sobrenome }) {
    const busca = await chamar("GET", `/subscriber/get_by_phone/${telefone}/`, null, "Buscar contato");
    if (busca.ok) {
        const contato = await lerJson(busca, "Buscar contato");
        if (contato?.id) return String(contato.id);
    } else if (busca.status !== 404) {
        throw new ExternalServiceError("Bot Conversa", "Buscar contato", busca.status);
    }

    const criacao = await chamar("POST", "/subscriber/", {
        phone: telefone,
        first_name: nome,
        last_name: sobrenome,
    }, "Criar contato");
    if (!criacao.ok) throw new ExternalServiceError("Bot Conversa", "Criar contato", criacao.status);
    const contato = await lerJson(criacao, "Criar contato");
    if (!contato?.id) throw new ExternalServiceError("Bot Conversa", "Criar contato: resposta sem id", criacao.status);
    return String(contato.id);
}

/** Preenche os campos personalizados do contato (só os que têm id configurado). */
export async function preencherCampos(subscriberId, valores) {
    for (const [campo, valor] of Object.entries(valores)) {
        const campoId = env.botconversa.campos[campo];
        if (!campoId) continue;
        const res = await chamar(
            "POST",
            `/subscriber/${subscriberId}/custom_fields/${campoId}/`,
            { value: valor ?? "" },
            `Preencher campo ${campo}`,
        );
        if (!res.ok) throw new ExternalServiceError("Bot Conversa", `Preencher campo ${campo}`, res.status);
    }
}

/** Dispara o fluxo da mensagem de confirmação. */
export async function enviarFluxo(subscriberId) {
    const fluxo = Number(env.botconversa.flowId);
    const res = await chamar(
        "POST",
        `/subscriber/${subscriberId}/send_flow/`,
        { flow: Number.isNaN(fluxo) ? env.botconversa.flowId : fluxo },
        "Disparar fluxo",
    );
    if (!res.ok) throw new ExternalServiceError("Bot Conversa", "Disparar fluxo", res.status);
}
