import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "@pitchlab/device_id";
let cached: string | null = null;

function uuid(): string {
  // RFC4122 v4-ish, generated per-install (no personal data)
  const rnd = (n: number) => Math.floor(Math.random() * n);
  const hex = (n: number, len: number) => n.toString(16).padStart(len, "0");
  return (
    hex(rnd(0xffffffff), 8) + "-" +
    hex(rnd(0xffff), 4) + "-" +
    hex(0x4000 | rnd(0x0fff), 4) + "-" +
    hex(0x8000 | rnd(0x3fff), 4) + "-" +
    hex(rnd(0xffffffff), 8) + hex(rnd(0xffff), 4)
  );
}

export async function getDeviceId(): Promise<string> {
  if (cached) return cached;
  try {
    const existing = await AsyncStorage.getItem(KEY);
    if (existing && existing.length >= 8) {
      cached = existing;
      return existing;
    }
  } catch {}
  const fresh = uuid();
  cached = fresh;
  try {
    await AsyncStorage.setItem(KEY, fresh);
  } catch {}
  return fresh;
}
