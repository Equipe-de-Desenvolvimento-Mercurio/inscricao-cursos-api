import { withTransaction } from "../Config/database.js";
import * as CourseRepository from "../Repository/CourseRepository.js";
import * as RegistrationRepository from "../Repository/RegistrationRepository.js";
import { CursoCriacao, CursoEdicao, StatusCurso, STATUS_CURSO, MENSAGEM_HORARIO } from "../Schema/Curso.js";
import NotFound from "../Exceptions/NotFound.js";
import Conflict from "../Exceptions/Conflict.js";
import BadRequest from "../Exceptions/BadRequest.js";
import { formatarHora } from "../Util/datas.js";
import { validar, escaparLike } from "../Util/validacao.js";
import { lerPaginacao, respostaPaginada } from "../Util/paginacao.js";
import { gerarSlug, slugDisponivel } from "../Util/slug.js";

export function vagasRestantes(curso) {
    if (curso.vagas === null || curso.vagas === undefined) return null;
    return Math.max(curso.vagas - (curso.inscritos ?? 0), 0);
}

/** Campos que a página pública pode ver. */
export function paraPublico(curso, { comStatus = false } = {}) {
    const dados = {
        id: curso.id,
        nome: curso.nome,
        slug: curso.slug,
        descricao: curso.descricao,
        dias_semana: curso.dias_semana,
        horario_inicio: formatarHora(curso.horario_inicio),
        horario_fim: formatarHora(curso.horario_fim),
        carga_horaria: curso.carga_horaria,
        local: curso.local,
        vagas_restantes: vagasRestantes(curso),
    };
    if (comStatus) dados.status = curso.status;
    return dados;
}

export async function listarCursosAbertos() {
    const cursos = await CourseRepository.listarAbertos();
    return cursos.map((c) => paraPublico(c));
}

export async function buscarCursoPublicoPorSlug(slug) {
    const curso = await CourseRepository.buscarPorSlug(String(slug).toLowerCase());
    if (!curso) throw new NotFound("Curso não encontrado");
    return paraPublico(curso, { comStatus: true });
}

// ---------- Admin ----------

function pessoa(id, nome) {
    return id ? { id, nome } : null;
}

/** Todos os campos do curso + inscritos e vagas_restantes (e autoria, no detalhe). */
export function paraAdmin(curso) {
    const dados = {
        id: curso.id,
        nome: curso.nome,
        slug: curso.slug,
        descricao: curso.descricao,
        dias_semana: curso.dias_semana,
        horario_inicio: formatarHora(curso.horario_inicio),
        horario_fim: formatarHora(curso.horario_fim),
        carga_horaria: curso.carga_horaria,
        local: curso.local,
        vagas: curso.vagas,
        status: curso.status,
        inscritos: curso.inscritos ?? 0,
        vagas_restantes: vagasRestantes(curso),
        criado_em: curso.criado_em,
        atualizado_em: curso.atualizado_em,
    };
    if ("criado_por_nome" in curso) {
        dados.criado_por = pessoa(curso.criado_por, curso.criado_por_nome);
        dados.atualizado_por = pessoa(curso.atualizado_por, curso.atualizado_por_nome);
    }
    return dados;
}

const ORDENACAO_CURSOS = {
    nome: "c.nome",
    status: "c.status",
    criado_em: "c.criado_em",
    inscritos: "x.inscritos",
};

export async function listarCursosAdmin(query) {
    const pag = lerPaginacao(query, { camposOrdenacao: ORDENACAO_CURSOS, ordenacaoPadrao: "nome:asc", desempate: "c.id ASC" });
    const status = query.status ? String(query.status) : undefined;
    if (status && !STATUS_CURSO.includes(status)) {
        throw new BadRequest("Filtro inválido", { status: "Use aberto, lotado ou encerrado" });
    }
    const busca = query.busca && String(query.busca).trim() ? escaparLike(String(query.busca).trim()) : undefined;

    const { rows, total } = await CourseRepository.listarAdmin({
        busca, status, orderBy: pag.orderBy, limit: pag.pageSize, offset: pag.offset,
    });
    return respostaPaginada(rows.map(paraAdmin), pag, total);
}

export async function buscarCursoAdmin(id) {
    const curso = await CourseRepository.buscarDetalhe(id);
    if (!curso) throw new NotFound("Curso não encontrado");
    return paraAdmin(curso);
}

export async function criarCurso(body, usuario) {
    const dados = validar(CursoCriacao, body);
    const base = gerarSlug(dados.nome);

    // Outro cadastro pode pegar o mesmo slug entre a consulta e o INSERT: tenta de novo.
    for (let tentativa = 0; tentativa < 5; tentativa++) {
        const slug = slugDisponivel(base, await CourseRepository.slugsComBase(base));
        try {
            const id = await CourseRepository.inserir({ ...dados, slug }, usuario.id);
            return buscarCursoAdmin(id);
        } catch (error) {
            if (error.code !== "23505" || error.constraint !== "cursos_slug_key") throw error;
        }
    }
    throw new Conflict("Não foi possível gerar um endereço único para o curso. Tente novamente.");
}

function mensagemVagas(inscritos) {
    return `O curso tem ${inscritos} inscrito(s) ativo(s); as vagas não podem ficar abaixo disso.`;
}

export async function atualizarCurso(id, body, usuario) {
    const dados = validar(CursoEdicao, body);
    if (Object.keys(dados).length === 0) {
        throw new BadRequest("Nenhum campo para atualizar");
    }

    await withTransaction(async (client) => {
        const curso = await RegistrationRepository.travarCurso(client, id);
        if (!curso) throw new NotFound("Curso não encontrado");

        const inicio = dados.horario_inicio ?? formatarHora(curso.horario_inicio);
        const fim = dados.horario_fim ?? formatarHora(curso.horario_fim);
        if (fim <= inicio) {
            throw new BadRequest("Verifique os campos informados", { horario_fim: MENSAGEM_HORARIO });
        }

        const campos = { ...dados };
        if ("vagas" in dados) {
            const inscritos = await RegistrationRepository.contarAtivas(client, id);
            const vagas = dados.vagas;
            if (vagas !== null && vagas < inscritos) throw new Conflict(mensagemVagas(inscritos));

            const temVaga = vagas === null || vagas > inscritos;
            if (curso.status === "lotado" && temVaga) campos.status = "aberto";
            if (curso.status === "aberto" && !temVaga) campos.status = "lotado";
        }
        // O slug não muda junto com o nome, para não quebrar links já divulgados.
        await CourseRepository.atualizar(client, id, campos, usuario.id);
    });
    return buscarCursoAdmin(id);
}

export async function alterarStatusCurso(id, body, usuario) {
    const { status } = validar(StatusCurso, body);
    await withTransaction(async (client) => {
        const curso = await RegistrationRepository.travarCurso(client, id);
        if (!curso) throw new NotFound("Curso não encontrado");
        if (curso.status === status) return;

        if (status === "aberto" && curso.vagas !== null) {
            const inscritos = await RegistrationRepository.contarAtivas(client, id);
            if (inscritos >= curso.vagas) {
                throw new Conflict("Não há vagas sobrando. Aumente o número de vagas antes de reabrir o curso.");
            }
        }
        await CourseRepository.atualizar(client, id, { status }, usuario.id);
    });
    return buscarCursoAdmin(id);
}

export async function excluirCurso(id) {
    await withTransaction(async (client) => {
        const curso = await RegistrationRepository.travarCurso(client, id);
        if (!curso) throw new NotFound("Curso não encontrado");
        if (await CourseRepository.contarInscricoes(client, id) > 0) {
            throw new Conflict("Este curso tem inscritos e não pode ser excluído. Encerre o curso.");
        }
        await CourseRepository.excluir(client, id);
    });
}
