import * as CourseRepository from "../Repository/CourseRepository.js";
import Curso from "../Schema/Curso.js"

export async function pesquisarPorCursos(search){
    const courses = await CourseRepository.pesquisarCursos(search);
    if (courses.rowCount == 0){
        res.status(404).json({
            error: "Sem Cursos"
        });
    }
    return courses.rows.map(cursosResponse);
}

export async function buscarTodosCursosAbertos(res) {
    let courses = await CourseRepository.buscarTodosCursosAbertos();
    if (courses.rowCount == 0){
        res.status(404).json({
            error: "Sem Cursos"
        });
    }
    return courses.rows.map(cursosResponse);
}

export async function buscarTodosCursos(res) {
    let courses = await CourseRepository.buscarTodosCursos();
    if (courses.rowCount == 0){
        res.status(404).json({
            error: "Sem Cursos"
        });
    }
    return courses.rows.map(cursosResponse);
}

export async function cadastrarCurso(res, curso_data){
    const result = Curso.safeParse(curso_data);
    if (!result.success){
        throw new Error("Dados do curso inválidos: " + result.error.issues.map(issue => issue.message).join(", "));
    }
    curso_data = {
        ...curso_data,
        slug: criarSlug(curso_data.nome)

    }

    const data = await CourseRepository.cadastrarCurso(curso_data);
    return data.rows;
}

function criarSlug(nome) {
    return String(nome)
        .replace(/\s+/g, "-")
        .toLowerCase();
}
function cursosResponse(cursos){
    return {
        nome: cursos.nome,
        descricao: cursos.descricao,
        dias_semana: cursos.dias_semana,
        horario_inicio: cursos.horario_inicio,
        horario_fim: cursos.horario_fim,
        carga_horaria: cursos.carga_horaria,
        local: cursos.local,
        status: cursos.status
    }
}