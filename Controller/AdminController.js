import express from "express";
import { exigirLogin, exigirCsrf } from "../Middleware/auth.js";

// /api/admin/*: toda rota exige sessão de usuário ativo e, se altera dados, token CSRF.
const AdminController = express.Router();
AdminController.use(exigirLogin, exigirCsrf);

export default AdminController;
