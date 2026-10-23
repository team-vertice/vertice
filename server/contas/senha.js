// Senhas de conta. scrypt assíncrono de propósito: o custo de propósito é alto,
// e a versão síncrona (usada nas senhas de sala) seguraria o event loop inteiro
// no login. O sal é novo a cada senha; o hash nunca sai do banco.
import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const TAMANHO_DA_CHAVE = 64;
const TAMANHO_DO_SAL = 16;

export async function criarHash(senha) {
  const sal = randomBytes(TAMANHO_DO_SAL);
  const chave = await scrypt(String(senha), sal, TAMANHO_DA_CHAVE);
  return { sal: sal.toString("hex"), hash: chave.toString("hex") };
}

export async function conferirHash(senha, salHex, hashHex) {
  if (!salHex || !hashHex) return false;
  let esperado;
  try {
    esperado = Buffer.from(String(hashHex), "hex");
  } catch {
    return false;
  }
  if (esperado.length !== TAMANHO_DA_CHAVE) return false;
  const sal = Buffer.from(String(salHex), "hex");
  const chave = await scrypt(String(senha ?? ""), sal, TAMANHO_DA_CHAVE);
  return timingSafeEqual(chave, esperado);
}

/**
 * Gasta o mesmo tempo de uma verificação quando a conta não existe, para o
 * tempo de resposta não denunciar quais nomes estão cadastrados.
 */
export async function gastarTempoDeVerificacao() {
  await scrypt("vertice", Buffer.alloc(TAMANHO_DO_SAL), TAMANHO_DA_CHAVE);
}
