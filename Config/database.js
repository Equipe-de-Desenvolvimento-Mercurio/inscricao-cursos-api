import pg from "pg";
import { env } from "./env.js";

// DATE (oid 1082) volta como texto "AAAA-MM-DD", sem conversão de fuso.
pg.types.setTypeParser(1082, (valor) => valor);

const pool = new pg.Pool({
    connectionString: env.databaseUrl,
    max: env.poolMax,
});

pool.on("error", (error) => {
    console.error("[db] Erro em conexão ociosa:", error.message);
});

export function query(text, params) {
    return pool.query(text, params);
}

/**
 * Executa `fn(client)` dentro de uma transação. Tudo que precisa ser atômico
 * deve usar o `client` recebido, nunca o pool.
 */
export async function withTransaction(fn) {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const resultado = await fn(client);
        await client.query("COMMIT");
        return resultado;
    } catch (error) {
        try {
            await client.query("ROLLBACK");
        } catch {
            // conexão quebrada: o erro original é o que importa
        }
        throw error;
    } finally {
        client.release();
    }
}

export default pool;
