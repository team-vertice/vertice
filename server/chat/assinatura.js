// Signed download URLs. `<img>` and `<audio>` do not send a header authentication, and putting
// the session token on URL would spread it across logs and would tie to a connection that
// changes with each fall. The subscription is only valid for one file, until a deadline, and
// whoever receives it is whoever was in the room.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export function criarAssinador({ segredo = randomBytes(32), agora = Date.now } = {}) {
  const calculate = (id, expira) =>
    createHmac("sha256", segredo).update(`${id}.${expira}`).digest("hex");

  return {
    assinar(id, validadeMs) {
      const expira = agora() + validadeMs;
      return { exp: String(expira), sig: calculate(id, expira) };
    },
    conferir(id, exp, sig) {
      const expira = Number(exp);
      if (!Number.isFinite(expira) || expira < agora()) return false;
      const esperada = Buffer.from(calculate(id, expira));
      const recebida = Buffer.from(String(sig ?? ""));
      return esperada.length === recebida.length && timingSafeEqual(esperada, recebida);
    },
  };
}
