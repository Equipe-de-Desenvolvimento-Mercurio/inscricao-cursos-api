import pool from "../Config/database.js";

async function registration(event_data){
    const event = await pool.query("INSERT INTO eventos_pagina (tipo, curso_id, origem, sessao) values ($1, $2, $3, $4)", ["inscricao", event_data.curso_id, event_data.origem, event_data.sessao])
    return event;
}
async function visit(event_data){
    const event = await pool.query("INSERT INTO eventos_pagina (tipo, curso_id, origem, sessao) values ($1, $2, $3, $4)", ["visita", event_data.curso_id, event_data.origem, event_data.sessao])
    return event;
}