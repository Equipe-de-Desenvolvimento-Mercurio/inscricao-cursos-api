import express from "express";
import { exigirLogin, exigirCsrf } from "../Middleware/auth.js";
import CourseController from "./CourseController.js";
import RegistrationController from "./RegistrationController.js";

// /api/admin/*: toda rota exige sessão de usuário ativo e, se altera dados, token CSRF.
const AdminController = express.Router();
AdminController.use(exigirLogin, exigirCsrf);

AdminController.use("/cursos", CourseController);
AdminController.use("/inscricoes", RegistrationController);

export default AdminController;
