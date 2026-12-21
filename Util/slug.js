/** "Robótica Educacional!" → "robotica-educacional" */
export function gerarSlug(texto) {
    const slug = String(texto ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 120)
        .replace(/-+$/g, "");
    return slug || "curso";
}

/**
 * Escolhe o primeiro slug livre: base, base-2, base-3...
 * `existentes` são os slugs já usados que começam com a base.
 */
export function slugDisponivel(base, existentes) {
    const usados = new Set(existentes);
    if (!usados.has(base)) return base;
    let n = 2;
    while (usados.has(`${base}-${n}`)) n++;
    return `${base}-${n}`;
}
