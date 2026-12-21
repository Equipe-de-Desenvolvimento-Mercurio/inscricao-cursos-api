import AppError from "./AppError.js";

class RateLimited extends AppError {
    constructor(message = "Muitas requisições. Tente novamente mais tarde.", fields) {
        super(429, "RATE_LIMITED", message, fields);
    }
}

export default RateLimited;
