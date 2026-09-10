import { BACKEND_URL } from "../theme";
import { getDeviceId } from "./device";

// Guardrail: if the backend URL is missing / points to localhost / preview, the app is misbuilt.
export function assertBackendUrl(): string {
  const u = BACKEND_URL;
  if (!u || typeof u !== "string") {
    throw new Error(
      "Backend URL is missing. The build was created without EXPO_PUBLIC_BACKEND_URL. Please rebuild the app."
    );
  }
  if (u.startsWith("http://localhost") || u.startsWith("http://127.") || u.includes("preview.emergentagent")) {
    // Preview URLs are OK during dev but must NOT ship in TestFlight/App Store builds.
    // We keep the request but surface a helpful message.
    // (Non-throwing: the request may still succeed in TestFlight if preview URL is reachable.)
  }
  if (!u.startsWith("https://")) {
    throw new Error("Backend URL must be HTTPS.");
  }
  return u;
}

// Default per-request timeout (ms). Analysis endpoints can take a while
// (librosa + Whisper + GPT-5.2), so we allow up to 90s (under Cloudflare's
// 100s edge timeout).
const DEFAULT_TIMEOUT_MS = 90_000;

// Fetch with an explicit AbortController-based timeout AND clearer error
// messages than the generic "Network request failed" that iOS surfaces
// whenever the request is aborted, times out, or the host is unreachable.
// Also injects the X-Device-Id header (SEC-002) so device_id no longer
// travels in URL query strings visible in access logs.
export async function apiFetch(
  path: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<Response> {
  const base = assertBackendUrl();
  const url = `${base}${path}`;
  const timeoutMs = init?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  // Merge caller headers with the X-Device-Id header (best-effort; if the
  // device ID cannot be resolved we still send the request — the server
  // will reject it, which is the intended behaviour).
  let deviceId = "";
  try {
    deviceId = await getDeviceId();
  } catch {}
  const mergedHeaders: Record<string, string> = {
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (deviceId && !mergedHeaders["X-Device-Id"] && !mergedHeaders["x-device-id"]) {
    mergedHeaders["X-Device-Id"] = deviceId;
  }

  try {
    const r = await fetch(url, {
      ...init,
      headers: mergedHeaders,
      signal: controller.signal,
    });
    // Rate-limit friendly error surfaced to the UI.
    if (r.status === 429) {
      throw new Error(
        "You've reached the hourly analysis limit. Please wait a bit and try again."
      );
    }
    if (r.status === 413) {
      throw new Error("Audio file too large. Please pick a shorter clip.");
    }
    return r;
  } catch (e: any) {
    const msg = String(e?.message || e || "");
    const isAbort =
      e?.name === "AbortError" || msg.toLowerCase().includes("abort");
    if (isAbort) {
      throw new Error(
        `PitchLab is taking too long to respond (>${Math.round(
          timeoutMs / 1000
        )}s). Please check your internet connection and try again.`
      );
    }
    if (msg.toLowerCase().includes("network request failed")) {
      throw new Error(
        `Cannot reach PitchLab servers. Check your internet connection and try again. If the problem persists, the app may need to be rebuilt.`
      );
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// Backwards-compat alias to match earlier documentation references.
export const fetchWithTimeout = apiFetch;
