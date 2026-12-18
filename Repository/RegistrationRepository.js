import pool  from "../Config/database.js";

export async function cadastrarInscricao(inscricao_data){
    const response = await pool.query("INSERT INTO inscricoes (nome , sobrenome, telefone ,curso_id, lgpd, origem) values ($1, $2, $3, $4, $5, $6) RETURNING id", [inscricao_data.nome, inscricao_data.sobrenome, inscricao_data.telefone, inscricao_data.curso_id, inscricao_data.lgpd, inscricao_data.origem]);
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
export async function buscarInscricaoPorCursoEEmailETelefone(curso_id, email, telefone) {
    const response = await pool.query("SELECT * FROM inscricoes WHERE curso_id = $1 AND telefone = $2", [curso_id, telefone]);
    return response;
}

// COntar incrições em um curso 
export async function contarInscricoesPorCurso(curso_id) {
    const response = await pool.query("SELECT COUNT(*) FROM inscricoes WHERE curso_id = $1", [curso_id]);
    return response;
}