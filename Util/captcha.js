import { env } from "../Config/env.js";
import BadRequest from "../Exceptions/BadRequest.js";

const URLS = {
    turnstile: "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    recaptcha: "https://www.google.com/recaptcha/api/siteverify",
};

/**
 * Valida o token do captcha no servidor (Cloudflare Turnstile ou Google reCAPTCHA,
 * conforme CAPTCHA_PROVIDER). Com CAPTCHA_PROVIDER=none o captcha fica desligado e
 * qualquer token é aceito. Sem CAPTCHA_SECRET, só passa fora de produção.
 */
export async function verificarCaptcha(token, ip) {
    if (env.captcha.provider === "none") return;

    if (!env.captcha.secret) {
        if (env.isProd) throw new Error("CAPTCHA_SECRET não configurado");
        return;
    }

    const corpo = new URLSearchParams({ secret: env.captcha.secret, response: token });
    if (ip) corpo.set("remoteip", ip);

    let resultado;
    try {
        const res = await fetch(URLS[env.captcha.provider], {
            method: "POST",
            body: corpo,
            signal: AbortSignal.timeout(8000),
        });
        resultado = await res.json();
    } catch (error) {
        console.error("[captcha] Falha ao validar:", error.name);
        throw new BadRequest("Não foi possível validar o captcha. Tente novamente.", {
            captcha_token: "Falha na validação",
        });
    }

    if (!resultado?.success) {
        throw new BadRequest("Captcha inválido ou expirado. Tente novamente.", {
            captcha_token: "Captcha inválido ou expirado",
        });
    }
}
