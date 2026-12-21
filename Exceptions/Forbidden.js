import AppError from "./AppError.js";

class Forbidden extends AppError {
    constructor(message = "Acesso negado", fields) {
        super(403, "FORBIDDEN", message, fields);
    }
}

export default Forbidden;
