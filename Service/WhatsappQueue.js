/**
 * Ponte entre quem cria envios e o processo em segundo plano.
 * O worker registra aqui como ser acordado; sem worker, os envios só
 * esperam o próximo ciclo (ou ficam pendentes).
 */
let ouvinte = null;

export function aoNovoEnvio(fn) {
    ouvinte = fn;
}

export function notificarNovoEnvio() {
    if (ouvinte) setImmediate(ouvinte);
}
