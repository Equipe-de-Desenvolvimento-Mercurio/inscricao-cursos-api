import * as z from "zod";
import { texto } from "./comuns.js";

const email = z.string({ error: "Informe o e-mail" })
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: "E-mail inválido" }).max(160, { error: "Deve ter no máximo 160 caracteres" }));

// bcrypt considera só os primeiros 72 bytes.
const senhaNova = z.string({ error: "Informe a senha" })
    .min(10, { error: "A senha deve ter no mínimo 10 caracteres" })
    .max(72, { error: "A senha deve ter no máximo 72 caracteres" });

export const Login = z.object({
    email: z.string({ error: "Informe o e-mail" }).trim().toLowerCase().min(1, { error: "Informe o e-mail" }),
    senha: z.string({ error: "Informe a senha" }).min(1, { error: "Informe a senha" }),
});

export const UsuarioCriacao = z.object({
    nome: texto("o nome", 2, 120),
    email,
    senha: senhaNova,
});

export const UsuarioEdicao = z.object({
    nome: texto("o nome", 2, 120).optional(),
    email: email.optional(),
    ativo: z.boolean({ error: "Deve ser true ou false" }).optional(),
});

export const TrocaSenha = z.object({
    senha_atual: z.string({ error: "Informe a senha atual" }).min(1, { error: "Informe a senha atual" }),
    nova_senha: senhaNova,
});
