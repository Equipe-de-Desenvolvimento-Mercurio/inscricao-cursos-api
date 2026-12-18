import * as RegistrationRepository from "../Repository/RegistrationRepository.js";
import * as CourseRepository from "../Repository/CourseRepository.js";
import Inscricao from "../Schema/Inscricao.js";
import BadRequest from "../Exceptions/BadRequest.js";
import NotFound from "../Exceptions/NotFound.js";
import Conflict from "../Exceptions/Conflict.js";
import ExternalServiceError from "../Exceptions/ExternalServiceError.js";
import {inscricao} from "../Util/EventHandler.js";

const headers = {
    "Content-Type": "application/json",
    "API-KEY": process.env.WHATSAPP_TOKEN
};

export async function criarInscricao(body){
    if (!Inscricao.safeParse(body).success) {
        throw new BadRequest("Dados de inscrição inválidos");
    }
    const registration =  await RegistrationRepository.buscarInscricaoPorCursoEEmailETelefone(body.curso_id, body.email, body.telefone)
    if (registration.rowCount > 0) {
        throw new Conflict("Já existe uma inscrição para este curso");
    }
    const curso =(await CourseRepository.buscarCursoPorIdEStatus(body.curso_id, "aberto"));
    await atualizarVagasDisponiveis(body.curso_id, curso.rows[0]);

    await enviarMensagemWhatsApp(body, curso.rows[0]);

    await inscricao("default", "nada")

    await RegistrationRepository.cadastrarInscricao({
        nome: body.nome,
        sobrenome: body.sobrenome,
        telefone: body.telefone,
        curso_id: body.curso_id,
        lgpd: body.lgpd,
        origem: body.origem
    })

}

async function atualizarVagasDisponiveis(curso) {
    console.log("Atualizando vagas disponíveis para o curso:", curso);
    const curso_id = curso;
    if (curso.rowCount === 0) {
        throw new NotFound("Curso não encontrado ou não está aberto para inscrições");
    }
    const inscricoesCount = await RegistrationRepository.contarInscricoesPorCurso(curso_id);
    if (inscricoesCount >= curso.vagas) {
        await CourseRepository.atualizarStatusCurso(curso_id, "fechado");
        throw new Conflict("Não há vagas disponíveis para este curso");
    }
    return;
}

export async function enviarMensagemWhatsApp(inscricao, curso) {
    const subscriber = await buscarSubscriber(inscricao.telefone);
    await atualizarCamposCustomizados(subscriber.id, curso, headers);

    const url = `https://backend.botconversa.com.br/api/v1/webhook/subscriber/${subscriber.id}/send_flow/`;
    let response;

    console.debug("[BotConversa] Enviando fluxo de WhatsApp.");
    try {
        response = await fetch(url, {
            method: "POST",
            headers: headers,
            body: JSON.stringify({
                flow: process.env.WHATSAPP_FLOW_ID
            })
        });
    } catch (error) {
        console.error("[BotConversa] Falha de conexão ao enviar fluxo.", {
            error: error.name
        });
        throw new ExternalServiceError(
            "BotConversa",
            "Erro ao enviar a mensagem via WhatsApp: falha de conexão",
            null
        );
    }

    if (!response.ok) {
        console.error("[BotConversa] Erro ao enviar fluxo.", {
            status: response.status
        });
        throw new ExternalServiceError(
            "BotConversa",
            "Erro ao enviar a mensagem via WhatsApp",
            response.status
        );
    }

    console.debug("[BotConversa] Fluxo enviado.", {
        status: response.status
    });
}

async function atualizarCamposCustomizados(subscriberId, curso, headers) {
    const customFields = {
        curso_nome: curso.nome,
        curso_dias_semana: curso.dias_semana,
        curso_horario_inicio: curso.horario_inicio,
        curso_horario_fim: curso.horario_fim,
        curso_local: curso.local
    };

    const fieldsIds = {
        curso_nome: process.env.WHATSAPP_CUSTOM_FIELD_CURSO_NOME_ID,
        curso_dias_semana: process.env.WHATSAPP_CUSTOM_FIELD_CURSO_DIAS_ID,
        curso_horario_inicio: process.env.WHATSAPP_CUSTOM_FIELD_CURSO_HORARIO_INICIO_ID,
        curso_horario_fim: process.env.WHATSAPP_CUSTOM_FIELD_CURSO_HORARIO_FIM_ID,
        curso_local: process.env.WHATSAPP_CUSTOM_FIELD_CURSO_LOCAL_ID
    }

    for (const [campo, campoValor] of Object.entries(customFields)) {
        const campoId = fieldsIds[campo];
        const url = `https://backend.botconversa.com.br/api/v1/webhook/subscriber/${subscriberId}/custom_fields/${campoId}/`;
        let response;

        console.log("Atualizando campo customizado:", campo, "com valor:", campoValor);

        console.debug("[BotConversa] Atualizando campo customizado.", {
            campo
        });
        try {
            response = await fetch(url, {
                method: "POST",
                headers: {
                    ...headers,
                    accept: "application/json"
                },
                body: JSON.stringify({
                    value: campoValor
                })
            });
        } catch (error) {
            console.error("[BotConversa] Falha de conexão ao atualizar campo customizado.", {
                campo,
                error: error.name
            });
            throw new ExternalServiceError(
                "BotConversa",
                "Erro ao atualizar o campo customizado via WhatsApp: falha de conexão",
                null
            );
        }

        if (!response.ok) {
            console.error("[BotConversa] Erro ao atualizar campo customizado.", {
                campo,
                status: response.status
            });
            throw new ExternalServiceError(
                "BotConversa",
                "Erro ao atualizar o campo customizado via WhatsApp",
                response.status
            );
        }

        console.debug("[BotConversa] Campo customizado atualizado.", {
            campo,
            status: response.status
        });
    }

}

async function buscarSubscriber(telefone) {
    const url = `https://backend.botconversa.com.br/api/v1/webhook/subscriber/get_by_phone/${telefone}/`;
    let response;

    console.debug("[BotConversa] Buscando contato por telefone.");
    try {
        response = await fetch(url, {
            method: "GET",
            headers: {
                ...headers,
                accept: "application/json"
            }
        });
    } catch (error) {
        console.error("[BotConversa] Falha de conexão ao buscar contato.", {
            error: error.name
        });
        throw new ExternalServiceError(
            "BotConversa",
            "Erro ao buscar o contato no WhatsApp: falha de conexão",
            null
        );
    }

    if (!response.ok) {
        console.error("[BotConversa] Erro ao buscar contato.", {
            status: response.status
        });
        throw new ExternalServiceError(
            "BotConversa",
            "Erro ao buscar o contato no WhatsApp",
            response.status
        );
    }

    try {
        const subscriber = await response.json();
        console.debug("[BotConversa] Contato encontrado.", {
            status: response.status
        });
        return subscriber;
    } catch (error) {
        console.error("[BotConversa] Resposta de busca inválida.", {
            status: response.status,
            error: error.name
        });
        throw new ExternalServiceError(
            "BotConversa",
            "Erro ao interpretar a resposta da API",
            response.status
        );
    }
}