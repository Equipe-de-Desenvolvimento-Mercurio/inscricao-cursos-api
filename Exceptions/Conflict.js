class Conflict extends Error {
    constructor(message) {
        super(message);
        this.status = 409;
        this.code = "CONFLICT";
        this.message = message;
        this.response = {
            status: this.status,
            error: this.code,
            message: this.message
        };
    }
}

export default Conflict;
