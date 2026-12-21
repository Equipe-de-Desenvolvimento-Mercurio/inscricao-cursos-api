import * as CourseRepository from "../Repository/CourseRepository.js";
import NotFound from "../Exceptions/NotFound.js";
import { formatarHora } from "../Util/datas.js";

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
