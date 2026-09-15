from fastapi import FastAPI, APIRouter, HTTPException, Request, Header
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import gc
import logging
import json
import base64
import tempfile
import re
import uuid
from pathlib import Path
from datetime import datetime, timezone
from typing import List, Optional

import numpy as np
import librosa
import requests
import imageio_ffmpeg
from pydantic import BaseModel, Field

from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from limits.strategies import FixedWindowRateLimiter  # noqa: F401  # ensure strategy is available

from emergentintegrations.llm.chat import LlmChat, UserMessage
from emergentintegrations.llm.openai.speech_to_text import OpenAISpeechToText

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

# Make bundled ffmpeg binary available to librosa/audioread (decodes m4a, webm, mp3)
_ffmpeg_bin = imageio_ffmpeg.get_ffmpeg_exe()
os.environ["PATH"] = os.path.dirname(_ffmpeg_bin) + os.pathsep + os.environ.get("PATH", "")
os.environ["FFMPEG_BINARY"] = _ffmpeg_bin
os.environ["IMAGEIO_FFMPEG_EXE"] = _ffmpeg_bin
# Symlink bundled binary to a name audioread expects
try:
    _target = "/usr/local/bin/ffmpeg"
    if not os.path.exists(_target):
        os.symlink(_ffmpeg_bin, _target)
except Exception:
    pass

# MongoDB
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY")

# ---- Security caps (SEC-001) ----
# Absolute max size for the base64-encoded audio payload in the request body.
# 20 MB of base64 decodes to ~15 MB of raw audio — enough for a full song at
# reasonable bitrate but blocks abusive large uploads.
MAX_BASE64_BYTES = 8 * 1024 * 1024   # 8 MB encoded (base64)
MAX_DECODED_BYTES = 6 * 1024 * 1024  # 6 MB decoded (raw audio)

# Rate limiting: keyed by X-Device-Id header when present (per-device quota,
# fair for legitimate users), falling back to client IP for anonymous callers.
# NOTE: keying by IP alone breaks in production because all TestFlight users
# egress through the same Emergent/Cloudflare edge IP → 20/hour would be
# shared across ALL users, immediately blocking everyone (root cause of the
# HTTP 520 storm seen on 2026-09-10 build 3).
def _client_key(request: Request) -> str:
    did = (request.headers.get("x-device-id") or "").strip()
    if did:
        return f"dev:{did}"
    xff = request.headers.get("x-forwarded-for", "")
    if xff:
        return f"ip:{xff.split(',')[0].strip()}"
    return f"ip:{get_remote_address(request)}"

limiter = Limiter(
    key_func=_client_key,
    default_limits=[],
    strategy="fixed-window",  # deterministic under async bursts (vs moving-window default)
)

app = FastAPI()
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


# ---- Global JSON exception handler ----
# Any unhandled exception must still return JSON so the mobile client never
# sees an HTML error page (which would surface as a generic "Backend 520" in
# the app UI). This also gives us a single place to log tracebacks.
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


@app.exception_handler(StarletteHTTPException)
async def _http_exc_handler(request: Request, exc: StarletteHTTPException):
    return JSONResponse(
        {"detail": exc.detail if isinstance(exc.detail, (str, dict, list)) else str(exc.detail)},
        status_code=exc.status_code,
    )


@app.exception_handler(Exception)
async def _unhandled_exc_handler(request: Request, exc: Exception):
    logger.exception(f"Unhandled exception on {request.method} {request.url.path}")
    return JSONResponse(
        {"detail": "Internal server error. Please try again.", "type": exc.__class__.__name__},
        status_code=500,
    )


api_router = APIRouter(prefix="/api")


# ---- Device ID resolution (SEC-002) ----
def resolve_device_id(
    header_value: Optional[str],
    fallback: Optional[str] = None,
) -> str:
    """Resolve the caller's device_id.

    Priority: X-Device-Id header (new, private) > body/query fallback (legacy).
    Raises 400 if neither is present or the value is too short.
    """
    val = (header_value or "").strip() or (fallback or "").strip()
    if not val or len(val) < 8:
        raise HTTPException(status_code=400, detail="device_id required")
    return val

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)


# ---------------- Models ----------------
class AudioAnalyzeRequest(BaseModel):
    filename: str
    audio_base64: str
    language: str = "en"
    device_id: str = ""
    # Whisper vocal-language transcription is HEAVY (extra ffmpeg pass + a
    # network call to whisper-1). It's now off by default; clients that need
    # accurate flag/language detection can opt in by setting this to True.
    detect_vocals: bool = False


class SpotifyAnalyzeRequest(BaseModel):
    url: str
    language: str = "en"
    device_id: str = ""
    detect_vocals: bool = False


class AnalysisResult(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    title: str
    source: str  # "microphone" | "upload" | "spotify"
    bpm: float
    bpm_source: str  # "librosa" | "ai_estimate"
    key: str
    energy: float
    duration_seconds: float
    genre: str
    sub_genres: List[str]
    mood: str
    instruments: List[str]
    tempo_description: str
    energy_description: str
    origin_countries: List[str] = []
    vocal_language: str = ""
    vocal_language_country: str = ""
    pitch_concept: str
    pitch_marketing: str
    pitch_suno: str
    summary: str
    language: str = "en"
    device_id: str = ""
    cover_image: Optional[str] = None
    # Confidence scores 0.0 (low) - 1.0 (high). Clients should treat values
    # below 0.5 as "uncertain" and surface a warning instead of trusting the
    # label. Defaults preserve wire compatibility with older clients.
    genre_confidence: float = 0.0
    vocal_language_confidence: float = 0.0
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


# ---------------- Audio analysis helpers ----------------
KEY_NAMES = [
    "C Major", "C# Major", "D Major", "D# Major", "E Major", "F Major",
    "F# Major", "G Major", "G# Major", "A Major", "A# Major", "B Major",
    "C Minor", "C# Minor", "D Minor", "D# Minor", "E Minor", "F Minor",
    "F# Minor", "G Minor", "G# Minor", "A Minor", "A# Minor", "B Minor",
]


def estimate_key(y: np.ndarray, sr: int) -> str:
    """Estimate musical key using chroma_stft + Krumhansl-Schmuckler profiles.

    Uses chroma_stft (short-time FFT) instead of chroma_cqt (constant-Q transform)
    because CQT allocates several times more memory for its filter bank on lower
    sample rates — a serious concern in a container with tight RAM limits.
    Accuracy loss is negligible for the 12-bin summary we consume.
    """
    chroma = librosa.feature.chroma_stft(y=y, sr=sr, n_fft=2048, hop_length=512)
    chroma_mean = np.mean(chroma, axis=1)

    major_profile = np.array(
        [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
    )
    minor_profile = np.array(
        [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
    )

    scores = []
    for shift in range(12):
        rolled = np.roll(chroma_mean, -shift)
        scores.append(np.corrcoef(rolled, major_profile)[0, 1])
    for shift in range(12):
        rolled = np.roll(chroma_mean, -shift)
        scores.append(np.corrcoef(rolled, minor_profile)[0, 1])

    best = int(np.argmax(scores))
    # Free the biggest arrays before returning — helps the caller start GC sooner.
    del chroma, chroma_mean, scores
    return KEY_NAMES[best]


def analyze_audio_bytes(audio_bytes: bytes, filename: str) -> tuple[dict, str]:
    """Run librosa analysis on raw audio bytes.
    Returns (metrics_dict, path_to_wav_for_whisper). Caller must delete the wav file.
    Guarantees that on ANY error, all intermediate temp files are unlinked.
    """
    suffix = Path(filename).suffix.lower() or ".wav"
    tmp_path: Optional[str] = None
    wav_path: Optional[str] = None
    success = False
    try:
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
            tmp.write(audio_bytes)
            tmp_path = tmp.name

        # ALWAYS transcode through ffmpeg — the incoming file may claim a
        # container it does not actually match (iOS microphone often writes
        # CAF bytes into a .wav-named file, which soundfile/audioread refuses).
        # FFmpeg sniffs the real format from the bitstream and produces a
        # guaranteed-valid PCM WAV that librosa can always read.
        wav_path = tmp_path + ".pcm.wav"
        try:
            import subprocess
            # `-t 25` caps the DECODED duration to 25 seconds — matching the
            # librosa `duration=25.0` window we analyze downstream. This
            # short-circuits full-song decode for any long input, cutting
            # ffmpeg CPU/RAM by an order of magnitude on real MP3s.
            subprocess.run(
                [_ffmpeg_bin, "-y", "-i", tmp_path, "-t", "25", "-ac", "1", "-ar", "16000", wav_path],
                check=True,
                capture_output=True,
                timeout=30,
            )
        except Exception as e:
            logger.warning(f"ffmpeg transcode failed, falling back to librosa direct load: {e}")
            # Remove failed wav artifact if it was partially written
            try:
                os.unlink(wav_path)
            except Exception:
                pass
            wav_path = tmp_path

        # Load mono at 16 kHz, limit to first 25s. This keeps the numpy array
        # under ~1.6 MB (was ~8 MB at 22 kHz × 90 s) and makes every downstream
        # feature (rms, beat_track, chroma_stft) proportionally cheaper.
        y, sr = librosa.load(wav_path, sr=16000, mono=True, duration=25.0)
        if y.size == 0:
            raise ValueError("Empty audio")

        duration = float(librosa.get_duration(y=y, sr=sr))

        tempo_arr, _ = librosa.beat.beat_track(y=y, sr=sr)
        tempo = float(np.atleast_1d(tempo_arr)[0])

        # Energy = RMS mean, normalized 0..1
        rms = librosa.feature.rms(y=y)[0]
        energy = float(min(1.0, np.mean(rms) * 6.0))

        key = estimate_key(y, sr)

        # ---- Additional TIMBRE + SPECTRAL features for genre disambiguation ----
        # These are compact statistical summaries (means only) that give GPT-5.2
        # a much richer fingerprint than BPM+key+energy alone. Rounded to keep
        # the prompt small and readable.
        try:
            mfcc = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=13, n_fft=2048, hop_length=512)
            mfcc_mean = [round(float(v), 2) for v in np.mean(mfcc, axis=1)]
            del mfcc
        except Exception:
            mfcc_mean = []
        try:
            centroid = float(np.mean(librosa.feature.spectral_centroid(y=y, sr=sr)))
            bandwidth = float(np.mean(librosa.feature.spectral_bandwidth(y=y, sr=sr)))
            rolloff = float(np.mean(librosa.feature.spectral_rolloff(y=y, sr=sr, roll_percent=0.85)))
            zcr = float(np.mean(librosa.feature.zero_crossing_rate(y=y)))
        except Exception:
            centroid = bandwidth = rolloff = zcr = 0.0
        try:
            contrast = librosa.feature.spectral_contrast(y=y, sr=sr, n_bands=6)
            contrast_mean = [round(float(v), 2) for v in np.mean(contrast, axis=1)]
            del contrast
        except Exception:
            contrast_mean = []
        try:
            # Percussive / harmonic energy ratio — helps distinguish
            # drum-heavy genres (hip-hop, techno) from harmonic ones (ballads,
            # classical). We use HPSS on the same short window.
            y_harm, y_perc = librosa.effects.hpss(y)
            harmonic_energy = float(np.sqrt(np.mean(y_harm ** 2)))
            percussive_energy = float(np.sqrt(np.mean(y_perc ** 2)))
            perc_ratio = float(
                percussive_energy / (harmonic_energy + percussive_energy + 1e-9)
            )
            del y_harm, y_perc
        except Exception:
            perc_ratio = 0.5

        metrics = {
            "bpm": round(tempo, 1),
            "key": key,
            "energy": round(energy, 3),
            "duration": round(duration, 2),
            "mfcc_mean": mfcc_mean,
            "spectral_centroid_hz": round(centroid, 1),
            "spectral_bandwidth_hz": round(bandwidth, 1),
            "spectral_rolloff_hz": round(rolloff, 1),
            "zero_crossing_rate": round(zcr, 4),
            "spectral_contrast": contrast_mean,
            "percussive_ratio": round(perc_ratio, 3),
        }
        # Explicitly drop the large numpy arrays before returning; the wav file
        # is still on disk for optional Whisper transcription.
        del y, rms, tempo_arr
        gc.collect()
        success = True
        # On success: delete the original if we transcoded (keep wav for Whisper),
        # otherwise return the single path we have.
        if wav_path != tmp_path and tmp_path:
            try:
                os.unlink(tmp_path)
            except Exception:
                pass
        return metrics, wav_path
    finally:
        # On failure: unlink EVERY temp path we created so nothing leaks.
        if not success:
            for p in {tmp_path, wav_path}:
                if not p:
                    continue
                try:
                    os.unlink(p)
                except Exception:
                    pass


# ---------------- AI helpers ----------------
def tempo_description(bpm: float) -> str:
    if bpm < 70:
        return "Slow / Ballad"
    if bpm < 95:
        return "Mid-tempo Groove"
    if bpm < 115:
        return "Steady Dance"
    if bpm < 135:
        return "Upbeat / House"
    if bpm < 160:
        return "Fast / Techno"
    return "Very Fast / Drum & Bass"


def energy_description(energy: float) -> str:
    if energy < 0.25:
        return "Chill & Intimate"
    if energy < 0.5:
        return "Smooth & Atmospheric"
    if energy < 0.75:
        return "Energetic & Driving"
    return "High-Energy / Peak Time"


SYSTEM_PROMPT = (
    "You are a senior A&R music producer and AI music expert. "
    "You analyze tracks to identify genre, mood, instruments, origin countries and craft pitches. "
    "Always answer with STRICT valid JSON only, no markdown fences, no extra prose. "
    "Use natural professional language inside the JSON values."
)

# Whisper sometimes returns full English language names instead of ISO codes; map them.
FULL_LANG_TO_ISO = {
    "english": "en", "french": "fr", "spanish": "es", "german": "de",
    "italian": "it", "portuguese": "pt", "dutch": "nl", "polish": "pl",
    "swedish": "sv", "greek": "el", "japanese": "ja", "korean": "ko",
    "chinese": "zh", "mandarin": "zh", "cantonese": "zh", "russian": "ru",
    "arabic": "ar", "hindi": "hi", "turkish": "tr", "vietnamese": "vi",
    "thai": "th", "indonesian": "id", "hebrew": "he", "czech": "cs",
    "danish": "da", "finnish": "fi", "hungarian": "hu", "norwegian": "no",
    "romanian": "ro", "ukrainian": "uk", "bulgarian": "bg", "croatian": "hr",
    "slovak": "sk", "lithuanian": "lt", "latvian": "lv", "estonian": "et",
    "serbian": "sr", "slovenian": "sl", "malay": "ms", "tagalog": "tl",
    "filipino": "tl", "persian": "fa", "farsi": "fa", "urdu": "ur",
    "bengali": "bn", "tamil": "ta", "marathi": "mr", "telugu": "te",
    "swahili": "sw", "catalan": "ca", "basque": "eu", "galician": "gl",
    "afrikaans": "af",
}


def normalize_lang_code(raw: str) -> str:
    if not raw:
        return ""
    s = raw.strip().lower()
    if len(s) == 2 and s in LANG_TO_COUNTRY:
        return s
    return FULL_LANG_TO_ISO.get(s, "")


LANG_LABELS = {
    "en": "English (US)",
    "fr": "French",
    "es": "Spanish",
    "de": "German",
    "it": "Italian",
    "pt": "Portuguese",
    "nl": "Dutch",
    "pl": "Polish",
    "sv": "Swedish",
    "el": "Greek",
}

# Whisper returns ISO 639-1 codes. Map to primary country ISO 3166-1 alpha-2.
LANG_TO_COUNTRY = {
    "en": "US", "fr": "FR", "es": "ES", "de": "DE", "it": "IT",
    "pt": "PT", "nl": "NL", "pl": "PL", "sv": "SE", "el": "GR",
    "ja": "JP", "ko": "KR", "zh": "CN", "ru": "RU", "ar": "SA",
    "hi": "IN", "tr": "TR", "vi": "VN", "th": "TH", "id": "ID",
    "he": "IL", "cs": "CZ", "da": "DK", "fi": "FI", "hu": "HU",
    "no": "NO", "ro": "RO", "uk": "UA", "bg": "BG", "hr": "HR",
    "sk": "SK", "lt": "LT", "lv": "LV", "et": "EE", "sr": "RS",
    "sl": "SI", "ms": "MY", "tl": "PH", "fa": "IR", "ur": "PK",
    "bn": "BD", "ta": "IN", "mr": "IN", "te": "IN", "sw": "KE",
    "ca": "ES", "eu": "ES", "gl": "ES", "af": "ZA",
}

# Language code → localized language name for the 10 UI locales.
LANG_NAMES = {
    "en": {
        "en": "English", "fr": "French", "es": "Spanish", "de": "German",
        "it": "Italian", "pt": "Portuguese", "nl": "Dutch", "pl": "Polish",
        "sv": "Swedish", "el": "Greek", "ja": "Japanese", "ko": "Korean",
        "zh": "Chinese", "ru": "Russian", "ar": "Arabic", "hi": "Hindi",
        "tr": "Turkish",
    },
    "fr": {
        "en": "Anglais", "fr": "Français", "es": "Espagnol", "de": "Allemand",
        "it": "Italien", "pt": "Portugais", "nl": "Néerlandais", "pl": "Polonais",
        "sv": "Suédois", "el": "Grec", "ja": "Japonais", "ko": "Coréen",
        "zh": "Chinois", "ru": "Russe", "ar": "Arabe", "hi": "Hindi",
        "tr": "Turc",
    },
}


def localize_lang_name(iso: str, ui_lang: str = "en") -> str:
    if not iso:
        return ""
    names = LANG_NAMES.get(ui_lang) or LANG_NAMES["en"]
    return names.get(iso.lower(), iso.upper())


async def detect_vocal_language_from_audio(audio_path: str) -> tuple[Optional[str], float]:
    """Detect the vocal language via OpenAI Whisper.

    Returns a tuple (iso_code_or_None, confidence_0_to_1).

    Confidence is derived from Whisper's per-segment `avg_logprob` and
    `no_speech_prob`. Instrumental / very noisy clips end up with confidence
    near 0.0 so the caller can decide to hide the flag rather than guess a
    country. We also require ≥ ~4 s of actual speech across segments before
    trusting the ISO code.
    """
    if not EMERGENT_LLM_KEY:
        return None, 0.0
    transcoded: Optional[str] = None
    try:
        stt = OpenAISpeechToText(api_key=EMERGENT_LLM_KEY)
        target = audio_path
        ext = Path(audio_path).suffix.lstrip(".").lower()
        if ext not in ("mp3", "mp4", "mpeg", "mpga", "m4a", "wav", "webm"):
            target = audio_path + ".wav"
            transcoded = target
            import subprocess
            subprocess.run(
                [_ffmpeg_bin, "-y", "-i", audio_path, "-ac", "1", "-ar", "16000", target],
                check=True, capture_output=True, timeout=30,
            )
        with open(target, "rb") as _fh:
            resp = await stt.transcribe(_fh, model="whisper-1", response_format="verbose_json")

        # Extract raw language + segments regardless of client library shape
        def _get(obj, key, default=None):
            if hasattr(obj, key):
                return getattr(obj, key)
            if isinstance(obj, dict):
                return obj.get(key, default)
            return default

        detected = _get(resp, "language")
        segments = _get(resp, "segments") or []
        text = (_get(resp, "text") or "").strip()

        # Derive a confidence score from the segments Whisper produced.
        # `avg_logprob` ranges roughly -1.0 (bad) .. 0.0 (perfect).
        # `no_speech_prob` ranges 0.0 (speech) .. 1.0 (silence/music).
        speech_segments = []
        for s in segments:
            nsp = float(_get(s, "no_speech_prob", 1.0) or 1.0)
            alp = float(_get(s, "avg_logprob", -1.0) or -1.0)
            start = float(_get(s, "start", 0.0) or 0.0)
            end = float(_get(s, "end", 0.0) or 0.0)
            if nsp < 0.6:  # segment is likely speech
                speech_segments.append({"logprob": alp, "duration": max(0.0, end - start)})

        total_speech_s = sum(seg["duration"] for seg in speech_segments)
        if speech_segments:
            avg_logprob = sum(seg["logprob"] for seg in speech_segments) / len(speech_segments)
        else:
            avg_logprob = -1.0

        # Map logprob (-1..0) to (0..1) then damp by speech-length coverage.
        logprob_conf = max(0.0, min(1.0, 1.0 + avg_logprob))
        # If we heard < 4 s of speech, treat as unreliable regardless of logprob.
        coverage = min(1.0, total_speech_s / 4.0)
        # Additionally require a non-trivial transcript.
        text_conf = 0.0 if len(text) < 6 else min(1.0, len(text) / 40.0)

        confidence = round(logprob_conf * coverage * (0.5 + 0.5 * text_conf), 3)

        iso = normalize_lang_code(detected or "")
        if not iso:
            return None, 0.0
        return iso, confidence
    except Exception as e:
        logger.warning(f"Whisper detection failed: {e}")
        return None, 0.0
    finally:
        if transcoded:
            try:
                os.unlink(transcoded)
            except Exception:
                pass


def build_prompt(meta: dict, title: str, has_audio_metrics: bool, language: str = "en", artist: str = "") -> str:
    # Build a compact multi-line features block. GPT-5.2 can weigh these
    # spectral fingerprints against its own genre knowledge and produce a
    # meaningful confidence score instead of a blind guess.
    if has_audio_metrics:
        mfcc = meta.get("mfcc_mean") or []
        contrast = meta.get("spectral_contrast") or []
        metrics_str = (
            f"Measured BPM: {meta.get('bpm')}\n"
            f"Estimated Key: {meta.get('key')}\n"
            f"Energy (0-1 RMS): {meta.get('energy')}\n"
            f"Duration analysed: {meta.get('duration')}s\n"
            f"Spectral centroid (Hz): {meta.get('spectral_centroid_hz')}\n"
            f"Spectral bandwidth (Hz): {meta.get('spectral_bandwidth_hz')}\n"
            f"Spectral rolloff 85% (Hz): {meta.get('spectral_rolloff_hz')}\n"
            f"Zero-crossing rate: {meta.get('zero_crossing_rate')}\n"
            f"Percussive / total energy ratio: {meta.get('percussive_ratio')} "
            f"(higher ⇒ drum-heavy; lower ⇒ harmonic/vocal-driven)\n"
            f"MFCC[1..13] means: {mfcc}\n"
            f"Spectral contrast per-band means: {contrast}\n"
        )
    else:
        metrics_str = "No audio metrics available — infer from track knowledge.\n"

    lang_label = LANG_LABELS.get(language, "English (US)")
    lang_instr = (
        f"Write ALL string values (genre, sub_genres, mood, instruments, tempo_description, "
        f"energy_description, summary, pitch_concept, pitch_marketing) in {lang_label}. "
        f"EXCEPTION: pitch_suno MUST stay in English (Suno/Udio parses English prompts best). "
        f"Country names in origin_countries: use their {lang_label} names."
    )
    artist_line = f"Artist: \"{artist}\"\n" if artist else ""
    accuracy_rule = (
        "\nCRITICAL ACCURACY RULES (use ALL the measured features to disambiguate the genre):\n"
        "- Base your analysis on the ACTUAL measured audio features above.\n"
        "- Percussive-ratio > 0.55 with BPM 90-105 strongly suggests hip-hop / trap.\n"
        "- Percussive-ratio > 0.55 with BPM 120-135 suggests house / techno / EDM.\n"
        "- Percussive-ratio < 0.35 with low centroid ⇒ ballad / classical / ambient.\n"
        "- High spectral centroid (>4000 Hz) + high ZCR ⇒ noisier textures (rock, metal, distorted electronic).\n"
        "- Low centroid (<1800 Hz) + smooth MFCCs ⇒ smooth vocal / R&B / lounge.\n"
        "- If Energy > 0.55 AND BPM > 130 → tempo_description must reflect a fast/energetic feel.\n"
        "- If Energy < 0.30 only, then use 'chill'/'low energy' descriptors.\n"
        "- If features clearly contradict the title (e.g. metadata says 'ballad' but percussive_ratio=0.7, BPM=140), TRUST the features.\n"
        "- Return a numeric genre_confidence in [0.0, 1.0]. Use ≥0.75 only if the features strongly and consistently point to one genre; use ≤0.5 when features look ambiguous or contradictory.\n"
        "- origin_countries must match the actual genre origin, not a random country.\n"
    ) if has_audio_metrics else (
        "\nCRITICAL ACCURACY RULES:\n"
        "- No audio features are available. Set genre_confidence ≤ 0.5.\n"
        "- If you don't recognize the artist, say so implicitly by keeping origin_countries broad "
        "(e.g. ['US','GB'] for anglo-pop) rather than inventing France/Germany.\n"
        "- Never assume French or German origin without strong evidence in the title.\n"
    )
    return (
        f"Track: \"{title}\"\n"
        f"{artist_line}"
        f"{metrics_str}"
        f"{accuracy_rule}"
        f"\n{lang_instr}\n"
        "\nReturn ONLY this JSON shape:\n"
        "{\n"
        "  \"genre\": \"primary genre\",\n"
        "  \"genre_confidence\": 0.85,\n"
        "  \"sub_genres\": [\"sub1\", \"sub2\", \"sub3\"],\n"
        "  \"mood\": \"2-4 words mood\",\n"
        "  \"instruments\": [\"inst1\", \"inst2\", \"inst3\", \"inst4\"],\n"
        "  \"origin_countries\": [\"US\", \"GB\", \"FR\"],\n"
        "  \"vocal_language\": \"language sung in the track (or 'Instrumental')\",\n"
        "  \"vocal_language_country\": \"XX\",\n"
        "  \"tempo_description\": \"2-4 words tempo feel (e.g. Upbeat House, Slow Ballad)\",\n"
        "  \"energy_description\": \"2-4 words energy feel (e.g. Energetic & Driving)\",\n"
        "  \"ai_bpm_estimate\": 120,\n"
        "  \"ai_key_estimate\": \"C Major\",\n"
        "  \"summary\": \"1-2 sentence vibe description\",\n"
        "  \"pitch_concept\": \"A creative concept + lyric direction for a similar track. 3-5 sentences.\",\n"
        "  \"pitch_marketing\": \"A pitch paragraph aimed at labels, playlists curators and TikTok. 3-5 sentences with hooks and target audience.\",\n"
        "  \"pitch_suno\": \"A ready-to-paste prompt for Suno/Udio AI music generators (IN ENGLISH) including style tags, BPM, key, instruments and mood. One paragraph, packed with descriptors.\"\n"
        "}\n"
        "CRITICAL FOR origin_countries: return 2-4 ISO 3166-1 alpha-2 country codes ONLY "
        "(e.g. 'US', 'GB', 'FR', 'JP', 'BR', 'DE', 'JM', 'ZA') associated with this genre's "
        "origin, scene or popularity. NEVER return full names, only 2-letter codes uppercase.\n"
        "CRITICAL FOR vocal_language_country: return ONE ISO 3166-1 alpha-2 code representing "
        "the primary country of the language sung on the track (e.g. English → 'US' or 'GB', "
        "French → 'FR', Spanish → 'ES', Portuguese → 'BR' or 'PT'). If purely instrumental, "
        "return the empty string ''."
    )


import asyncio


# Hard upper bound for the GPT-5.2 call. Cloudflare cuts off origin responses
# around 100 s, so we deliberately give up on the LLM after 45 s and let the
# caller ship a partial result built from the already-computed librosa
# metrics. This trades a nicer AI narrative for a guaranteed response.
LLM_TIMEOUT_S = 45


async def call_llm(prompt: str, session_id: str) -> dict:
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=session_id,
        system_message=SYSTEM_PROMPT,
    ).with_model("openai", "gpt-5.2")

    # Enforce a hard deadline on the LLM call. asyncio.TimeoutError propagates
    # to the route, which then builds a librosa-only partial response.
    raw = await asyncio.wait_for(
        chat.send_message(UserMessage(text=prompt)),
        timeout=LLM_TIMEOUT_S,
    )
    raw = raw.strip()
    # Strip code fences if present
    if raw.startswith("```"):
        raw = re.sub(r"^```(?:json)?", "", raw).strip()
        if raw.endswith("```"):
            raw = raw[:-3].strip()
    # Try direct parse; fallback to first {...} block
    try:
        return json.loads(raw)
    except Exception:
        m = re.search(r"\{[\s\S]*\}", raw)
        if m:
            return json.loads(m.group(0))
        raise


def extract_spotify_id(url: str) -> Optional[str]:
    m = re.search(r"spotify\.com/(?:intl-[a-z]+/)?track/([a-zA-Z0-9]+)", url)
    return m.group(1) if m else None


def fetch_spotify_metadata(url: str) -> dict:
    """Use Spotify oEmbed (no auth) to get title + thumbnail. Also parse the embed HTML
    to extract artist name and 30s preview_url when available.
    Hard timeouts are enforced on every HTTP call to avoid blocking the analysis
    pipeline for more than ~15s total.
    """
    meta = {"title": "Spotify Track", "artist": "", "thumbnail": None, "preview_url": None}
    try:
        r = requests.get(
            "https://open.spotify.com/oembed",
            params={"url": url},
            timeout=(5, 5),  # (connect, read)
        )
        if r.status_code == 200:
            data = r.json()
            meta["title"] = data.get("title", "Unknown Track")
            meta["thumbnail"] = data.get("thumbnail_url")
    except Exception as e:
        logger.warning(f"Spotify oEmbed failed: {e}")

    # Try to enrich with artist + preview by scraping the embed page.
    track_id = extract_spotify_id(url)
    if track_id:
        try:
            embed_url = f"https://open.spotify.com/embed/track/{track_id}"
            r = requests.get(embed_url, timeout=(5, 5), headers={
                "User-Agent": "Mozilla/5.0 (compatible; PitchLab/1.0)",
            })
            if r.status_code == 200:
                html = r.text
                # Locate the __NEXT_DATA__ script (contains title, subtitle, audioPreview.url)
                m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html, re.DOTALL)
                if m:
                    try:
                        nd = json.loads(m.group(1))
                        entity = (
                            nd.get("props", {})
                              .get("pageProps", {})
                              .get("state", {})
                              .get("data", {})
                              .get("entity", {})
                        )
                        if entity:
                            if entity.get("title"):
                                meta["title"] = entity["title"]
                            if entity.get("subtitle"):
                                meta["artist"] = entity["subtitle"]
                            # Fallback: newer Spotify schema uses entity.artists[].name
                            if not meta["artist"]:
                                artists = entity.get("artists") or []
                                names = [a.get("name", "") for a in artists if isinstance(a, dict) and a.get("name")]
                                if names:
                                    meta["artist"] = ", ".join(names)
                            preview = entity.get("audioPreview") or {}
                            if preview.get("url"):
                                meta["preview_url"] = preview["url"]
                    except Exception as inner:
                        logger.warning(f"Embed JSON parse failed: {inner}")
        except Exception as e:
            logger.warning(f"Spotify embed scrape failed: {e}")

    return meta


def _partial_ai_from_metrics(metrics: dict, language: str = "en") -> dict:
    """Build a librosa-only fallback dict shaped like the LLM JSON output.
    Used when the GPT-5.2 call times out or errors so the client still gets
    a usable response (BPM, key, energy, duration) instead of an HTTP 500/520.
    """
    bpm = float(metrics.get("bpm") or 0)
    energy_v = float(metrics.get("energy") or 0)
    return {
        "genre": "Analysis pending",
        "genre_confidence": 0.0,
        "sub_genres": [],
        "mood": "—",
        "instruments": [],
        "origin_countries": [],
        "vocal_language": "",
        "vocal_language_country": "",
        "tempo_description": tempo_description(bpm),
        "energy_description": energy_description(energy_v),
        "ai_bpm_estimate": bpm,
        "ai_key_estimate": metrics.get("key") or "—",
        "summary": "AI narrative is still being generated. The audio metrics below (BPM, key, energy) are measured directly from your track.",
        "pitch_concept": "",
        "pitch_marketing": "",
        "pitch_suno": "",
    }


# ---- Confidence thresholds & uncertainty labels ----
# Genre or vocal-language confidence below these thresholds is surfaced to the
# client as an explicit "uncertain" marker rather than a wrong label.
GENRE_CONF_MIN = 0.5
VOCAL_LANG_CONF_MIN = 0.5
GENRE_UNCERTAIN_LABEL = "Uncertain"
VOCAL_UNCLEAR_LABEL = "Unclear"


def _resolve_confidence(
    ai: dict,
    whisper: Optional[tuple],
    ui_language: str,
) -> dict:
    """Compute the final (genre, genre_confidence, vocal_language,
    vocal_language_country, vocal_language_confidence) tuple applying the
    thresholds above. `whisper` is (iso, confidence) or None.
    """
    # --- Genre ---
    raw_conf = ai.get("genre_confidence")
    try:
        genre_conf = float(raw_conf) if raw_conf is not None else 0.6
    except (TypeError, ValueError):
        genre_conf = 0.6
    genre_conf = max(0.0, min(1.0, genre_conf))
    genre_val = (ai.get("genre") or "").strip()
    if not genre_val or genre_conf < GENRE_CONF_MIN:
        # Preserve AI hint in sub_genres but explicitly flag as uncertain.
        genre_val_final = GENRE_UNCERTAIN_LABEL
    else:
        genre_val_final = genre_val

    # --- Vocal language ---
    if whisper and whisper[0]:
        iso, wconf = whisper
        wconf = max(0.0, min(1.0, float(wconf or 0.0)))
        if wconf >= VOCAL_LANG_CONF_MIN:
            vocal_cc = LANG_TO_COUNTRY.get(iso, "").upper()
            vocal_lang_name = localize_lang_name(iso, ui_language)
            vocal_conf = wconf
        else:
            # Whisper heard SOMETHING but not confidently — mark unclear.
            vocal_cc = ""
            vocal_lang_name = VOCAL_UNCLEAR_LABEL
            vocal_conf = wconf
    else:
        # No Whisper data (opt-out or Whisper failed) → fall back to GPT guess.
        ai_lang = (ai.get("vocal_language") or "").strip()
        ai_cc = (ai.get("vocal_language_country") or "").upper().strip()
        if ai_lang.lower() in ("instrumental", "instrumentale", "nessuno", "instrumental music"):
            # AI is telling us there are no vocals — treat as certain.
            vocal_lang_name = ai_lang or "Instrumental"
            vocal_cc = ""
            vocal_conf = 1.0
        elif ai_lang:
            # GPT guessed a language from the title only — mark medium-low.
            vocal_lang_name = ai_lang
            vocal_cc = ai_cc if len(ai_cc) == 2 else ""
            vocal_conf = 0.3
        else:
            vocal_lang_name = ""
            vocal_cc = ""
            vocal_conf = 0.0

    return {
        "genre": genre_val_final,
        "genre_confidence": round(genre_conf, 3),
        "vocal_language": vocal_lang_name,
        "vocal_language_country": vocal_cc,
        "vocal_language_confidence": round(vocal_conf, 3),
    }


# ---------------- Routes ----------------
@api_router.get("/")
async def root():
    return {"message": "Music Analyzer API", "status": "ok"}


@api_router.post("/analyze/audio", response_model=AnalysisResult)
@limiter.limit("30/hour")
async def analyze_audio(
    request: Request,
    req: AudioAnalyzeRequest,
    x_device_id: Optional[str] = Header(default=None, alias="X-Device-Id"),
):
    # SEC-002: prefer X-Device-Id header, fallback to body for legacy clients.
    device_id = resolve_device_id(x_device_id, req.device_id)

    # SEC-001: hard cap on encoded payload size BEFORE any decode/AI work.
    if len(req.audio_base64) > MAX_BASE64_BYTES:
        raise HTTPException(status_code=413, detail="Audio payload too large (max 8MB)")

    try:
        audio_bytes = base64.b64decode(req.audio_base64)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid base64 audio")

    if len(audio_bytes) < 1000:
        raise HTTPException(status_code=400, detail="Audio too small")
    if len(audio_bytes) > MAX_DECODED_BYTES:
        raise HTTPException(status_code=413, detail="Decoded audio too large (max 6MB)")

    # Librosa/ffmpeg pipeline runs in a worker thread with a hard 35 s
    # deadline so a slow decode NEVER holds the event loop long enough for
    # the reverse-proxy to kill us (Cloudflare ~100 s edge timeout). On
    # deadline miss we ship a shell partial response instead of a 5xx.
    source = "microphone" if "record" in req.filename.lower() else "upload"
    title = Path(req.filename).stem or "Untitled Track"

    try:
        metrics, wav_for_stt = await asyncio.wait_for(
            asyncio.to_thread(analyze_audio_bytes, audio_bytes, req.filename),
            timeout=35.0,
        )
    except asyncio.TimeoutError:
        logger.warning("analyze_audio_bytes exceeded 35s — returning partial shell result")
        empty_metrics = {"bpm": 0.0, "key": "—", "energy": 0.0, "duration": 0.0}
        fb = _partial_ai_from_metrics(empty_metrics, language=req.language)
        shell = AnalysisResult(
            title=title,
            source=source,
            bpm=0.0,
            bpm_source="timeout",
            key="—",
            energy=0.0,
            duration_seconds=0.0,
            genre=fb["genre"],
            sub_genres=[],
            mood="—",
            instruments=[],
            origin_countries=[],
            vocal_language="",
            vocal_language_country="",
            tempo_description=fb["tempo_description"],
            energy_description=fb["energy_description"],
            language=req.language,
            device_id=device_id,
            pitch_concept="",
            pitch_marketing="",
            pitch_suno="",
            summary="Audio analysis took too long. Please try a shorter clip or a different file.",
        )
        await db.analyses.insert_one(shell.model_dump())
        return shell
    except Exception as e:
        logger.exception("Librosa analysis failed")
        raise HTTPException(status_code=400, detail=f"Audio analysis failed: {e}")

    # Whisper vocal language detection (ISO 639-1 code + confidence 0..1).
    # OPT-IN: skipped by default to keep memory + latency low. Client sets
    # detect_vocals=true when it wants the vocal-language flag/country.
    whisper: Optional[tuple] = None
    if req.detect_vocals:
        try:
            whisper = await detect_vocal_language_from_audio(wav_for_stt)
        except Exception as e:
            logger.warning(f"Whisper wrapper failed: {e}")
    try:
        os.unlink(wav_for_stt)
    except Exception:
        pass
    gc.collect()

    llm_timed_out = False
    try:
        ai = await call_llm(
            build_prompt(metrics, title, True, language=req.language),
            session_id=f"audio-{uuid.uuid4()}",
        )
    except asyncio.TimeoutError:
        logger.warning(f"LLM call exceeded {LLM_TIMEOUT_S}s — returning partial result with librosa metrics only")
        ai = _partial_ai_from_metrics(metrics, language=req.language)
        llm_timed_out = True
    except Exception as e:
        logger.exception("LLM call failed")
        raise HTTPException(status_code=502, detail=f"AI analysis failed: {e}")

    # Apply confidence thresholds → surface uncertainty explicitly.
    conf = _resolve_confidence(ai, whisper, req.language)

    ai_origin = [c.upper() for c in (ai.get("origin_countries") or []) if isinstance(c, str) and len(c) == 2]
    if conf["vocal_language_country"] and len(conf["vocal_language_country"]) == 2 and conf["vocal_language_country"] not in ai_origin:
        ai_origin.append(conf["vocal_language_country"])

    result = AnalysisResult(
        title=title,
        source=source,
        bpm=metrics["bpm"],
        bpm_source="librosa",
        key=metrics["key"],
        energy=metrics["energy"],
        duration_seconds=metrics["duration"],
        genre=conf["genre"],
        genre_confidence=conf["genre_confidence"],
        sub_genres=ai.get("sub_genres", []),
        mood=ai.get("mood", "—"),
        instruments=ai.get("instruments", []),
        origin_countries=ai_origin,
        vocal_language=conf["vocal_language"],
        vocal_language_country=conf["vocal_language_country"],
        vocal_language_confidence=conf["vocal_language_confidence"],
        tempo_description=ai.get("tempo_description") or tempo_description(metrics["bpm"]),
        energy_description=ai.get("energy_description") or energy_description(metrics["energy"]),
        language=req.language,
        device_id=device_id,
        pitch_concept=ai.get("pitch_concept", ""),
        pitch_marketing=ai.get("pitch_marketing", ""),
        pitch_suno=ai.get("pitch_suno", ""),
        summary=ai.get("summary", ""),
    )

    await db.analyses.insert_one(result.model_dump())
    return result


@api_router.post("/analyze/spotify", response_model=AnalysisResult)
@limiter.limit("30/hour")
async def analyze_spotify(
    request: Request,
    req: SpotifyAnalyzeRequest,
    x_device_id: Optional[str] = Header(default=None, alias="X-Device-Id"),
):
    device_id = resolve_device_id(x_device_id, req.device_id)
    if "spotify.com" not in req.url and "spotify:" not in req.url:
        raise HTTPException(status_code=400, detail="Not a Spotify URL")

    meta = fetch_spotify_metadata(req.url)
    title = meta["title"]
    artist = meta.get("artist", "")

    # If a 30s preview MP3 is available, run the FULL audio pipeline for real
    # accuracy. Guard the whole preview phase with a 35-second budget so we
    # never exceed Cloudflare's 100 s edge timeout even if librosa or the
    # network is slow: if the budget is blown we fall through to AI-only.
    metrics = None
    wav_for_stt = None
    whisper: Optional[tuple] = None
    preview_url = meta.get("preview_url")
    if preview_url:
        import asyncio as _asyncio

        def _do_preview():
            local_wav = None
            try:
                pr = requests.get(preview_url, timeout=(5, 10))
                if pr.status_code != 200 or len(pr.content) <= 5000:
                    return None, None
                m, wp = analyze_audio_bytes(pr.content, "spotify_preview.mp3")
                return m, wp
            except Exception as e:
                logger.warning(f"Preview download/analysis failed: {e}")
                return None, local_wav

        try:
            metrics, wav_for_stt = await _asyncio.wait_for(
                _asyncio.to_thread(_do_preview),
                timeout=35.0,
            )
        except _asyncio.TimeoutError:
            logger.warning("Spotify preview processing exceeded 35s budget — falling back to AI-only")
            metrics, wav_for_stt = None, None
        except Exception as e:
            logger.warning(f"Preview pipeline error: {e}")
            metrics, wav_for_stt = None, None

        if req.detect_vocals and wav_for_stt:
            try:
                whisper = await _asyncio.wait_for(
                    detect_vocal_language_from_audio(wav_for_stt),
                    timeout=20.0,
                )
            except _asyncio.TimeoutError:
                logger.warning("Whisper on Spotify preview exceeded 20s budget — skipping vocal detection")
            except Exception as e:
                logger.warning(f"Whisper on preview failed: {e}")

        if wav_for_stt:
            try:
                os.unlink(wav_for_stt)
            except Exception:
                pass
        gc.collect()

    has_metrics = metrics is not None
    prompt = build_prompt(metrics or {}, title, has_metrics, language=req.language, artist=artist)

    try:
        ai = await call_llm(prompt, session_id=f"spotify-{uuid.uuid4()}")
    except asyncio.TimeoutError:
        logger.warning(f"LLM call exceeded {LLM_TIMEOUT_S}s (Spotify) — returning partial result")
        # If we have librosa metrics from the preview, use them; otherwise use
        # neutral placeholders so the client still receives a well-formed JSON.
        ai = _partial_ai_from_metrics(metrics or {}, language=req.language)
    except Exception as e:
        logger.exception("LLM call failed")
        raise HTTPException(status_code=502, detail=f"AI analysis failed: {e}")

    if has_metrics:
        bpm_val = metrics["bpm"]
        key_val = metrics["key"]
        energy_val = metrics["energy"]
        duration_val = metrics["duration"]
        bpm_source = "librosa"
    else:
        bpm_val = float(ai.get("ai_bpm_estimate") or 120)
        key_val = ai.get("ai_key_estimate") or "C Major"
        energy_val = 0.6
        duration_val = 0.0
        bpm_source = "ai_estimate"

    # Confidence resolution — same threshold logic as the audio route. When
    # there are no librosa metrics we downgrade genre confidence automatically
    # because GPT is guessing purely from the title.
    conf = _resolve_confidence(ai, whisper, req.language)
    if not has_metrics and conf["genre_confidence"] > 0.5:
        conf["genre_confidence"] = 0.5  # never claim high confidence without features
        # Keep the AI's genre label as a soft hint though.

    ai_origin = [c.upper() for c in (ai.get("origin_countries") or []) if isinstance(c, str) and len(c) == 2]
    if conf["vocal_language_country"] and len(conf["vocal_language_country"]) == 2 and conf["vocal_language_country"] not in ai_origin:
        ai_origin.append(conf["vocal_language_country"])

    result = AnalysisResult(
        title=title,
        source="spotify",
        bpm=bpm_val,
        bpm_source=bpm_source,
        key=key_val,
        energy=energy_val,
        duration_seconds=duration_val,
        genre=conf["genre"],
        genre_confidence=conf["genre_confidence"],
        sub_genres=ai.get("sub_genres", []),
        mood=ai.get("mood", "—"),
        instruments=ai.get("instruments", []),
        origin_countries=ai_origin,
        vocal_language=conf["vocal_language"],
        vocal_language_country=conf["vocal_language_country"],
        vocal_language_confidence=conf["vocal_language_confidence"],
        tempo_description=ai.get("tempo_description") or tempo_description(bpm_val),
        energy_description=ai.get("energy_description") or energy_description(energy_val),
        language=req.language,
        device_id=device_id,
        pitch_concept=ai.get("pitch_concept", ""),
        pitch_marketing=ai.get("pitch_marketing", ""),
        pitch_suno=ai.get("pitch_suno", ""),
        summary=ai.get("summary", ""),
        cover_image=meta.get("thumbnail"),
    )

    await db.analyses.insert_one(result.model_dump())
    return result


@api_router.get("/history", response_model=List[AnalysisResult])
async def history(
    device_id: str = "",
    x_device_id: Optional[str] = Header(default=None, alias="X-Device-Id"),
):
    did = resolve_device_id(x_device_id, device_id)
    items = await db.analyses.find({"device_id": did}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return [AnalysisResult(**i) for i in items]


@api_router.get("/analysis/{analysis_id}", response_model=AnalysisResult)
async def get_analysis(
    analysis_id: str,
    device_id: str = "",
    x_device_id: Optional[str] = Header(default=None, alias="X-Device-Id"),
):
    did = resolve_device_id(x_device_id, device_id)
    item = await db.analyses.find_one({"id": analysis_id, "device_id": did}, {"_id": 0})
    if not item:
        raise HTTPException(status_code=404, detail="Not found")
    return AnalysisResult(**item)


@api_router.delete("/analysis/{analysis_id}")
async def delete_analysis(
    analysis_id: str,
    device_id: str = "",
    x_device_id: Optional[str] = Header(default=None, alias="X-Device-Id"),
):
    did = resolve_device_id(x_device_id, device_id)
    res = await db.analyses.delete_one({"id": analysis_id, "device_id": did})
    return {"deleted": res.deleted_count}


@api_router.delete("/history")
async def delete_all_history(
    device_id: str = "",
    x_device_id: Optional[str] = Header(default=None, alias="X-Device-Id"),
):
    """Delete every analysis belonging to the caller's device_id.
    Strictly scoped to the caller — never touches other devices' data.
    """
    did = resolve_device_id(x_device_id, device_id)
    res = await db.analyses.delete_many({"device_id": did})
    return {"deleted": res.deleted_count}


app.include_router(api_router)

# CORS: no cookie-based auth is used, so we disable credentials and keep the
# wildcard for mobile clients (native fetch does not send Origin from iOS,
# but Expo dev/web previews may). Dropping `allow_credentials=True` avoids
# the Starlette reflect-origin quirk flagged by the audit.
app.add_middleware(
    CORSMiddleware,
    allow_credentials=False,
    allow_origins=["*"],
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-Device-Id", "Authorization"],
    expose_headers=[],
)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
