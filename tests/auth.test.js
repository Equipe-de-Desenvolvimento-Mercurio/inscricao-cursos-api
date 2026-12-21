import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { iniciarContexto, clienteLogado } from "./helpers/contexto.js";

let ctx;
before(async () => { ctx = await iniciarContexto(); });
after(async () => { await ctx?.parar(); });

test("login devolve usuário sem senha_hash, cookie HttpOnly e token CSRF", async () => {
    const { criarAdmin } = await import("../scripts/seed-admin.js");
    await criarAdmin(ctx.pool, { nome: "Ana", email: "ana@colegio.test", senha: "senha-forte-123" });

    const cliente = ctx.cliente();
    const res = await cliente.post("/api/auth/login", { email: "ANA@colegio.test", senha: "senha-forte-123" });
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body).sort(), ["email", "id", "nome"]);
    assert.match(res.headers.get("set-cookie"), /inscricoes\.sid=.*HttpOnly/i);
    assert.equal(cliente.csrf.length, 64);

    const { rows: [u] } = await ctx.pool.query("SELECT ultimo_login_em FROM usuarios WHERE email = 'ana@colegio.test'");
    assert.ok(u.ultimo_login_em);

    const me = await cliente.get("/api/auth/me");
    assert.equal(me.status, 200);
    assert.equal(me.body.email, "ana@colegio.test");

    const csrf = await cliente.get("/api/auth/csrf");
    assert.equal(csrf.body.csrf_token, cliente.csrf);
});

test("e-mail inexistente e senha errada têm a mesma resposta 401", async () => {
    const cliente = ctx.cliente();
    const errada = await cliente.post("/api/auth/login", { email: "ana@colegio.test", senha: "errada-errada" });
    const inexistente = await cliente.post("/api/auth/login", { email: "ninguem@colegio.test", senha: "errada-errada" });
    assert.equal(errada.status, 401);
    assert.deepEqual(errada.body, inexistente.body);
    assert.equal(errada.body.error.message, "E-mail ou senha incorretos");
});

test("usuário inativo recebe 403 e perde a sessão existente", async () => {
    const { cliente, usuario, credenciais } = await clienteLogado(ctx);
    await ctx.pool.query("UPDATE usuarios SET ativo = false WHERE id = $1", [usuario.id]);

    assert.equal((await cliente.get("/api/auth/me")).status, 401);
    const login = await ctx.cliente().post("/api/auth/login", { email: credenciais.email, senha: credenciais.senha });
    assert.equal(login.status, 403);
});

test("6ª tentativa errada em 15 min → 429", async () => {
    const cliente = ctx.cliente();
    for (let i = 0; i < 5; i++) {
        assert.equal((await cliente.post("/api/auth/login", { email: "alvo@colegio.test", senha: "x" })).status, 401);
    }
    const bloqueado = await cliente.post("/api/auth/login", { email: "alvo@colegio.test", senha: "x" });
    assert.equal(bloqueado.status, 429);
    assert.equal(bloqueado.body.error.code, "RATE_LIMITED");
});

test("logout destrói a sessão; /me sem sessão → 401; logout sem sessão → 204", async () => {
    const { cliente } = await clienteLogado(ctx);
    const antes = (await ctx.pool.query("SELECT COUNT(*)::int AS n FROM sessoes")).rows[0].n;
    assert.equal((await cliente.post("/api/auth/logout")).status, 204);
    const depois = (await ctx.pool.query("SELECT COUNT(*)::int AS n FROM sessoes")).rows[0].n;
    assert.equal(depois, antes - 1);
    assert.equal((await cliente.get("/api/auth/me")).status, 401);
    assert.equal((await ctx.cliente().post("/api/auth/logout")).status, 204);
});

test("rotas admin exigem sessão (401) e token CSRF nas alterações (403)", async () => {
    const anonimo = await ctx.cliente().get("/api/admin/qualquer");
    assert.equal(anonimo.status, 401);
    assert.equal(anonimo.body.error.code, "UNAUTHENTICATED");

    const { cliente } = await clienteLogado(ctx);
    cliente.semCsrf();
    const semToken = await cliente.post("/api/admin/cursos", {});
    assert.equal(semToken.status, 403);
    assert.equal(semToken.body.error.code, "FORBIDDEN");
});
