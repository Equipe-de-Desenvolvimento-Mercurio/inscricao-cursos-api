import express from "express";
import * as AuthService from "../Service/AuthService.js";
import { exigirLogin } from "../Middleware/auth.js";
import { destruir, opcoesCookie, NOME_COOKIE } from "../Middleware/sessao.js";
import { limiteLogin } from "../Middleware/limites.js";

// /api/auth/*
const AuthController = express.Router();

AuthController.post("/login", limiteLogin, async (req, res) => {
    const { usuario, csrfToken } = await AuthService.login(req);
    res.set("X-CSRF-Token", csrfToken);
    res.json(usuario);
});

AuthController.post("/logout", async (req, res) => {
    await destruir(req);
    res.clearCookie(NOME_COOKIE, opcoesCookie);
    res.status(204).end();
});

AuthController.get("/me", exigirLogin, (req, res) => {
    res.json(AuthService.paraResposta(req.usuario));
});

/** Devolve o token CSRF da sessão (também vem no cabeçalho X-CSRF-Token). */
AuthController.get("/csrf", exigirLogin, (req, res) => {
    res.json({ csrf_token: req.session.csrfToken });
});

export default AuthController;
