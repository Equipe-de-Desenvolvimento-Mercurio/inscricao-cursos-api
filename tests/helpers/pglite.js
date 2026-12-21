import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

/**
 * Sobe um Postgres em memória (PGlite) acessível pelo protocolo normal,
 * para que o `pg` da aplicação conecte sem mudanças.
 * Como o PGlite tem uma única conexão, use PG_POOL_MAX=1 nos testes.
 */
export async function iniciarBancoDeTeste() {
    const db = await PGlite.create({ extensions: { citext } });
    const server = new PGLiteSocketServer({ db, port: 0, host: "127.0.0.1" });
    await server.start();
    return {
        url: `postgresql://postgres:postgres@${server.getServerConn()}/postgres?sslmode=disable`,
        async parar() {
            await server.stop();
            await db.close();
        },
    };
}
