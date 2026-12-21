import { env } from "../Config/env.js";
import { withTransaction } from "../Config/database.js";
import * as RegistrationRepository from "../Repository/RegistrationRepository.js";
import * as CourseRepository from "../Repository/CourseRepository.js";
import * as WhatsappRepository from "../Repository/WhatsappRepository.js";
import { InscricaoEdicao } from "../Schema/Inscricao.js";
import BadRequest from "../Exceptions/BadRequest.js";
import Conflict from "../Exceptions/Conflict.js";
import NotFound from "../Exceptions/NotFound.js";
import RateLimited from "../Exceptions/RateLimited.js";
import { validar, escaparLike, lerId } from "../Util/validacao.js";
import { lerPaginacao, respostaPaginada } from "../Util/paginacao.js";
import { lerData } from "../Util/datas.js";
import { paraAdmin as cursoParaAdmin } from "./CourseService.js";
import { ehDuplicidade } from "./RegistrationService.js";
import { notificarNovoEnvio } from "./WhatsappQueue.js";

const STATUS_INSCRICAO = ["ativa", "cancelada"];
const MINUTOS_ENTRE_REENVIOS = 5;
const MENSAGEM_DUPLICADA_ADMIN = "Já existe uma inscrição ativa com este telefone neste curso.";

const ORDENACAO_INSCRICOES = {
    criado_em: "i.criado_em",
    nome: "i.nome",
    sobrenome: "i.sobrenome",
    status: "i.status",
    curso: "c.nome",
};

export function envioParaResposta(envio) {
    return {
        id: envio.id,
        status: envio.status,
        tentativas: envio.tentativas,
        erro: envio.erro,
        subscriber_id: envio.subscriber_id,
        criado_em: envio.criado_em,
        enviado_em: envio.enviado_em,
        proxima_tentativa_em: envio.status === "pendente" ? envio.proxima_tentativa_em : null,
    };
}

function itemDaLista(i) {
    return {
        id: i.id,
        nome: i.nome,
        sobrenome: i.sobrenome,
        telefone: i.telefone,
        curso: { id: i.curso_id, nome: i.curso_nome },
        status: i.status,
        origem: i.origem,
        criado_em: i.criado_em,
        whatsapp_status: i.whatsapp_status ?? null,
    };
}

export async function listarInscricoes(query) {
    const pag = lerPaginacao(query, {
        camposOrdenacao: ORDENACAO_INSCRICOES, ordenacaoPadrao: "criado_em:desc", desempate: "i.id DESC",
    });
    const status = query.status ? String(query.status) : undefined;
    if (status && !STATUS_INSCRICAO.includes(status)) {
        throw new BadRequest("Filtro inválido", { status: "Use ativa ou cancelada" });
    }
    const de = lerData(query.de, "de");
    const ate = lerData(query.ate, "ate");
    if (de && ate && de > ate) throw new BadRequest("Período inválido", { ate: "Deve ser igual ou posterior a 'de'" });

    const buscaBruta = String(query.busca ?? "").trim();
    const digitos = buscaBruta.replace(/\D/g, "");

    const { rows, total } = await RegistrationRepository.listarAdmin({
        busca: buscaBruta ? escaparLike(buscaBruta) : undefined,
        buscaDigitos: digitos.length >= 3 ? digitos : undefined,
        curso_id: query.curso_id !== undefined && query.curso_id !== "" ? lerId(query.curso_id, "curso_id") : undefined,
        status,
        de,
        ate,
        orderBy: pag.orderBy,
        limit: pag.pageSize,
        offset: pag.offset,
    }, env.timezone);
    return respostaPaginada(rows.map(itemDaLista), pag, total);
}

export async function buscarInscricao(id) {
    const inscricao = await RegistrationRepository.buscarDetalhe(id);
    if (!inscricao) throw new NotFound("Inscrição não encontrada");
    const [curso, envios] = await Promise.all([
        CourseRepository.buscarDetalhe(inscricao.curso_id),
        WhatsappRepository.listarPorInscricao(id),
    ]);
    return {
        id: inscricao.id,
        nome: inscricao.nome,
        sobrenome: inscricao.sobrenome,
        telefone: inscricao.telefone,
        status: inscricao.status,
        origem: inscricao.origem,
        consentimento_lgpd: inscricao.consentimento_lgpd,
        consentimento_em: inscricao.consentimento_em,
        criado_em: inscricao.criado_em,
        atualizado_em: inscricao.atualizado_em,
        atualizado_por: inscricao.atualizado_por
            ? { id: inscricao.atualizado_por, nome: inscricao.atualizado_por_nome }
            : null,
        curso: cursoParaAdmin(curso),
        envios_whatsapp: envios.map(envioParaResposta),
    };
}

/**
 * Ajusta aberto/lotado conforme as inscrições ativas. Curso encerrado não muda.
 * Precisa ser chamado com a linha do curso travada.
 */
async function sincronizarLotacao(client, curso, usuarioId) {
    if (curso.vagas === null && curso.status !== "lotado") return;
    const inscritos = await RegistrationRepository.contarAtivas(client, curso.id);
    const temVaga = curso.vagas === null || inscritos < curso.vagas;
    if (curso.status === "lotado" && temVaga) {
        await RegistrationRepository.atualizarStatusCurso(client, curso.id, "aberto", usuarioId);
    } else if (curso.status === "aberto" && !temVaga) {
        await RegistrationRepository.atualizarStatusCurso(client, curso.id, "lotado", usuarioId);
    }
}

/** Trava os cursos em ordem de id (evita deadlock entre duas trocas cruzadas). */
async function travarCursos(client, ids) {
    const cursos = new Map();
    for (const id of [...new Set(ids)].sort((a, b) => a - b)) {
        cursos.set(id, await RegistrationRepository.travarCurso(client, id));
    }
    return cursos;
}

export async function atualizarInscricao(id, body, usuario) {
    const { forcar, ...campos } = validar(InscricaoEdicao, body);
    if (Object.keys(campos).length === 0) throw new BadRequest("Nenhum campo para atualizar");

    try {
        await withTransaction(async (client) => {
            const inscricao = await RegistrationRepository.travarInscricao(client, id);
            if (!inscricao) throw new NotFound("Inscrição não encontrada");

            const cursoDestinoId = campos.curso_id ?? inscricao.curso_id;
            const telefone = campos.telefone ?? inscricao.telefone;
            const trocaCurso = cursoDestinoId !== inscricao.curso_id;
            const ativa = inscricao.status === "ativa";

            const cursos = await travarCursos(client, [inscricao.curso_id, cursoDestinoId]);
            const origem = cursos.get(inscricao.curso_id);
            const destino = cursos.get(cursoDestinoId);
            if (!destino) throw new BadRequest("Curso não encontrado", { curso_id: "Curso não encontrado" });

            if (ativa && (trocaCurso || telefone !== inscricao.telefone)) {
                const duplicada = await RegistrationRepository.existeAtiva(client, {
                    cursoId: cursoDestinoId, telefone, ignorarId: id,
                });
                if (duplicada) throw new Conflict(MENSAGEM_DUPLICADA_ADMIN);
            }

            if (ativa && trocaCurso && !forcar) {
                if (destino.status !== "aberto") {
                    throw new Conflict(`O curso de destino está ${destino.status}. Para mover mesmo assim, envie forcar: true.`);
                }
                const inscritos = await RegistrationRepository.contarAtivas(client, destino.id);
                if (destino.vagas !== null && inscritos >= destino.vagas) {
                    throw new Conflict("O curso de destino não tem vagas. Para mover mesmo assim, envie forcar: true.");
                }
            }

            await RegistrationRepository.atualizar(client, id, campos, usuario.id);

            if (ativa && trocaCurso) {
                await sincronizarLotacao(client, origem, usuario.id);
                await sincronizarLotacao(client, destino, usuario.id);
            }
        });
    } catch (error) {
        if (ehDuplicidade(error)) throw new Conflict(MENSAGEM_DUPLICADA_ADMIN);
        throw error;
    }
    return buscarInscricao(id);
}

export async function cancelarInscricao(id, usuario) {
    await withTransaction(async (client) => {
        const inscricao = await RegistrationRepository.travarInscricao(client, id);
        if (!inscricao) throw new NotFound("Inscrição não encontrada");
        if (inscricao.status === "cancelada") throw new Conflict("Esta inscrição já está cancelada.");

        const curso = await RegistrationRepository.travarCurso(client, inscricao.curso_id);
        await RegistrationRepository.atualizar(client, id, { status: "cancelada" }, usuario.id);
        await sincronizarLotacao(client, curso, usuario.id);
    });
    return buscarInscricao(id);
}

/** Exclusão definitiva (pedido de exclusão de dados, LGPD). Libera a vaga se estava ativa. */
export async function excluirInscricao(id, usuario) {
    await withTransaction(async (client) => {
        const inscricao = await RegistrationRepository.travarInscricao(client, id);
        if (!inscricao) throw new NotFound("Inscrição não encontrada");
        const curso = await RegistrationRepository.travarCurso(client, inscricao.curso_id);
        await RegistrationRepository.excluir(client, id);
        if (inscricao.status === "ativa") await sincronizarLotacao(client, curso, usuario.id);
    });
}

export async function reenviarWhatsapp(id) {
    const envio = await withTransaction(async (client) => {
        const inscricao = await RegistrationRepository.travarInscricao(client, id);
        if (!inscricao) throw new NotFound("Inscrição não encontrada");
        if (inscricao.status !== "ativa") {
            throw new Conflict("Só é possível reenviar a confirmação de uma inscrição ativa.");
        }
        if (await WhatsappRepository.envioRecente(client, id, MINUTOS_ENTRE_REENVIOS)) {
            throw new RateLimited(`Aguarde ${MINUTOS_ENTRE_REENVIOS} minutos entre um envio e outro para a mesma inscrição.`);
        }
        return WhatsappRepository.criarPendente(id, client);
    });
    notificarNovoEnvio();
    return envioParaResposta(envio);
}
