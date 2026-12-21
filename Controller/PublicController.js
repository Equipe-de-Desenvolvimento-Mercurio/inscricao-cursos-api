import express from "express";
import * as CourseService from "../Service/CourseService.js";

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

export default PublicController;
