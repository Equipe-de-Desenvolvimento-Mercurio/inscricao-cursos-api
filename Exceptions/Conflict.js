import AppError from "./AppError.js";

class Conflict extends AppError {
    constructor(message = "Operação não permitida", fields) {
        super(409, "CONFLICT", message, fields);
    }
}

export default Conflict;
