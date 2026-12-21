import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PASTA = path.join(path.dirname(fileURLToPath(import.meta.url)), "Migrations");
const BASELINE = "001_schema_inicial";

/**
 * Aplica, em ordem, os arquivos .sql de Database/Migrations ainda não aplicados.
 * Cada migração roda em sua própria transação e fica registrada em schema_migrations.
 *
 * Banco que já foi criado com o schema.sql original (tabela cursos existe e
 * schema_migrations ainda não): a 001 é marcada como aplicada sem rodar.
 */
export async function runMigrations(pool, { log = console.log } = {}) {
    const client = await pool.connect();
    try {
        const { rows: [estado] } = await client.query(`
            SELECT to_regclass('public.schema_migrations') IS NOT NULL AS tem_controle,
                   to_regclass('public.cursos') IS NOT NULL AS tem_cursos`);

        await client.query(`
            CREATE TABLE IF NOT EXISTS schema_migrations (
                nome        VARCHAR(200) PRIMARY KEY,
                aplicada_em TIMESTAMPTZ  NOT NULL DEFAULT now()
            )`);

        if (!estado.tem_controle && estado.tem_cursos) {
            await client.query("INSERT INTO schema_migrations (nome) VALUES ($1) ON CONFLICT DO NOTHING", [BASELINE]);
            log(`[migrate] Banco existente detectado: ${BASELINE} marcada como aplicada.`);
        }

        const { rows } = await client.query("SELECT nome FROM schema_migrations");
        const aplicadas = new Set(rows.map((r) => r.nome));

        const arquivos = (await fs.readdir(PASTA)).filter((f) => f.endsWith(".sql")).sort();
        let total = 0;
        for (const arquivo of arquivos) {
            const nome = arquivo.replace(/\.sql$/, "");
            if (aplicadas.has(nome)) continue;

            const sql = await fs.readFile(path.join(PASTA, arquivo), "utf8");
            log(`[migrate] Aplicando ${nome}...`);
            await client.query("BEGIN");
            try {
                await client.query(sql);
                await client.query("INSERT INTO schema_migrations (nome) VALUES ($1)", [nome]);
                await client.query("COMMIT");
            } catch (error) {
                await client.query("ROLLBACK");
                throw new Error(`Falha na migração ${nome}: ${error.message}`);
            }
            total++;
        }
        log(total ? `[migrate] ${total} migração(ões) aplicada(s).` : "[migrate] Banco já está atualizado.");
        return total;
    } finally {
        client.release();
    }
}
