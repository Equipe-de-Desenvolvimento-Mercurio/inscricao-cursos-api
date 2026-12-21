import AppError from "./AppError.js";

class Unauthenticated extends AppError {
    constructor(message = "Faça login para continuar", fields) {
        super(401, "UNAUTHENTICATED", message, fields);
    }
}

export default Unauthenticated;
