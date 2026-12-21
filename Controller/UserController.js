import express from "express";
import * as UserService from "../Service/UserService.js";
import { lerId } from "../Util/validacao.js";

// /api/admin/usuarios — sem exclusão: usuário é desativado para manter criado_por/atualizado_por.
const UserController = express.Router();

UserController.get("/", async (req, res) => {
    res.json(await UserService.listarUsuarios());
});

UserController.post("/", async (req, res) => {
    res.status(201).json(await UserService.criarUsuario(req.body));
});

UserController.patch("/me/senha", async (req, res) => {
    await UserService.trocarPropriaSenha(req);
    res.status(204).end();
});

UserController.patch("/:id", async (req, res) => {
    res.json(await UserService.editarUsuario(lerId(req.params.id), req.body, req.usuario));
});

export default UserController;
