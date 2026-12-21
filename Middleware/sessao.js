import crypto from "node:crypto";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import pool from "../Config/database.js";
import { env } from "../Config/env.js";

const PgStore = connectPgSimple(session);

export const NOME_COOKIE = "inscricoes.sid";
export const DURACAO_SESSAO_MS = 8 * 60 * 60 * 1000;

// Front e API em subdomínios diferentes: em produção o cookie precisa de SameSite=None + Secure.
export const opcoesCookie = {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? "none" : "lax",
    path: "/",
};

/** Sessão guardada na tabela `sessoes`; expira em 8 h e é renovada a cada uso. */
export const sessao = session({
    store: new PgStore({
        pool,
        tableName: "sessoes",
        createTableIfMissing: false,
        pruneSessionInterval: env.isTest ? false : 15 * 60,
    }),
    name: NOME_COOKIE,
    secret: env.sessionSecret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: { ...opcoesCookie, maxAge: DURACAO_SESSAO_MS },
});

export function novoTokenCsrf() {
    return crypto.randomBytes(32).toString("hex");
}

// Versões em promise dos métodos de sessão.
export const regenerar = (req) => new Promise((ok, erro) => req.session.regenerate((e) => (e ? erro(e) : ok())));
export const salvar = (req) => new Promise((ok, erro) => req.session.save((e) => (e ? erro(e) : ok())));
export const destruir = (req) => new Promise((ok, erro) => {
    if (!req.session) return ok();
    req.session.destroy((e) => (e ? erro(e) : ok()));
});
