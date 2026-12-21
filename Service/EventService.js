import * as EventsRepository from "../Repository/EventsRepository.js";
import Evento from "../Schema/Evento.js";
import { validar } from "../Util/validacao.js";

/** Visita à página. Sem IP, user agent ou dado pessoal. */
export async function registrarVisita(body) {
    const dados = validar(Evento, body);
    await EventsRepository.registrarVisita(dados);
}
