import * as UserRepository from "../Repository/UserRepository.js";
import { Login } from "../Schema/Usuario.js";
import Unauthenticated from "../Exceptions/Unauthenticated.js";
import Forbidden from "../Exceptions/Forbidden.js";
import { validar } from "../Util/validacao.js";
import { conferirSenha } from "../Util/senha.js";
import { regenerar, salvar, novoTokenCsrf } from "../Middleware/sessao.js";

export function paraResposta(usuario) {
    return { id: usuario.id, nome: usuario.nome, email: usuario.email };
}

export async function login(req) {
    const { email, senha } = validar(Login, req.body);
    const usuario = await UserRepository.buscarComSenhaPorEmail(email);

    // Mesmo tempo e mesma resposta para e-mail inexistente e senha errada.
    const senhaConfere = await conferirSenha(senha, usuario?.senha_hash);
    if (!usuario || !senhaConfere) throw new Unauthenticated("E-mail ou senha incorretos");
    if (!usuario.ativo) throw new Forbidden("Usuário desativado. Fale com a secretaria.");

    await regenerar(req); // novo ID de sessão (evita fixação de sessão)
    req.session.userId = usuario.id;
    req.session.csrfToken = novoTokenCsrf();
    await salvar(req);
    await UserRepository.registrarLogin(usuario.id);

    return { usuario: paraResposta(usuario), csrfToken: req.session.csrfToken };
}
