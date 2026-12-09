class BadRequest extends Error {
    constructor(message) {
        super(message);
        this.status = 400;
        this.code = "BAD_REQUEST";
        this.message = message;
        this.response = {
            status: this.status,
            error: this.code,
            message: this.message
        }
    }
}

export default BadRequest;