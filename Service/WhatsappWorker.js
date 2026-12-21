import { env } from "../Config/env.js";
import * as WhatsappRepository from "../Repository/WhatsappRepository.js";
import * as BotConversa from "./BotConversaClient.js";
import ExternalServiceError from "../Exceptions/ExternalServiceError.js";
import { aoNovoEnvio } from "./WhatsappQueue.js";
import { formatarHora } from "../Util/datas.js";

/**
 * Política de novas tentativas: a primeira tentativa sai na hora; se falhar,
 * tenta de novo depois de 1, 5 e 15 minutos. Falhando a última, o envio fica 'falhou'.
 */
export const ESPERAS_MINUTOS = [1, 5, 15];
export const MAX_TENTATIVAS = ESPERAS_MINUTOS.length + 1;

async function processarEnvio(envio) {
    const dados = await WhatsappRepository.buscarDadosDoEnvio(envio.id);
    if (!dados) return; // inscrição apagada no meio do caminho

    if (dados.inscricao_status !== "ativa") {
        await WhatsappRepository.registrarFalha(envio.id, "Inscrição cancelada antes do envio", null, { contarTentativa: false });
        return;
    }

    try {
        let subscriberId = envio.subscriber_id;
        if (!subscriberId) {
            subscriberId = await BotConversa.buscarOuCriarContato({
                telefone: dados.telefone, nome: dados.nome, sobrenome: dados.sobrenome,
            });
            await WhatsappRepository.salvarSubscriber(envio.id, subscriberId);
        }
        await BotConversa.preencherCampos(subscriberId, {
            aluno_nome: `${dados.nome} ${dados.sobrenome}`,
            curso_nome: dados.curso_nome,
            curso_dias_semana: dados.dias_semana,
            curso_horario_inicio: formatarHora(dados.horario_inicio),
            curso_horario_fim: formatarHora(dados.horario_fim),
            curso_local: dados.local,
        });
        await BotConversa.enviarFluxo(subscriberId);
        await WhatsappRepository.marcarEnviado(envio.id);
        console.log(`[whatsapp] Envio #${envio.id} enviado.`);
    } catch (error) {
        const mensagem = error instanceof ExternalServiceError ? error.message : `Erro interno: ${error.name}`;
        if (!(error instanceof ExternalServiceError)) {
            console.error(`[whatsapp] Erro inesperado no envio #${envio.id}:`, error.message);
        }
        const tentativas = envio.tentativas + 1;
        const espera = tentativas < MAX_TENTATIVAS ? ESPERAS_MINUTOS[tentativas - 1] : null;
        await WhatsappRepository.registrarFalha(envio.id, mensagem, espera);
        console.warn(`[whatsapp] Envio #${envio.id} falhou (tentativa ${tentativas}/${MAX_TENTATIVAS}): ${mensagem}`
            + (espera ? ` — nova tentativa em ${espera} min` : " — desistindo"));
    }
}

/** Processa os envios pendentes cuja hora chegou. Retorna quantos foram processados. */
export async function processarFila({ limite = 20 } = {}) {
    if (!BotConversa.estaConfigurado()) return 0;
    let processados = 0;
    while (processados < limite) {
        const envio = await WhatsappRepository.reservarProximo();
        if (!envio) break;
        await processarEnvio(envio);
        processados++;
    }
    return processados;
}

let timer = null;
let rodando = null;

function ciclo() {
    if (rodando) return rodando;
    rodando = processarFila()
        .catch((error) => console.error("[whatsapp] Erro no ciclo da fila:", error.message))
        .finally(() => { rodando = null; });
    return rodando;
}

/** Inicia o processo em segundo plano (chamado pelo index.js). */
export function iniciarWorker() {
    if (!env.worker.enabled || timer) return;
    if (!BotConversa.estaConfigurado()) {
        console.warn("[whatsapp] Bot Conversa não configurado: worker desligado, envios ficam pendentes.");
        return;
    }
    aoNovoEnvio(ciclo);
    timer = setInterval(ciclo, env.worker.intervalMs);
    timer.unref();
    ciclo();
    console.log(`[whatsapp] Worker ativo (a cada ${env.worker.intervalMs / 1000}s).`);
}

export async function pararWorker() {
    if (timer) clearInterval(timer);
    timer = null;
    aoNovoEnvio(null);
    await rodando;
}
