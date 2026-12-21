import AppError from "./AppError.js";

class BadRequest extends AppError {
    constructor(message = "Dados inválidos", fields) {
        super(400, "VALIDATION_ERROR", message, fields);
    }
}

export default BadRequest;
