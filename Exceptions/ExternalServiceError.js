/**
 * Falha ao falar com um serviço externo (ex.: Bot Conversa).
 * Usado pelo processo de envio; nunca vai direto para o cliente.
 * A mensagem não deve conter dados pessoais (vai para envios_whatsapp.erro).
 */
class ExternalServiceError extends Error {
    constructor(service, message, statusCode) {
        const statusText = statusCode ? ` (HTTP ${statusCode})` : "";
        super(`${service}: ${message}${statusText}`);
        this.name = "ExternalServiceError";
        this.service = service;
        this.serviceStatus = statusCode ?? null;
    }
}

export default ExternalServiceError;
