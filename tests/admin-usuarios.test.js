import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { iniciarContexto, clienteLogado } from "./helpers/contexto.js";

let ctx;
let admin;
before(async () => {
    ctx = await iniciarContexto();
    admin = await clienteLogado(ctx, { nome: "Primeira" });
});
after(async () => { await ctx?.parar(); });

test("cria usuário (201) sem senha_hash; e-mail repetido → 409; senha curta → 400", async () => {
    const res = await admin.cliente.post("/api/admin/usuarios", { nome: "Beto", email: "Beto@Colegio.test", senha: "senha-do-beto" });
    assert.equal(res.status, 201);
    assert.equal(res.body.email, "beto@colegio.test");
    assert.equal(res.body.ativo, true);
    assert.equal(res.body.senha_hash, undefined);

    const repetido = await admin.cliente.post("/api/admin/usuarios", { nome: "Outro", email: "beto@colegio.test", senha: "senha-do-beto" });
    assert.equal(repetido.status, 409);

    const curta = await admin.cliente.post("/api/admin/usuarios", { nome: "Ana", email: "ana2@colegio.test", senha: "123" });
    assert.equal(curta.status, 400);
    assert.ok(curta.body.error.fields.senha);

    const novo = ctx.cliente();
    assert.equal((await novo.post("/api/auth/login", { email: "beto@colegio.test", senha: "senha-do-beto" })).status, 200);
});

test("lista a equipe sem senha_hash", async () => {
    const res = await admin.cliente.get("/api/admin/usuarios");
    assert.equal(res.status, 200);
    assert.ok(res.body.length >= 2);
    for (const u of res.body) {
        assert.deepEqual(Object.keys(u).sort(), ["ativo", "email", "id", "nome", "ultimo_login_em"]);
    }
});

test("desativar encerra as sessões do usuário; não pode desativar a si mesmo", async () => {
    const outro = await clienteLogado(ctx, { nome: "Temporário" });
    assert.equal((await outro.cliente.get("/api/auth/me")).status, 200);

    const res = await admin.cliente.patch(`/api/admin/usuarios/${outro.usuario.id}`, { ativo: false });
    assert.equal(res.status, 200);
    assert.equal(res.body.ativo, false);
    const { rows } = await ctx.pool.query("SELECT 1 FROM sessoes WHERE (sess->>'userId')::int = $1", [outro.usuario.id]);
    assert.equal(rows.length, 0);
    assert.equal((await outro.cliente.get("/api/auth/me")).status, 401);

    const proprio = await admin.cliente.patch(`/api/admin/usuarios/${admin.usuario.id}`, { ativo: false });
    assert.equal(proprio.status, 409);

    const editado = await admin.cliente.patch(`/api/admin/usuarios/${outro.usuario.id}`, { nome: "Reativado", ativo: true });
    assert.equal(editado.body.nome, "Reativado");
    assert.equal(editado.body.ativo, true);
    assert.equal((await admin.cliente.patch("/api/admin/usuarios/999999", { nome: "X Y" })).status, 404);
});

// Quem chama está sempre ativo e não pode se desativar, então pela API a regra do
// "último usuário ativo" só aparece numa corrida; aqui fica o caso da única ativa.
test("a única usuária ativa não consegue se desativar", async () => {
    await ctx.pool.query("UPDATE usuarios SET ativo = false WHERE id <> $1", [admin.usuario.id]);
    const res = await admin.cliente.patch(`/api/admin/usuarios/${admin.usuario.id}`, { ativo: false });
    assert.equal(res.status, 409);
    const { rows } = await ctx.pool.query("SELECT COUNT(*)::int AS n FROM usuarios WHERE ativo");
    assert.equal(rows[0].n, 1);
    await ctx.pool.query("UPDATE usuarios SET ativo = true");
});

test("e-mail repetido na edição → 409", async () => {
    const outro = await clienteLogado(ctx, { nome: "Carlos" });
    const res = await admin.cliente.patch(`/api/admin/usuarios/${outro.usuario.id}`, { email: "beto@colegio.test" });
    assert.equal(res.status, 409);
});

test("troca da própria senha exige a atual e encerra as outras sessões", async () => {
    const eu = await clienteLogado(ctx, { nome: "Dona Senha" });
    const outraAba = ctx.cliente();
    await outraAba.post("/api/auth/login", { email: eu.credenciais.email, senha: eu.credenciais.senha });

    const errada = await eu.cliente.patch("/api/admin/usuarios/me/senha", { senha_atual: "errada", nova_senha: "nova-senha-123" });
    assert.equal(errada.status, 400);
    assert.ok(errada.body.error.fields.senha_atual);

    const ok = await eu.cliente.patch("/api/admin/usuarios/me/senha", { senha_atual: eu.credenciais.senha, nova_senha: "nova-senha-123" });
    assert.equal(ok.status, 204);
    assert.equal((await eu.cliente.get("/api/auth/me")).status, 200);
    assert.equal((await outraAba.get("/api/auth/me")).status, 401);

    const login = await ctx.cliente().post("/api/auth/login", { email: eu.credenciais.email, senha: "nova-senha-123" });
    assert.equal(login.status, 200);
});
