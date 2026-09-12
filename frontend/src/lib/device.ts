import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "@pitchlab/device_id";
let cached: string | null = null;

// Load expo-crypto defensively — if the native module isn't linked in the
// current build (older TestFlight that predates the security hardening),
// fall back to a Math.random UUID rather than crashing the whole app.
let _Crypto: {
  randomUUID?: () => string;
  getRandomBytes?: (n: number) => Uint8Array;
} | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  _Crypto = require("expo-crypto");
} catch {
  _Crypto = null;
}

/**
 * Generate a UUIDv4. Prefers a cryptographically-secure RNG (expo-crypto)
 * when available; falls back to Math.random-based synthesis in older builds
 * where the native crypto module is missing so the app never crashes.
 */
function secureUuid(): string {
  try {
    if (_Crypto?.randomUUID) return _Crypto.randomUUID();
    if (_Crypto?.getRandomBytes) {
      const bytes = _Crypto.getRandomBytes(16);
      bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
      bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant
      const hex = Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      return (
        hex.slice(0, 8) +
        "-" +
        hex.slice(8, 12) +
        "-" +
        hex.slice(12, 16) +
        "-" +
        hex.slice(16, 20) +
        "-" +
        hex.slice(20, 32)
      );
    }
  } catch {}
  // Insecure Math.random fallback — only reached on builds where the native
  // Crypto module is absent. Still produces a valid UUID string.
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export async function getDeviceId(): Promise<string> {
  if (cached) return cached;
  try {
    const existing = await AsyncStorage.getItem(KEY);
    if (existing && existing.length >= 8) {
      // BACKWARD COMPAT: keep any pre-existing ID so the user's existing scan
      // history remains accessible after the upgrade.
      cached = existing;
      return existing;
    }
  } catch {}
  const fresh = secureUuid();
  cached = fresh;
  try {
    await AsyncStorage.setItem(KEY, fresh);
  } catch {}
  return fresh;
}
