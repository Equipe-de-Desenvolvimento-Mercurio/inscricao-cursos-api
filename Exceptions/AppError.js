/**
 * Erro com resposta HTTP conhecida. O handler de erros transforma em
 * { error: { code, message, fields? } }.
 */
class AppError extends Error {
    constructor(status, code, message, fields) {
        super(message);
        this.name = this.constructor.name;
        this.status = status;
        this.code = code;
        if (fields && Object.keys(fields).length) this.fields = fields;
    }

    toJSON() {
        const error = { code: this.code, message: this.message };
        if (this.fields) error.fields = this.fields;
        return { error };
    }
}

export default AppError;
