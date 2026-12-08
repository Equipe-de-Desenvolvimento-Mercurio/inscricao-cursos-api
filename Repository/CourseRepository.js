import pool from "../Config/database.js";

export async function buscarTodosCursosAbertos() {
    const response = await pool.query("SELECT * FROM cursos WHERE status = 'aberto'  ORDER BY nome ASC")
    return response;
}

export async function cadastrarCurso(curso_data){
    const response = await pool.query("INSERT INTO cursos (nome, descricao, dias_semana, horario_inicio, horario_fim, carga_horaria, local, vagas, slug) values ($1, $2, $3, $4, $5, $6, $7, $8, slug) RETURNING curso_id", curso_data);
    return response
}