import express from "express";
import * as AdminRegistrationService from "../Service/AdminRegistrationService.js";
import { lerId } from "../Util/validacao.js";

// /api/admin/inscricoes
const RegistrationController = express.Router();

RegistrationController.get("/", async (req, res) => {
    res.json(await AdminRegistrationService.listarInscricoes(req.query));
});

RegistrationController.get("/:id", async (req, res) => {
    res.json(await AdminRegistrationService.buscarInscricao(lerId(req.params.id)));
});

RegistrationController.patch("/:id", async (req, res) => {
    res.json(await AdminRegistrationService.atualizarInscricao(lerId(req.params.id), req.body, req.usuario));
});

RegistrationController.patch("/:id/cancelar", async (req, res) => {
    res.json(await AdminRegistrationService.cancelarInscricao(lerId(req.params.id), req.usuario));
});

RegistrationController.delete("/:id", async (req, res) => {
    await AdminRegistrationService.excluirInscricao(lerId(req.params.id), req.usuario);
    res.status(204).end();
});

RegistrationController.post("/:id/reenviar-whatsapp", async (req, res) => {
    res.status(202).json(await AdminRegistrationService.reenviarWhatsapp(lerId(req.params.id)));
});

export default RegistrationController;
