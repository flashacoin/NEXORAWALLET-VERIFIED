const encoder = new TextEncoder();

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

async function hmac(keyBytes: Uint8Array, message: string): Promise<Uint8Array> {
  // Copy into a definite ArrayBuffer for the Web Crypto BufferSource types in Deno 2.
  const keyData = new ArrayBuffer(keyBytes.byteLength);
  new Uint8Array(keyData).set(keyBytes);
  const messageData = encoder.encode(message);
  const key = await crypto.subtle.importKey(
    "raw", keyData, { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, messageData));
}

export type TelegramWebAppUser = {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
};

export function parseTelegramInitDataUser(raw: string): { user: TelegramWebAppUser; authDate: number } {
  const params = new URLSearchParams(raw);
  const rawUser = params.get("user");
  const authDate = Number(params.get("auth_date"));
  if (!rawUser || !Number.isSafeInteger(authDate) || authDate <= 0) {
    throw new Error("invalid_telegram_init_data");
  }
  let user: TelegramWebAppUser;
  try { user = JSON.parse(rawUser); } catch { throw new Error("invalid_telegram_user"); }
  if (!user || !Number.isSafeInteger(user.id) || user.id <= 0) {
    throw new Error("invalid_telegram_user");
  }
  return { user, authDate };
}

export async function verifyTelegramInitData(
  raw: string,
  botToken: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  maxAgeSeconds = 86400,
): Promise<TelegramWebAppUser> {
  if (!raw || raw.length > 8192 || !botToken) throw new Error("invalid_telegram_init_data");
  const params = new URLSearchParams(raw);
  const seenKeys = new Set<string>();
  for (const [key] of params.entries()) {
    if (seenKeys.has(key)) throw new Error("duplicate_telegram_init_data_field");
    seenKeys.add(key);
  }
  const receivedHash = (params.get("hash") ?? "").toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(receivedHash)) throw new Error("invalid_telegram_signature");
  params.delete("hash");

  const { user, authDate } = parseTelegramInitDataUser(raw);
  if (authDate > nowSeconds + 60 || nowSeconds - authDate > maxAgeSeconds) {
    throw new Error("telegram_init_data_expired");
  }

  const dataCheckString = Array.from(params.entries())
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, value]) => key + "=" + value)
    .join("\n");
  const secretKey = await hmac(encoder.encode(botToken), "WebAppData");
  const calculatedHash = toHex(await hmac(secretKey, dataCheckString));
  if (!constantTimeEqual(calculatedHash, receivedHash)) {
    throw new Error("invalid_telegram_signature");
  }
  return user;
}
