// Passphrase protection for exported files. Runs in the browser, so the passphrase never reaches the server.
// File layout: "MGR1" | salt (16) | iv (12) | AES-256-GCM ciphertext
const MAGIC = new TextEncoder().encode("MGR1")
const ITERATIONS = 600_000

const key = async (passphrase: string, salt: Uint8Array) => {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"])
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: ITERATIONS, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  )
}

export const isEncrypted = (bytes: Uint8Array) => MAGIC.every((b, i) => bytes[i] === b)

export async function encrypt(text: string, passphrase: string): Promise<Uint8Array> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(passphrase, salt), new TextEncoder().encode(text)))
  const out = new Uint8Array(MAGIC.length + 28 + body.length)
  out.set(MAGIC)
  out.set(salt, MAGIC.length)
  out.set(iv, MAGIC.length + 16)
  out.set(body, MAGIC.length + 28)
  return out
}

/** Throws when the passphrase is wrong or the file was changed. */
export async function decrypt(bytes: Uint8Array, passphrase: string): Promise<string> {
  const salt = bytes.slice(MAGIC.length, MAGIC.length + 16)
  const iv = bytes.slice(MAGIC.length + 16, MAGIC.length + 28)
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await key(passphrase, salt), bytes.slice(MAGIC.length + 28))
  return new TextDecoder().decode(plain)
}
