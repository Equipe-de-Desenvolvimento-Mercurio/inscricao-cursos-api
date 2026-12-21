// Uso: npm run migrate
import { validarAmbiente } from "../Config/env.js";
import pool from "../Config/database.js";
import { runMigrations } from "../Database/migrate.js";

try {
    validarAmbiente();
    await runMigrations(pool);
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
} finally {
    await pool.end();
}
