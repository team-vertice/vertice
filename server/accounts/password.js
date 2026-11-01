// Account passwords. Asynchronous scrypt on purpose: the purpose cost is high, and the
// synchronous version (used in room passwords) would hold the entire event loop at login. The
// salt is new for each password; the hash never leaves the database.
import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

export async function createHash(password) {
  const salt = randomBytes(SALT_LENGTH);
  const key = await scrypt(String(password), salt, KEY_LENGTH);
  return { sal: salt.toString("hex"), hash: key.toString("hex") };
}

export async function verifyHash(password, saltHex, hashHex) {
  if (!saltHex || !hashHex) return false;
  let expected;
  try {
    expected = Buffer.from(String(hashHex), "hex");
  } catch {
    return false;
  }
  if (expected.length !== KEY_LENGTH) return false;
  const salt = Buffer.from(String(saltHex), "hex");
  const key = await scrypt(String(password ?? ""), salt, KEY_LENGTH);
  return timingSafeEqual(key, expected);
}

/**
 * Takes the same time as a verification when the account does not exist, so the
 * response time does not reveal which names are taken.
 */
export async function spendVerificationTime() {
  await scrypt("vertice", Buffer.alloc(SALT_LENGTH), KEY_LENGTH);
}
