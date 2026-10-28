// URLs de download assinadas. `<img>` e `<audio>` não mandam cabeçalho de
// autenticação, e pôr o token da sessão na URL o espalharia por logs e o
// amarraria a uma conexão que muda a cada queda. A assinatura vale só para um
// arquivo, até um prazo, e quem a recebe é quem estava na sala.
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
