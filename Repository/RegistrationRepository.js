import pool  from "../Config/database.js";

export async function cadastrarInscricao(inscricao_data){
    const response = await pool.query("INSERT INTO inscricoes (nome, email, telefone, curso_id) values ($1, $2, $3, $4) RETURNING id", [inscricao_data.nome, inscricao_data.email, inscricao_data.telefone, inscricao_data.curso_id]);
    return response
}
export async function buscarInscricaoPorId(id) {
    const response = await pool.query("SELECT * FROM inscricoes WHERE id = $1", [id])
    return response;
}
export async function buscarInscricaoPorCurso(curso_id) {
    const response = await pool.query("SELECT * FROM inscricoes WHERE curso_id = $1", [curso_id])
    return response;
}