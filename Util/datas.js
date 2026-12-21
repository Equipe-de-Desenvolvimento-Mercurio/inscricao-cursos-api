import { env } from "../Config/env.js";
import BadRequest from "../Exceptions/BadRequest.js";

const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Data (AAAA-MM-DD) de um instante no fuso do colégio. */
export function dataNoFuso(instante = new Date()) {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: env.timezone, year: "numeric", month: "2-digit", day: "2-digit",
    }).format(instante);
}

export function hoje() {
    return dataNoFuso(new Date());
}

/** Soma dias a uma data AAAA-MM-DD (sem fuso envolvido). */
export function somarDias(data, dias) {
    const d = new Date(`${data}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + dias);
    return d.toISOString().slice(0, 10);
}

export function dataValida(texto) {
    if (!DATA_RE.test(String(texto))) return false;
    const d = new Date(`${texto}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === texto;
}

/** Lê uma data AAAA-MM-DD opcional da query. */
export function lerData(valor, campo) {
    if (valor === undefined || valor === "") return undefined;
    if (!dataValida(valor)) {
        throw new BadRequest("Data inválida", { [campo]: "Use o formato AAAA-MM-DD" });
    }
    return valor;
}

/** Diferença em dias entre duas datas AAAA-MM-DD. */
export function diasEntre(de, ate) {
    return Math.round((new Date(`${ate}T00:00:00Z`) - new Date(`${de}T00:00:00Z`)) / 86400000);
}

/** Segunda-feira (AAAA-MM-DD) da semana ISO da data informada. */
export function segundaDaSemana(data) {
    const d = new Date(`${data}T00:00:00Z`);
    const diaSemana = d.getUTCDay() || 7; // seg=1 ... dom=7
    return somarDias(data, 1 - diaSemana);
}

/** Semana ISO de uma data, no formato AAAA-Www. */
export function semanaIso(data) {
    const d = new Date(`${data}T00:00:00Z`);
    const diaSemana = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - diaSemana); // quinta da mesma semana
    const ano = d.getUTCFullYear();
    const semana = Math.ceil(((d - Date.UTC(ano, 0, 1)) / 86400000 + 1) / 7);
    return `${ano}-W${String(semana).padStart(2, "0")}`;
}

/** "2026-W51" → { de: segunda, ate: domingo } ou null se inválida. */
export function intervaloDaSemanaIso(texto) {
    const m = /^(\d{4})-W(\d{2})$/.exec(String(texto));
    if (!m) return null;
    const [ano, semana] = [Number(m[1]), Number(m[2])];
    if (semana < 1) return null;
    const segundaSemana1 = segundaDaSemana(`${ano}-01-04`);
    const de = somarDias(segundaSemana1, (semana - 1) * 7);
    if (semanaIso(de) !== texto) return null; // semana 53 inexistente, por exemplo
    return { de, ate: somarDias(de, 6) };
}

/** "08:00:00" → "08:00" */
export function formatarHora(valor) {
    return valor ? String(valor).slice(0, 5) : valor;
}

/** AAAA-MM-DD → DD/MM/AAAA */
export function formatarDataBr(data) {
    const [a, m, d] = String(data).split("-");
    return `${d}/${m}/${a}`;
}

/** Duração em segundos → "2 d 3 h 15 min" */
export function formatarDuracao(segundos) {
    let resto = Math.max(0, Math.round(segundos / 60));
    const dias = Math.floor(resto / 1440);
    resto -= dias * 1440;
    const horas = Math.floor(resto / 60);
    const minutos = resto - horas * 60;
    const partes = [];
    if (dias) partes.push(`${dias} d`);
    if (horas) partes.push(`${horas} h`);
    if (minutos || partes.length === 0) partes.push(`${minutos} min`);
    return partes.join(" ");
}
