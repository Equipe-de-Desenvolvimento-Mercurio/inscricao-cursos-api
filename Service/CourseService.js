import * as CourseRepository from "../Repository/CourseRepository.js";
import Curso from "../Schema/Curso.js"

export async function buscarTodosCursosAbertos(res) {
    let courses = await CourseRepository.buscarTodosCursosAbertos();
    if (courses.rowCount == 0){
        res.status(404).json({
            error: "Sem Cursos"
        });
    }
    return await courses.rows
}

export async function cadastrarCurso(res, curso_data){
    const result = Curso.safeParse(curso_data);
    if (!result.success){
        return res.status(400).json({
            error: result.error.issues[0].message
        })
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