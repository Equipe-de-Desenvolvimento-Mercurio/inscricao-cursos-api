import { iniciarBancoDeTeste } from "./pglite.js";

/**
 * Sobe banco em memória + migrações + app numa porta aleatória.
 * As variáveis de ambiente precisam existir antes de importar a aplicação.
 */
export async function iniciarContexto(envExtra = {}) {
    const banco = await iniciarBancoDeTeste();
    // Variáveis vazias valem como "não definidas" e impedem que o .env real
    // (carregado pelo dotenv) vaze para os testes.
    const isolamento = Object.fromEntries([
        "CAPTCHA_SECRET", "CAPTCHA_PROVIDER", "COLEGIO_LOGO_PATH",
        "WHATSAPP_TOKEN", "WHATSAPP_FLOW_ID", "BOTCONVERSA_API_KEY", "BOTCONVERSA_FLOW_ID", "BOTCONVERSA_BASE_URL",
        "BOTCONVERSA_FIELD_ALUNO_NOME_ID",
        ...["NOME", "DIAS", "HORARIO_INICIO", "HORARIO_FIM", "LOCAL"].flatMap((c) => [
            `BOTCONVERSA_FIELD_CURSO_${c}_ID`, `WHATSAPP_CUSTOM_FIELD_CURSO_${c}_ID`,
        ]),
    ].map((nome) => [nome, ""]));

    Object.assign(process.env, {
        ...isolamento,
        NODE_ENV: "test",
        DATABASE_URL: banco.url,
        PG_POOL_MAX: "1",
        SESSION_SECRET: "segredo-de-teste",
        FRONT_ORIGIN: "http://front.test",
        WHATSAPP_WORKER: "false",
        ...envExtra,
    });

    const { default: pool } = await import("../../Config/database.js");
    const { runMigrations } = await import("../../Database/migrate.js");
    await runMigrations(pool, { log: () => {} });
    const { criarApp } = await import("../../app.js");

    const server = await new Promise((resolve) => {
        const s = criarApp().listen(0, "127.0.0.1", () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    return {
        pool,
        baseUrl,
        cliente: () => criarCliente(baseUrl),
        async parar() {
            await new Promise((resolve) => server.close(resolve));
            await pool.end();
            await banco.parar();
        },
    };
}

/** Cliente HTTP com cookie de sessão e token CSRF guardados entre chamadas. */
export function criarCliente(baseUrl) {
    let cookie = "";
    let csrf = "";

    async function req(method, path, body, headers = {}) {
        const res = await fetch(baseUrl + path, {
            method,
            headers: {
                ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
                ...(cookie ? { Cookie: cookie } : {}),
                ...(csrf ? { "X-CSRF-Token": csrf } : {}),
                ...headers,
            },
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        const setCookie = res.headers.get("set-cookie");
        if (setCookie) cookie = setCookie.split(";")[0];
        const token = res.headers.get("x-csrf-token");
        if (token) csrf = token;

        const tipo = res.headers.get("content-type") || "";
        let dados;
        if (tipo.includes("application/json")) dados = await res.json();
        else if (tipo.startsWith("text/") && !tipo.startsWith("text/csv")) dados = await res.text();
        else dados = Buffer.from(await res.arrayBuffer());
        return { status: res.status, headers: res.headers, body: dados };
    }

    return {
        get: (p, h) => req("GET", p, undefined, h),
        post: (p, b, h) => req("POST", p, b ?? {}, h),
        patch: (p, b, h) => req("PATCH", p, b ?? {}, h),
        delete: (p, h) => req("DELETE", p, undefined, h),
        semCsrf() { csrf = ""; },
        get csrf() { return csrf; },
        get cookie() { return cookie; },
    };
}

/** Insere um curso direto no banco (para testes que não passam pelo admin). */
export async function criarCursoDireto(pool, dados = {}) {
    const c = {
        nome: "Robótica", slug: `curso-${Math.random().toString(36).slice(2, 8)}`,
        dias_semana: "Terças e Quintas", horario_inicio: "14:00", horario_fim: "15:30",
        local: "Laboratório", vagas: null, status: "aberto", ...dados,
    };
    const { rows: [curso] } = await pool.query(
        `INSERT INTO cursos (nome, slug, dias_semana, horario_inicio, horario_fim, local, vagas, status, descricao, carga_horaria)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [c.nome, c.slug, c.dias_semana, c.horario_inicio, c.horario_fim, c.local, c.vagas, c.status, c.descricao ?? null, c.carga_horaria ?? null],
    );
    return curso;
}

let usuarios = 0;
/** Cria um usuário (via script de seed) e devolve um cliente já logado. */
export async function clienteLogado(ctx, dados = {}) {
    const { criarAdmin } = await import("../../scripts/seed-admin.js");
    usuarios++;
    const credenciais = {
        nome: `Secretaria ${usuarios}`,
        email: `secretaria${usuarios}@colegio.test`,
        senha: "senha-forte-123",
        ...dados,
    };
    const usuario = await criarAdmin(ctx.pool, credenciais);
    const cliente = ctx.cliente();
    const res = await cliente.post("/api/auth/login", { email: credenciais.email, senha: credenciais.senha });
    if (res.status !== 200) throw new Error(`Login falhou: ${res.status}`);
    return { cliente, usuario, credenciais };
}
