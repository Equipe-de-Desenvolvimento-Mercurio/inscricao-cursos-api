import express from "express";
import * as CourseService from "../Service/CourseService.js"

const CourseController = express.Router();

CourseController.get("/", async (req, res) => {
    return res.json(await CourseService.buscarTodosCursosAbertos())
});
CourseController.get("/all", async (req, res) => {
    return res.json(await CourseService.buscarTodosCursos())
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

export default CourseController