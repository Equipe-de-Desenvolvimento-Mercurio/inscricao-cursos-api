import express from "express";
import * as DashboardService from "../Service/DashboardService.js";
import * as MetricsService from "../Service/MetricsService.js";
import * as WeeklyReportService from "../Service/WeeklyReportService.js";
import BadRequest from "../Exceptions/BadRequest.js";

// /api/admin: dashboard, métricas e relatórios (somente leitura)
const ReportController = express.Router();

ReportController.get("/dashboard", async (req, res) => {
    res.json(await DashboardService.montarDashboard());
});

ReportController.get("/metricas", async (req, res) => {
    res.json(await MetricsService.calcularMetricas(MetricsService.lerPeriodo(req.query)));
});

ReportController.get("/relatorios/semanal", async (req, res) => {
    const formato = String(req.query.formato || "json").toLowerCase();
    if (!["json", "pdf"].includes(formato)) {
        throw new BadRequest("Formato inválido", { formato: "Use json ou pdf" });
    }
    const relatorio = await WeeklyReportService.montarRelatorioSemanal(req.query);
    if (formato === "json") return res.json(relatorio);

    const pdf = await WeeklyReportService.gerarPdfRelatorio(relatorio);
    res.attachment(`relatorio-semanal-${relatorio.semana}.pdf`);
    res.set("Content-Type", "application/pdf");
    res.set("Cache-Control", "no-store");
    res.send(pdf);
});

export default ReportController;
