// Cria o primeiro usuário da equipe (não há cadastro público).
//
// Uso:
//   npm run seed:admin -- --nome="Secretaria" --email=secretaria@colegio.com.br --senha="minimo10caracteres"
// ou pelas variáveis SEED_ADMIN_NOME, SEED_ADMIN_EMAIL e SEED_ADMIN_SENHA.
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { validarAmbiente } from "../Config/env.js";
import pool from "../Config/database.js";
import { gerarHash } from "../Util/senha.js";

export async function criarAdmin(db, { nome, email, senha }) {
    nome = String(nome || "").trim();
    email = String(email || "").trim().toLowerCase();
    senha = String(senha || "");
    if (nome.length < 2) throw new Error("Informe --nome (mínimo 2 caracteres).");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Informe um --email válido.");
    if (senha.length < 10) throw new Error("A --senha precisa ter no mínimo 10 caracteres.");

    const existe = await db.query("SELECT 1 FROM usuarios WHERE email = $1", [email]);
    if (existe.rowCount) throw new Error(`Já existe um usuário com o e-mail ${email}.`);

    const { rows: [usuario] } = await db.query(
        "INSERT INTO usuarios (nome, email, senha_hash) VALUES ($1, $2, $3) RETURNING id, nome, email",
        [nome, email, await gerarHash(senha)],
    );
    return usuario;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { values } = parseArgs({
        options: { nome: { type: "string" }, email: { type: "string" }, senha: { type: "string" } },
    });
    try {
        validarAmbiente();
        const usuario = await criarAdmin(pool, {
            nome: values.nome ?? process.env.SEED_ADMIN_NOME,
            email: values.email ?? process.env.SEED_ADMIN_EMAIL,
            senha: values.senha ?? process.env.SEED_ADMIN_SENHA,
        });
        console.log(`Usuário criado: #${usuario.id} ${usuario.nome} <${usuario.email}>`);
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    } finally {
        await pool.end();
    }
}
