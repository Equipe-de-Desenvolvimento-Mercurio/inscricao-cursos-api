import { withTransaction } from "../Config/database.js";
import * as RegistrationRepository from "../Repository/RegistrationRepository.js";
import * as EventsRepository from "../Repository/EventsRepository.js";
import * as WhatsappRepository from "../Repository/WhatsappRepository.js";
import Inscricao from "../Schema/Inscricao.js";
import BadRequest from "../Exceptions/BadRequest.js";
import Conflict from "../Exceptions/Conflict.js";
import { validar } from "../Util/validacao.js";
import { verificarCaptcha } from "../Util/captcha.js";
import { formatarHora } from "../Util/datas.js";
import { notificarNovoEnvio } from "./WhatsappQueue.js";

export const MENSAGEM_DUPLICADA = "Você já está inscrito neste curso";

export function mensagemCursoFechado(status) {
    return status === "lotado"
        ? "Este curso está lotado. Não há mais vagas disponíveis."
        : "As inscrições para este curso estão encerradas.";
}

export function ehDuplicidade(error) {
    return error?.code === "23505" && error.constraint === RegistrationRepository.INDICE_DUPLICIDADE;
}

/**
 * Inscrição pela página pública.
 * A linha do curso fica travada (SELECT ... FOR UPDATE) durante a transação, então duas
 * inscrições simultâneas na última vaga são processadas uma depois da outra.
 */
export async function criarInscricaoPublica(body, ip) {
    const dados = validar(Inscricao, body);
    await verificarCaptcha(dados.captcha_token, ip);

    let resultado;
    try {
        resultado = await withTransaction(async (client) => {
            const curso = await RegistrationRepository.travarCurso(client, dados.curso_id);
            if (!curso) {
                throw new BadRequest("Curso não encontrado", { curso_id: "Curso não encontrado" });
            }
            if (await RegistrationRepository.existeAtiva(client, { cursoId: curso.id, telefone: dados.telefone })) {
                throw new Conflict(MENSAGEM_DUPLICADA);
            }
            if (curso.status !== "aberto") {
                throw new Conflict(mensagemCursoFechado(curso.status));
            }

            const inscritos = await RegistrationRepository.contarAtivas(client, curso.id);
            if (curso.vagas !== null && inscritos >= curso.vagas) {
                // Estado inconsistente (aberto sem vaga): corrige e recusa depois do commit.
                await RegistrationRepository.atualizarStatusCurso(client, curso.id, "lotado");
                return { recusar: mensagemCursoFechado("lotado") };
            }

            const inscricao = await RegistrationRepository.inserir(client, dados);
            if (curso.vagas !== null && inscritos + 1 >= curso.vagas) {
                await RegistrationRepository.atualizarStatusCurso(client, curso.id, "lotado");
            }
            await EventsRepository.registrarInscricao(client, {
                curso_id: curso.id, origem: dados.origem, sessao: dados.sessao,
            });
            await WhatsappRepository.criarPendente(inscricao.id, client);
            return { inscricao, curso };
        });
    } catch (error) {
        if (ehDuplicidade(error)) throw new Conflict(MENSAGEM_DUPLICADA);
        throw error;
    }

    if (resultado.recusar) throw new Conflict(resultado.recusar);

    // O envio é assíncrono: a resposta não espera o Bot Conversa.
    notificarNovoEnvio();

    const { inscricao, curso } = resultado;
    return {
        id: inscricao.id,
        nome: inscricao.nome,
        curso: {
            nome: curso.nome,
            dias_semana: curso.dias_semana,
            horario_inicio: formatarHora(curso.horario_inicio),
            horario_fim: formatarHora(curso.horario_fim),
            local: curso.local,
        },
        criado_em: inscricao.criado_em,
    };
}
