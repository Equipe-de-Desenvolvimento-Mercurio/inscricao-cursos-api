import { env, validarAmbiente } from "./Config/env.js";
import pool from "./Config/database.js";
import { criarApp } from "./app.js";
import { iniciarWorker, pararWorker } from "./Service/WhatsappWorker.js";

validarAmbiente();

const app = criarApp();
const server = app.listen(env.port, () => {
    console.log(`API de inscrições no ar na porta ${env.port} (${env.nodeEnv})`);
    iniciarWorker();
});

async function encerrar(sinal) {
    console.log(`${sinal} recebido, encerrando...`);
    setTimeout(() => process.exit(1), 10000).unref();
    server.close(async () => {
        await pararWorker();
        await pool.end();
        process.exit(0);
    });
}

process.on("SIGTERM", () => encerrar("SIGTERM"));
process.on("SIGINT", () => encerrar("SIGINT"));
