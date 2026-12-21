import http from "node:http";

/**
 * Servidor que imita a API de webhook do Bot Conversa.
 * `falhar` = quantas próximas chamadas de send_flow devem responder 500.
 */
export async function iniciarBotConversaFalso() {
    const estado = { chamadas: [], contatos: new Map(), falhar: 0, proximoId: 1000 };

    const server = http.createServer((req, res) => {
        let corpo = "";
        req.on("data", (c) => { corpo += c; });
        req.on("end", () => {
            const json = corpo ? JSON.parse(corpo) : null;
            estado.chamadas.push({ metodo: req.method, url: req.url, corpo: json, apiKey: req.headers["api-key"] });
            const responder = (status, body) => {
                res.writeHead(status, { "Content-Type": "application/json" });
                res.end(JSON.stringify(body ?? {}));
            };

            let m;
            if ((m = /^\/subscriber\/get_by_phone\/(\d+)\/$/.exec(req.url))) {
                const id = estado.contatos.get(m[1]);
                return id ? responder(200, { id, phone: m[1] }) : responder(404, { detail: "Not found." });
            }
            if (req.url === "/subscriber/" && req.method === "POST") {
                const id = estado.proximoId++;
                estado.contatos.set(json.phone, id);
                return responder(201, { id });
            }
            if (/^\/subscriber\/\d+\/custom_fields\/\w+\/$/.test(req.url)) return responder(200, {});
            if (/^\/subscriber\/\d+\/send_flow\/$/.test(req.url)) {
                if (estado.falhar > 0) {
                    estado.falhar--;
                    return responder(500, { detail: "erro" });
                }
                return responder(200, {});
            }
            responder(404, {});
        });
    });

    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    return {
        estado,
        url: `http://127.0.0.1:${server.address().port}`,
        parar: () => new Promise((resolve) => server.close(resolve)),
    };
}
