import express from "express";
import { exigirLogin, exigirCsrf } from "../Middleware/auth.js";
import CourseController from "./CourseController.js";
import RegistrationController from "./RegistrationController.js";
import UserController from "./UserController.js";
import ReportController from "./ReportController.js";

// /api/admin/*: toda rota exige sessão de usuário ativo e, se altera dados, token CSRF.
const AdminController = express.Router();
AdminController.use(exigirLogin, exigirCsrf);

AdminController.use("/cursos", CourseController);
AdminController.use("/inscricoes", RegistrationController);
AdminController.use("/usuarios", UserController);
AdminController.use("/", ReportController);

export default AdminController;
