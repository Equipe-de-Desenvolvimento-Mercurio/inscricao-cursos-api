class NotFound extends Error {
    constructor(message) {
        super(message);
        this.status = 404;
        this.code = "NOT_FOUND";
        this.message = message;
        this.response = {
            status: this.status,
            error: this.code,
            message: this.message
        }
    }
}

export default NotFound;