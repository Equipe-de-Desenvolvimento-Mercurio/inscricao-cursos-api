import "dotenv/config";

// Fuso padrão do projeto. Definido antes de qualquer uso de Date.
process.env.TZ ||= "America/Sao_Paulo";

const nodeEnv = process.env.NODE_ENV || "development";
const isProd = nodeEnv === "production";
const isTest = nodeEnv === "test";

/** Lê a primeira variável definida entre os nomes informados. */
function ler(...nomes) {
    for (const nome of nomes) {
        const valor = process.env[nome];
        if (valor !== undefined && valor.trim() !== "") return valor.trim();
    }
    return undefined;
}

function lista(valor) {
    return String(valor || "")
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
}

function trustProxy(valor) {
    if (valor === undefined) return isProd ? 1 : false;
    if (valor === "true") return true;
    if (valor === "false") return false;
    if (/^\d+$/.test(valor)) return Number(valor);
    return valor;
}

export const env = {
    nodeEnv,
    isProd,
    isTest,
    port: Number(ler("PORT") || 3000),
    timezone: process.env.TZ,
    databaseUrl: ler("DATABASE_URL"),
    poolMax: Number(ler("PG_POOL_MAX") || 10),
    sessionSecret: ler("SESSION_SECRET") || (isProd ? undefined : "dev-secret-nao-usar-em-producao"),
    frontOrigins: lista(ler("FRONT_ORIGIN") || (isProd ? "" : "http://localhost:5173,http://localhost:3000")),
    trustProxy: trustProxy(ler("TRUST_PROXY")),
    forceHttps: (ler("FORCE_HTTPS") ?? (isProd ? "true" : "false")) === "true",
    captcha: {
        secret: ler("CAPTCHA_SECRET"),
        provider: (ler("CAPTCHA_PROVIDER") || "turnstile").toLowerCase(),
    },
    botconversa: {
        baseUrl: (ler("BOTCONVERSA_BASE_URL") || "https://backend.botconversa.com.br/api/v1/webhook").replace(/\/+$/, ""),
        apiKey: ler("BOTCONVERSA_API_KEY", "WHATSAPP_TOKEN"),
        flowId: ler("BOTCONVERSA_FLOW_ID", "WHATSAPP_FLOW_ID"),
        campos: {
            aluno_nome: ler("BOTCONVERSA_FIELD_ALUNO_NOME_ID"),
            curso_nome: ler("BOTCONVERSA_FIELD_CURSO_NOME_ID", "WHATSAPP_CUSTOM_FIELD_CURSO_NOME_ID"),
            curso_dias_semana: ler("BOTCONVERSA_FIELD_CURSO_DIAS_ID", "WHATSAPP_CUSTOM_FIELD_CURSO_DIAS_ID"),
            curso_horario_inicio: ler("BOTCONVERSA_FIELD_CURSO_HORARIO_INICIO_ID", "WHATSAPP_CUSTOM_FIELD_CURSO_HORARIO_INICIO_ID"),
            curso_horario_fim: ler("BOTCONVERSA_FIELD_CURSO_HORARIO_FIM_ID", "WHATSAPP_CUSTOM_FIELD_CURSO_HORARIO_FIM_ID"),
            curso_local: ler("BOTCONVERSA_FIELD_CURSO_LOCAL_ID", "WHATSAPP_CUSTOM_FIELD_CURSO_LOCAL_ID"),
        },
    },
    worker: {
        enabled: (ler("WHATSAPP_WORKER") ?? (isTest ? "false" : "true")) === "true",
        intervalMs: Number(ler("WHATSAPP_WORKER_INTERVAL_MS") || 15000),
    },
    colegio: {
        nome: ler("COLEGIO_NOME") || "Colégio Mercúrio",
        logoPath: ler("COLEGIO_LOGO_PATH"),
    },
};

/** Em produção, falha na subida se faltar algo essencial. */
export function validarAmbiente() {
    const faltando = [];
    if (!env.databaseUrl) faltando.push("DATABASE_URL");
    if (isProd) {
        if (!env.sessionSecret) faltando.push("SESSION_SECRET");
        if (env.frontOrigins.length === 0) faltando.push("FRONT_ORIGIN");
        if (env.captcha.provider !== "none" && !env.captcha.secret) faltando.push("CAPTCHA_SECRET");
    }
    if (faltando.length) {
        throw new Error(`Variáveis de ambiente obrigatórias ausentes: ${faltando.join(", ")}`);
    }
    if (!["turnstile", "recaptcha", "none"].includes(env.captcha.provider)) {
        throw new Error("CAPTCHA_PROVIDER deve ser 'turnstile', 'recaptcha' ou 'none'");
    }
    if (!env.botconversa.apiKey || !env.botconversa.flowId) {
        console.warn("[config] BOTCONVERSA_API_KEY/BOTCONVERSA_FLOW_ID ausentes: os envios de WhatsApp ficarão pendentes.");
    }
    if (env.captcha.provider === "none") {
        console.warn("[config] CAPTCHA_PROVIDER=none: captcha desativado, qualquer captcha_token é aceito.");
    } else if (!env.captcha.secret) {
        console.warn("[config] CAPTCHA_SECRET ausente: captcha desativado (somente fora de produção).");
    }
}
