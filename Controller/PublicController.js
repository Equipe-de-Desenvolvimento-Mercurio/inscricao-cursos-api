import express from "express";
import * as CourseService from "../Service/CourseService.js";
import * as EventService from "../Service/EventService.js";
import * as RegistrationService from "../Service/RegistrationService.js";
import { limiteEventos, limiteInscricoes } from "../Middleware/limites.js";

// Rotas sem login usadas pela página de inscrição: /api/public/*
const PublicController = express.Router();

PublicController.get("/cursos", async (req, res) => {
    const cursos = await CourseService.listarCursosAbertos();
    res.set("Cache-Control", "public, max-age=60");
    res.json(cursos);
});

PublicController.get("/cursos/:slug", async (req, res) => {
    res.json(await CourseService.buscarCursoPublicoPorSlug(req.params.slug));
});

PublicController.post("/inscricoes", limiteInscricoes, async (req, res) => {
    const comprovante = await RegistrationService.criarInscricaoPublica(req.body, req.ip);
    res.status(201).json(comprovante);
});

PublicController.post("/eventos", limiteEventos, async (req, res) => {
    await EventService.registrarVisita(req.body);
    res.status(204).end();
});

export default PublicController;
