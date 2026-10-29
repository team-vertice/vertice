// Account passwords. asynchronous scrypt on purpose: purpose cost is high, and the synchronous
// version (used in room passwords) would hold the entire event loop at login. The salt is new
// for each password; the hash never leaves the database.
import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const TAMANHO_DA_CHAVE = 64;
const TAMANHO_DO_SAL = 16;

export async function criarHash(password) {
  const sal = randomBytes(TAMANHO_DO_SAL);
  const key = await scrypt(String(password), sal, TAMANHO_DA_CHAVE);
  return { sal: sal.toString("hex"), hash: key.toString("hex") };
}

export async function conferirHash(password, salHex, hashHex) {
  if (!salHex || !hashHex) return false;
  let esperado;
  try {
    esperado = Buffer.from(String(hashHex), "hex");
  } catch {
    return false;
  }
  if (esperado.length !== TAMANHO_DA_CHAVE) return false;
  const sal = Buffer.from(String(salHex), "hex");
  const key = await scrypt(String(password ?? ""), sal, TAMANHO_DA_CHAVE);
  return timingSafeEqual(key, esperado);
}

/**
 * It takes the same time as a verification when the account does not exist, for the
 * response time does not report which names are subscribed.
 */
export async function gastarTempoDeVerificacao() {
  await scrypt("vertice", Buffer.alloc(TAMANHO_DO_SAL), TAMANHO_DA_CHAVE);
}
