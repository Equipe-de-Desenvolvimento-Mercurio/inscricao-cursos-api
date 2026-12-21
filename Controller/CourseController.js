import express from "express";
import * as CourseService from "../Service/CourseService.js";
import { lerId } from "../Util/validacao.js";

// /api/admin/cursos
const CourseController = express.Router();

CourseController.get("/", async (req, res) => {
    res.json(await CourseService.listarCursosAdmin(req.query));
});

CourseController.get("/:id", async (req, res) => {
    res.json(await CourseService.buscarCursoAdmin(lerId(req.params.id)));
});

CourseController.post("/", async (req, res) => {
    res.status(201).json(await CourseService.criarCurso(req.body, req.usuario));
});

CourseController.patch("/:id", async (req, res) => {
    res.json(await CourseService.atualizarCurso(lerId(req.params.id), req.body, req.usuario));
});

CourseController.patch("/:id/status", async (req, res) => {
    res.json(await CourseService.alterarStatusCurso(lerId(req.params.id), req.body, req.usuario));
});

CourseController.delete("/:id", async (req, res) => {
    await CourseService.excluirCurso(lerId(req.params.id));
    res.status(204).end();
});

export default CourseController;
