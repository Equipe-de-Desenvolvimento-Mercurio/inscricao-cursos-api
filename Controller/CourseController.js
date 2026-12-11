import express from "express";
import * as CourseService from "../Service/CourseService.js";

const CourseController = express.Router();

CourseController.get("/", async (req, res) => {
    try {
        const cursos = await CourseService.buscarTodosCursosAbertos();
        return res.json(cursos);
        
    } catch (error) {
        return res.status(error.status).json({
            code: error.code,
            error: error.message
        });
    }
});
CourseController.get("/all", async (req, res) => {
    try {
        if (req.query.search && req.query.search.trim() !== "") {
            const courses = await CourseService.pesquisarPorCursos(req.query.search);
            return res.json(courses);
        }
        return res.json(await CourseService.buscarTodosCursos())

    } catch (error) {
        return res.status(error.status).json({
            code: error.code,
            error: error.message
        });
    }
});

CourseController.post("/", async (req, res) => {
    try {
        let response = await CourseService.cadastrarCurso(res, req.body);
        return res.status(201).json(response);
        
    } catch (error) {
        return res.status(400).json({
            error: error.message
        });
    }
})

CourseController.get("/:id", async (req, res) => {
    try {
        const curso = await CourseService.buscarCursoPorId(req.params.id);
        return res.json(curso);
    } catch (error) {
        return res.status(error.status).json({
            code: error.code,
            error: error.message
        });
    }
    
})
CourseController.put("/:id", async (req, res) => {
    try {
        const curso = await CourseService.atualizarCurso(req.params.id, req.body);
        return res.status(200).json({
            sucess: true
        });

    } catch (error) {
        return res.status(error.status).json({
            code: error.code,
            error: error.message
        });
    }
})
CourseController.patch("/:id/status", async (req, res) => {
    try {
        const curso = await CourseService.atualizarStatusCurso(req.params.id, req.body.status);
        return res.status(200).json({
            sucess: true,
            message: `Status do curso atualizado para ${req.body.status}`
        });
    } catch (error) {
        return res.status(error.status || 500).json({
            code: error.code || "INTERNAL_SERVER_ERROR",
            error: error.message || "Erro interno"
        });
    }
})

CourseController.delete("/:id", async (req, res) => {
    try {
        const { id } = req.params
        const curso = await CourseService.deletarCurso(id)
        res.status(200).json({
            sucess: true,
            message: "Curso Deletado!!"
        })

    } catch (error){
        return res.status(error.status || 500).json({
            code: error.code || "INTERNAL_SERVER_ERROR",
            error: error.message || "Erro interno"
        });
    }

    
})

CourseController.get("/slug/:slug", async (req, res) => {
    try {
        console.log("Slug recebido:", req.params.slug);
        const curso = await CourseService.buscarCursoPorSlug(req.params.slug);
        return res.json(curso);
    } catch (error) {
        return res.status(error.status || 500).json({
            code: error.code || "INTERNAL_SERVER_ERROR",
            error: error.message || "Erro interno"
        });
    }
})

export default CourseController