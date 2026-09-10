import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";

const KEY = "@pitchlab/device_id";
let cached: string | null = null;

/**
 * Generate a UUIDv4 using a cryptographically-secure RNG (expo-crypto).
 * Falls back to Crypto.randomUUID() when available (Expo SDK 54+).
 */
function secureUuid(): string {
  // Prefer the native randomUUID if the runtime exposes it.
  const anyCrypto = Crypto as unknown as { randomUUID?: () => string };
  if (typeof anyCrypto.randomUUID === "function") {
    return anyCrypto.randomUUID();
  }
  // Otherwise build a v4 UUID from 16 CSPRNG bytes.
  const bytes = Crypto.getRandomBytes(16);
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

export async function getDeviceId(): Promise<string> {
  if (cached) return cached;
  try {
    const existing = await AsyncStorage.getItem(KEY);
    if (existing && existing.length >= 8) {
      // BACKWARD COMPAT: keep any pre-existing (Math.random-based) ID so the
      // user's existing scan history remains accessible after the upgrade.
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
