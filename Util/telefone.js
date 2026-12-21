/**
 * Normaliza um celular brasileiro para 55 + DDD + 9 + 8 dígitos (13 dígitos).
 * Aceita máscaras, +55, zero de operadora/DDD e números antigos sem o 9.
 * Retorna null quando não é um celular válido.
 */
export function normalizarTelefone(valor) {
    let digitos = String(valor ?? "").replace(/\D/g, "");

    if (digitos.length >= 12 && digitos.startsWith("55")) digitos = digitos.slice(2);
    else if (digitos.length === 12 && digitos.startsWith("0")) digitos = digitos.slice(1); // 0 + DDD + número
    if (digitos.length === 11 && digitos.startsWith("0")) digitos = digitos.slice(1); // 0 + DDD + 8 dígitos

    // DDD + 8 dígitos de celular antigo (começa com 6-9): acrescenta o 9.
    if (digitos.length === 10 && /^[1-9]{2}[6-9]/.test(digitos)) {
        digitos = `${digitos.slice(0, 2)}9${digitos.slice(2)}`;
    }

    if (!/^[1-9]{2}9\d{8}$/.test(digitos)) return null;
    return `55${digitos}`;
}

/** 5511987654321 → (11) 98765-4321 */
export function formatarTelefone(telefone) {
    const m = /^55(\d{2})(\d{5})(\d{4})$/.exec(String(telefone ?? ""));
    return m ? `(${m[1]}) ${m[2]}-${m[3]}` : String(telefone ?? "");
}
