import * as CourseRepository from "../Repository/CourseRepository.js";
import * as RegistrationRepository from "../Repository/RegistrationRepository.js";
import Curso from "../Schema/Curso.js"

import NotFound from "../Exceptions/NotFound.js";   
import BadRequest from "../Exceptions/BadRequest.js";

export async function pesquisarPorCursos(search){
    const courses = await CourseRepository.pesquisarCursos(search);
    if (courses.rowCount == 0){
        throw new NotFound("Nenhum curso encontrado");
    }
    return courses.rows.map(cursosResponseAdmin);
}

export async function buscarTodosCursosAbertos(res) {
    let courses = await CourseRepository.buscarTodosCursosAbertos();
    if (courses.rowCount == 0){
        throw new NotFound("Sem Cursos Abertos");
    }
    return courses.rows.map(cursosResponse);
}

export async function buscarTodosCursos(res) {
    let courses = await CourseRepository.buscarTodosCursos();
    if (courses.rowCount == 0){
        throw new NotFound("Sem Cursos");
    }
    return courses.rows.map(cursosResponseAdmin);
}

export async function cadastrarCurso(res, curso_data){
    const result = Curso.safeParse(curso_data);
    if (!result.success){
        throw new BadRequest("Dados do curso inválidos");
    }
    curso_data = {
        ...curso_data,
        slug: criarSlug(curso_data.nome)

    }

    const data = await CourseRepository.cadastrarCurso(curso_data);
    return data.rows;
}
export async function buscarCursoPorId(id){
    if (isNaN(id)) {
        throw new BadRequest("ID inválido");
    }
    const curso = await CourseRepository.buscarCursoPorId(id);
    if (curso.rowCount == 0){
        throw new NotFound("Curso não encontrado");
    }
    const cursos = cursosResponseAdmin(curso.rows[0]);

    const inscricoes = await RegistrationRepository.buscarInscricaoPorCurso(id);
    const inscricoesResponse = inscricoes.rows.map((i) => {
        return {
            nome: i.nome,
            email: i.email,
            telefone: i.telefone,
        }
    });


    return {
        ...cursos,
        inscricoes: inscricoesResponse
    }

}

export async function atualizarCurso(id, curso_data){
    if (isNaN(id)) {
        throw new BadRequest("ID inválido");
    }
    if (Curso.safeParse(curso_data).success == false){
        throw new BadRequest("Dados do curso inválidos");
    }
    console.log("==============")
    const curso = await CourseRepository.buscarCursoPorId(id);
    if (curso.rowCount == 0){
        throw new NotFound("Curso não encontrado");
    }
    console.log("==================");
    
    const atualizar = await CourseRepository.atualizarCurso(id, curso_data);
    return;

}

export async function atualizarStatusCurso(id, status){
    const CURSOS_ENUM = ['aberto', 'lotado', 'encerrado'];
    if (!CURSOS_ENUM.includes(status)){
        throw new BadRequest("Status inválido");
    }
    const curso = await CourseRepository.buscarCursoPorId(id);
    if (curso.rowCount == 0){
        throw new NotFound("Curso não encontrado");
    }
    const atualizar = await CourseRepository.atualizarStatusCurso(id, status);
    return;
}
export async function deletarCurso(id) {
    const curso = await CourseRepository.buscarCursoPorId(id);
    if (curso.rowCount == 0){
            throw new NotFound("Curso não encontrado");
        }
    const deletar = await CourseRepository.deletarCurso(id);
    return deletar;
}
export async function buscarCursoPorSlug(slug) {
    const curso = await CourseRepository.buscarCursoPorSlug(slug);
    if (curso.rowCount == 0){
        throw new NotFound("Curso não encontrado");
    }
    return cursosResponse(curso.rows[0]);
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
function cursosResponseAdmin(cursos){
    return {
        nome: cursos.nome,
        descricao: cursos.descricao,
        dias_semana: cursos.dias_semana,
        horario_inicio: cursos.horario_inicio,
        horario_fim: cursos.horario_fim,
        carga_horaria: cursos.carga_horaria,
        local: cursos.local,
        status: cursos.status,
        vagas: cursos.vagas,
        slug: cursos.slug
    }
}