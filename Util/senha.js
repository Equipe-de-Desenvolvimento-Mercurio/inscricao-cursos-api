import bcrypt from "bcryptjs";

const CUSTO = 12;

// Hash fixo usado quando o e-mail não existe, para o login levar o mesmo tempo.
const HASH_FALSO = bcrypt.hashSync("senha-inexistente-para-igualar-tempo", CUSTO);

export function gerarHash(senha) {
    return bcrypt.hash(senha, CUSTO);
}

export function conferirSenha(senha, hash) {
    return bcrypt.compare(senha, hash || HASH_FALSO);
}
