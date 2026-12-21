import BadRequest from "../Exceptions/BadRequest.js";

const PAGE_SIZE_PADRAO = 20;
const PAGE_SIZE_MAX = 100;

function inteiro(valor, padrao, campo) {
    if (valor === undefined || valor === "") return padrao;
    if (!/^\d+$/.test(String(valor)) || Number(valor) < 1) {
        throw new BadRequest("Parâmetro de paginação inválido", { [campo]: "Deve ser um número inteiro maior que zero" });
    }
    return Number(valor);
}

/**
 * Lê page, pageSize e sort da query.
 * `camposOrdenacao` mapeia o nome público do campo para a expressão SQL (lista fechada,
 * nada da requisição entra no SQL).
 */
export function lerPaginacao(query, { camposOrdenacao, ordenacaoPadrao, desempate }) {
    const page = inteiro(query.page, 1, "page");
    const pageSize = Math.min(inteiro(query.pageSize, PAGE_SIZE_PADRAO, "pageSize"), PAGE_SIZE_MAX);

    const sort = String(query.sort || ordenacaoPadrao);
    const [campo, direcaoBruta = "asc"] = sort.split(":");
    const direcao = direcaoBruta.toLowerCase();
    if (!(campo in camposOrdenacao) || !["asc", "desc"].includes(direcao)) {
        throw new BadRequest("Ordenação inválida", {
            sort: `Use campo:direção, com campo em ${Object.keys(camposOrdenacao).join(", ")} e direção asc ou desc`,
        });
    }

    const orderBy = `${camposOrdenacao[campo]} ${direcao.toUpperCase()} NULLS LAST${desempate ? `, ${desempate}` : ""}`;
    return { page, pageSize, offset: (page - 1) * pageSize, orderBy };
}

export function respostaPaginada(data, { page, pageSize }, total) {
    return { data, meta: { page, pageSize, total } };
}
