import AppError from "./AppError.js";

class NotFound extends AppError {
    constructor(message = "Registro não encontrado", fields) {
        super(404, "NOT_FOUND", message, fields);
    }
}

export default NotFound;
