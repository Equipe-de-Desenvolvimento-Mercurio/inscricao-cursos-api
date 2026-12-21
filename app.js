import express from "express";
import helmet from "helmet";
import cors from "cors";
import { env } from "./Config/env.js";
import { exigirHttps, registrarRequisicao } from "./Middleware/seguranca.js";
import { rotaNaoEncontrada, tratarErros } from "./Middleware/erros.js";
import PublicController from "./Controller/PublicController.js";
import AuthController from "./Controller/AuthController.js";
import AdminController from "./Controller/AdminController.js";
import { sessao } from "./Middleware/sessao.js";

export function criarApp() {
    const app = express();
    app.disable("x-powered-by");
    app.set("trust proxy", env.trustProxy);

    app.use(helmet());
    app.use(registrarRequisicao);

    // Fora do HTTPS obrigatório: health checks de plataformas costumam usar HTTP interno.
    app.get("/health", (req, res) => res.json({ status: "ok" }));

    app.use(exigirHttps);
    app.use(cors({
        origin: env.frontOrigins,
        credentials: true,
        allowedHeaders: ["Content-Type", "X-CSRF-Token"],
        exposedHeaders: ["X-CSRF-Token", "Content-Disposition"],
    }));
    app.use(express.json({ limit: "20kb" }));

    app.use("/api/public", PublicController);
    app.use("/api/auth", sessao, AuthController);
    app.use("/api/admin", sessao, AdminController);

    app.use(rotaNaoEncontrada);
    app.use(tratarErros);
    return app;
}
