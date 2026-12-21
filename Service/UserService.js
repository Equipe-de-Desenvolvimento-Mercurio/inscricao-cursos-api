import { withTransaction } from "../Config/database.js";
import * as UserRepository from "../Repository/UserRepository.js";
import { UsuarioCriacao, UsuarioEdicao, TrocaSenha } from "../Schema/Usuario.js";
import BadRequest from "../Exceptions/BadRequest.js";
import Conflict from "../Exceptions/Conflict.js";
import NotFound from "../Exceptions/NotFound.js";
import { validar } from "../Util/validacao.js";
import { gerarHash, conferirSenha } from "../Util/senha.js";

const MENSAGEM_EMAIL_REPETIDO = "Já existe um usuário com este e-mail.";

/** Nunca inclui senha_hash. */
function paraResposta(u) {
    return { id: u.id, nome: u.nome, email: u.email, ativo: u.ativo, ultimo_login_em: u.ultimo_login_em };
}

function ehEmailRepetido(error) {
    return error?.code === "23505" && error.constraint === "usuarios_email_key";
}

export async function listarUsuarios() {
    return (await UserRepository.listar()).map(paraResposta);
}

export async function criarUsuario(body) {
    const dados = validar(UsuarioCriacao, body);
    if (await UserRepository.emailEmUso(dados.email)) throw new Conflict(MENSAGEM_EMAIL_REPETIDO);
    try {
        const usuario = await UserRepository.inserir({
            nome: dados.nome, email: dados.email, senhaHash: await gerarHash(dados.senha),
        });
        return paraResposta(usuario);
    } catch (error) {
        if (ehEmailRepetido(error)) throw new Conflict(MENSAGEM_EMAIL_REPETIDO);
        throw error;
    }
}

export async function editarUsuario(id, body, usuarioLogado) {
    const dados = validar(UsuarioEdicao, body);
    if (Object.keys(dados).length === 0) throw new BadRequest("Nenhum campo para atualizar");

    let desativou = false;
    let atualizado;
    try {
        atualizado = await withTransaction(async (client) => {
            const usuario = await UserRepository.travar(client, id);
            if (!usuario) throw new NotFound("Usuário não encontrado");

            if (dados.ativo === false && usuario.ativo) {
                if (usuario.id === usuarioLogado.id) throw new Conflict("Você não pode desativar o seu próprio usuário.");
                if (await UserRepository.contarAtivosTravando(client) <= 1) {
                    throw new Conflict("Não é possível desativar o último usuário ativo.");
                }
                desativou = true;
            }
            if (dados.email && dados.email !== usuario.email && await UserRepository.emailEmUso(dados.email, id, client)) {
                throw new Conflict(MENSAGEM_EMAIL_REPETIDO);
            }
            await UserRepository.atualizar(client, id, dados);
            return UserRepository.travar(client, id);
        });
    } catch (error) {
        if (ehEmailRepetido(error)) throw new Conflict(MENSAGEM_EMAIL_REPETIDO);
        throw error;
    }

    // Usuário desativado perde o acesso na hora.
    if (desativou) await UserRepository.encerrarSessoes(id);
    return paraResposta(atualizado);
}

export async function trocarPropriaSenha(req) {
    const { senha_atual, nova_senha } = validar(TrocaSenha, req.body);
    const hash = await UserRepository.buscarSenhaHash(req.usuario.id);
    if (!(await conferirSenha(senha_atual, hash))) {
        throw new BadRequest("Senha atual incorreta", { senha_atual: "Senha atual incorreta" });
    }
    await UserRepository.atualizarSenha(req.usuario.id, await gerarHash(nova_senha));
    // Mantém só a sessão atual.
    await UserRepository.encerrarSessoes(req.usuario.id, { exceto: req.sessionID });
}
