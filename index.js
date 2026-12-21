import { env, validarAmbiente } from "./Config/env.js";
import pool from "./Config/database.js";
import { criarApp } from "./app.js";

validarAmbiente();

const app = criarApp();
const server = app.listen(env.port, () => {
    console.log(`API de inscrições no ar na porta ${env.port} (${env.nodeEnv})`);
});

async function encerrar(sinal) {
    console.log(`${sinal} recebido, encerrando...`);
    server.close(async () => {
        await pool.end();
        process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGTERM", () => encerrar("SIGTERM"));
process.on("SIGINT", () => encerrar("SIGINT"));
