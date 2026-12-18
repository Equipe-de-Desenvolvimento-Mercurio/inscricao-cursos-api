import pool from "../Config/database.js";

export async function pesquisarCursos(search){
    const response = await pool.query("SELECT * FROM cursos WHERE nome ILIKE $1 OR descricao ILIKE $1 ORDER BY nome ASC", [`%${search}%`])
    return response;
}

export async function buscarTodosCursosAbertos() {
    const response = await pool.query("SELECT * FROM cursos WHERE status = 'aberto' ORDER BY nome ASC")
    return response;
}
export async function buscarTodosCursos() {
    const response = await pool.query("SELECT * FROM cursos ORDER BY nome ASC")
    return response;
}
export async function buscarCursoPorId(id) {
    const response = await pool.query("SELECT * FROM cursos WHERE id = $1", [id])
    return response;
}

export async function cadastrarCurso(curso_data){
    const response = await pool.query("INSERT INTO cursos (nome, descricao, dias_semana, horario_inicio, horario_fim, carga_horaria, local, vagas, slug) values ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id", [curso_data.nome, curso_data.descricao, curso_data.dias_semana, curso_data.horario_inicio, curso_data.horario_fim, curso_data.carga_horaria, curso_data.local, curso_data.vagas, curso_data.slug]);
    return response
}

export async function atualizarCurso(id, curso_data){
    const response = await pool.query("UPDATE cursos SET nome = $1, descricao = $2, dias_semana = $3, horario_inicio = $4, horario_fim = $5, carga_horaria = $6, local = $7, vagas = $8 WHERE id = $9", [curso_data.nome, curso_data.descricao, curso_data.dias_semana, curso_data.horario_inicio, curso_data.horario_fim, curso_data.carga_horaria, curso_data.local, curso_data.vagas, id]);
    return response
}
export async function atualizarStatusCurso(id, status){
    const response = await pool.query("UPDATE cursos SET status = $1 WHERE id = $2", [status, id]);
    return response
}       

export async function deletarCurso(id){
    const response = await pool.query("DELETE FROM cursos WHERE id = $1", [id]);
    return response
}

export async function buscarCursoPorSlug(slug){
    const response = await pool.query("SELECT * FROM cursos WHERE slug = $1 and status = 'aberto'", [slug]);
    return response;
}
export async function buscarCursoPorIdEStatus(id, status){
    const response = await pool.query("SELECT * FROM cursos WHERE id = $1 and status = $2", [id, status]);
    return response;
}