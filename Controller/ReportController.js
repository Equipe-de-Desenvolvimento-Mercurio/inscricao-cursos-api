import express from "express";
import * as DashboardService from "../Service/DashboardService.js";

// /api/admin: dashboard, métricas e relatórios (somente leitura)
const ReportController = express.Router();

ReportController.get("/dashboard", async (req, res) => {
    res.json(await DashboardService.montarDashboard());
});

export default ReportController;
