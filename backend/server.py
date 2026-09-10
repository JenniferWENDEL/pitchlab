from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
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

app = FastAPI()
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)


# ---------------- Models ----------------
class AudioAnalyzeRequest(BaseModel):
    filename: str
    audio_base64: str
    language: str = "en"
    device_id: str = ""


class SpotifyAnalyzeRequest(BaseModel):
    url: str
    language: str = "en"
    device_id: str = ""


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
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


# ---------------- Audio analysis helpers ----------------
KEY_NAMES = [
    "C Major", "C# Major", "D Major", "D# Major", "E Major", "F Major",
    "F# Major", "G Major", "G# Major", "A Major", "A# Major", "B Major",
    "C Minor", "C# Minor", "D Minor", "D# Minor", "E Minor", "F Minor",
    "F# Minor", "G Minor", "G# Minor", "A Minor", "A# Minor", "B Minor",
]


def estimate_key(y: np.ndarray, sr: int) -> str:
    """Estimate musical key using chroma + Krumhansl-Schmuckler profiles."""
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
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
    return KEY_NAMES[best]


def analyze_audio_bytes(audio_bytes: bytes, filename: str) -> tuple[dict, str]:
    """Run librosa analysis on raw audio bytes.
    Returns (metrics_dict, path_to_wav_for_whisper). Caller must delete the wav file.
    """
    suffix = Path(filename).suffix.lower() or ".wav"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(audio_bytes)
        tmp_path = tmp.name

    # For non-native formats, transcode to WAV via bundled ffmpeg (soundfile can then read it)
    wav_path = tmp_path
    needs_transcode = suffix not in (".wav", ".flac", ".ogg", ".oga")
    if needs_transcode:
        wav_path = tmp_path + ".wav"
        try:
            import subprocess
            subprocess.run(
                [_ffmpeg_bin, "-y", "-i", tmp_path, "-ac", "1", "-ar", "22050", wav_path],
                check=True,
                capture_output=True,
                timeout=30,
            )
        except Exception as e:
            logger.warning(f"ffmpeg transcode failed, falling back to librosa direct load: {e}")
            wav_path = tmp_path

    try:
        # Load mono at 22050 Hz, limit to first 90s for speed
        y, sr = librosa.load(wav_path, sr=22050, mono=True, duration=90.0)
        if y.size == 0:
            raise ValueError("Empty audio")

        duration = float(librosa.get_duration(y=y, sr=sr))

        tempo_arr, _ = librosa.beat.beat_track(y=y, sr=sr)
        tempo = float(np.atleast_1d(tempo_arr)[0])

        # Energy = RMS mean, normalized 0..1
        rms = librosa.feature.rms(y=y)[0]
        energy = float(min(1.0, np.mean(rms) * 6.0))

        key = estimate_key(y, sr)

        metrics = {
            "bpm": round(tempo, 1),
            "key": key,
            "energy": round(energy, 3),
            "duration": round(duration, 2),
        }
    finally:
        # Only delete the original if we transcoded (we keep the wav for Whisper)
        if wav_path != tmp_path:
            try:
                os.unlink(tmp_path)
            except Exception:
                pass

    return metrics, wav_path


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


async def detect_vocal_language_from_audio(audio_path: str) -> Optional[str]:
    """Use OpenAI Whisper via emergentintegrations to detect the vocal language.
    Returns ISO 639-1 code (e.g. 'ja') or None if detection fails / instrumental.
    """
    if not EMERGENT_LLM_KEY:
        return None
    try:
        stt = OpenAISpeechToText(api_key=EMERGENT_LLM_KEY)
        # Convert to a Whisper-supported extension if needed. Prefer wav for reliability.
        target = audio_path
        ext = Path(audio_path).suffix.lstrip(".").lower()
        if ext not in ("mp3", "mp4", "mpeg", "mpga", "m4a", "wav", "webm"):
            target = audio_path + ".wav"
            import subprocess
            subprocess.run(
                [_ffmpeg_bin, "-y", "-i", audio_path, "-ac", "1", "-ar", "16000", target],
                check=True, capture_output=True, timeout=30,
            )
        resp = await stt.transcribe(open(target, "rb"), model="whisper-1", response_format="verbose_json")
        # LiteLLM returns a dict-like object with .language field
        detected = None
        if hasattr(resp, "language"):
            detected = resp.language
        elif isinstance(resp, dict):
            detected = resp.get("language")
        return normalize_lang_code(detected or "")
    except Exception as e:
        logger.warning(f"Whisper detection failed: {e}")
        return None


def build_prompt(meta: dict, title: str, has_audio_metrics: bool, language: str = "en", artist: str = "") -> str:
    metrics_str = (
        f"Measured BPM: {meta.get('bpm')}\n"
        f"Estimated Key: {meta.get('key')}\n"
        f"Energy (0-1): {meta.get('energy')}\n"
        f"Duration: {meta.get('duration')}s\n"
        if has_audio_metrics
        else "No audio metrics available — infer from track knowledge.\n"
    )
    lang_label = LANG_LABELS.get(language, "English (US)")
    lang_instr = (
        f"Write ALL string values (genre, sub_genres, mood, instruments, tempo_description, "
        f"energy_description, summary, pitch_concept, pitch_marketing) in {lang_label}. "
        f"EXCEPTION: pitch_suno MUST stay in English (Suno/Udio parses English prompts best). "
        f"Country names in origin_countries: use their {lang_label} names."
    )
    artist_line = f"Artist: \"{artist}\"\n" if artist else ""
    accuracy_rule = (
        "\nCRITICAL ACCURACY RULES:\n"
        "- Base your analysis on the ACTUAL measured audio metrics above (BPM, key, energy).\n"
        "- If Energy is above 0.55 AND BPM is above 130, tempo_description must reflect a fast/energetic feel.\n"
        "- If Energy is below 0.30, only then use 'chill', 'low energy' style descriptors.\n"
        "- Do NOT invent a genre based only on the title if it contradicts the measured metrics.\n"
        "- If you don't recognize the artist, prioritize the audio metrics over any guess.\n"
        "- origin_countries must match the actual genre origin, not a random country.\n"
    ) if has_audio_metrics else (
        "\nCRITICAL ACCURACY RULES:\n"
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


async def call_llm(prompt: str, session_id: str) -> dict:
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=session_id,
        system_message=SYSTEM_PROMPT,
    ).with_model("openai", "gpt-5.2")

    raw = await chat.send_message(UserMessage(text=prompt))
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
    to extract artist name and 30s preview_url when available."""
    meta = {"title": "Spotify Track", "artist": "", "thumbnail": None, "preview_url": None}
    try:
        r = requests.get(
            "https://open.spotify.com/oembed",
            params={"url": url},
            timeout=10,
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
            r = requests.get(embed_url, timeout=10, headers={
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


# ---------------- Routes ----------------
@api_router.get("/")
async def root():
    return {"message": "Music Analyzer API", "status": "ok"}


@api_router.post("/analyze/audio", response_model=AnalysisResult)
async def analyze_audio(req: AudioAnalyzeRequest):
    if not req.device_id or len(req.device_id) < 8:
        raise HTTPException(status_code=400, detail="device_id required")
    try:
        audio_bytes = base64.b64decode(req.audio_base64)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid base64 audio")

    if len(audio_bytes) < 1000:
        raise HTTPException(status_code=400, detail="Audio too small")

    try:
        metrics, wav_for_stt = analyze_audio_bytes(audio_bytes, req.filename)
    except Exception as e:
        logger.exception("Librosa analysis failed")
        raise HTTPException(status_code=400, detail=f"Audio analysis failed: {e}")

    source = "microphone" if "record" in req.filename.lower() else "upload"
    title = Path(req.filename).stem or "Untitled Track"

    # Whisper vocal language detection (ISO 639-1 code, e.g. 'ja', 'en', 'fr')
    detected_iso = None
    try:
        detected_iso = await detect_vocal_language_from_audio(wav_for_stt)
    except Exception as e:
        logger.warning(f"Whisper wrapper failed: {e}")
    finally:
        try:
            os.unlink(wav_for_stt)
        except Exception:
            pass

    try:
        ai = await call_llm(
            build_prompt(metrics, title, True, language=req.language),
            session_id=f"audio-{uuid.uuid4()}",
        )
    except Exception as e:
        logger.exception("LLM call failed")
        raise HTTPException(status_code=502, detail=f"AI analysis failed: {e}")

    # Prefer Whisper detection (real audio) over GPT's guess (title-only)
    if detected_iso:
        vocal_cc = LANG_TO_COUNTRY.get(detected_iso, "").upper()
        vocal_lang_name = localize_lang_name(detected_iso, req.language)
    else:
        vocal_cc = (ai.get("vocal_language_country") or "").upper().strip()
        vocal_lang_name = ai.get("vocal_language", "")

    ai_origin = [c.upper() for c in (ai.get("origin_countries") or []) if isinstance(c, str) and len(c) == 2]
    if vocal_cc and len(vocal_cc) == 2 and vocal_cc not in ai_origin:
        ai_origin.append(vocal_cc)

    result = AnalysisResult(
        title=title,
        source=source,
        bpm=metrics["bpm"],
        bpm_source="librosa",
        key=metrics["key"],
        energy=metrics["energy"],
        duration_seconds=metrics["duration"],
        genre=ai.get("genre", "Unknown"),
        sub_genres=ai.get("sub_genres", []),
        mood=ai.get("mood", "—"),
        instruments=ai.get("instruments", []),
        origin_countries=ai_origin,
        vocal_language=vocal_lang_name,
        vocal_language_country=vocal_cc,
        tempo_description=ai.get("tempo_description") or tempo_description(metrics["bpm"]),
        energy_description=ai.get("energy_description") or energy_description(metrics["energy"]),
        language=req.language,
        device_id=req.device_id,
        pitch_concept=ai.get("pitch_concept", ""),
        pitch_marketing=ai.get("pitch_marketing", ""),
        pitch_suno=ai.get("pitch_suno", ""),
        summary=ai.get("summary", ""),
    )

    await db.analyses.insert_one(result.model_dump())
    return result


@api_router.post("/analyze/spotify", response_model=AnalysisResult)
async def analyze_spotify(req: SpotifyAnalyzeRequest):
    if not req.device_id or len(req.device_id) < 8:
        raise HTTPException(status_code=400, detail="device_id required")
    if "spotify.com" not in req.url and "spotify:" not in req.url:
        raise HTTPException(status_code=400, detail="Not a Spotify URL")

    meta = fetch_spotify_metadata(req.url)
    title = meta["title"]
    artist = meta.get("artist", "")

    # If a 30s preview MP3 is available, run the FULL audio pipeline for real accuracy.
    metrics = None
    wav_for_stt = None
    detected_iso = None
    preview_url = meta.get("preview_url")
    if preview_url:
        try:
            pr = requests.get(preview_url, timeout=15)
            if pr.status_code == 200 and len(pr.content) > 5000:
                metrics, wav_for_stt = analyze_audio_bytes(pr.content, "spotify_preview.mp3")
                try:
                    detected_iso = await detect_vocal_language_from_audio(wav_for_stt)
                except Exception as e:
                    logger.warning(f"Whisper on preview failed: {e}")
        except Exception as e:
            logger.warning(f"Preview download/analysis failed: {e}")
        finally:
            if wav_for_stt:
                try:
                    os.unlink(wav_for_stt)
                except Exception:
                    pass

    has_metrics = metrics is not None
    prompt = build_prompt(metrics or {}, title, has_metrics, language=req.language, artist=artist)

    try:
        ai = await call_llm(prompt, session_id=f"spotify-{uuid.uuid4()}")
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

    ai_origin = [c.upper() for c in (ai.get("origin_countries") or []) if isinstance(c, str) and len(c) == 2]

    if detected_iso:
        vocal_cc = LANG_TO_COUNTRY.get(detected_iso, "").upper()
        vocal_lang_name = localize_lang_name(detected_iso, req.language)
    else:
        vocal_cc = (ai.get("vocal_language_country") or "").upper().strip()
        vocal_lang_name = ai.get("vocal_language", "")

    if vocal_cc and len(vocal_cc) == 2 and vocal_cc not in ai_origin:
        ai_origin.append(vocal_cc)

    result = AnalysisResult(
        title=title,
        source="spotify",
        bpm=bpm_val,
        bpm_source=bpm_source,
        key=key_val,
        energy=energy_val,
        duration_seconds=duration_val,
        genre=ai.get("genre", "Unknown"),
        sub_genres=ai.get("sub_genres", []),
        mood=ai.get("mood", "—"),
        instruments=ai.get("instruments", []),
        origin_countries=ai_origin,
        vocal_language=vocal_lang_name,
        vocal_language_country=vocal_cc,
        tempo_description=ai.get("tempo_description") or tempo_description(bpm_val),
        energy_description=ai.get("energy_description") or energy_description(energy_val),
        language=req.language,
        device_id=req.device_id,
        pitch_concept=ai.get("pitch_concept", ""),
        pitch_marketing=ai.get("pitch_marketing", ""),
        pitch_suno=ai.get("pitch_suno", ""),
        summary=ai.get("summary", ""),
        cover_image=meta.get("thumbnail"),
    )

    await db.analyses.insert_one(result.model_dump())
    return result


@api_router.get("/history", response_model=List[AnalysisResult])
async def history(device_id: str = ""):
    if not device_id or len(device_id) < 8:
        raise HTTPException(status_code=400, detail="device_id required")
    items = await db.analyses.find({"device_id": device_id}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return [AnalysisResult(**i) for i in items]


@api_router.get("/analysis/{analysis_id}", response_model=AnalysisResult)
async def get_analysis(analysis_id: str, device_id: str = ""):
    if not device_id or len(device_id) < 8:
        raise HTTPException(status_code=400, detail="device_id required")
    item = await db.analyses.find_one({"id": analysis_id, "device_id": device_id}, {"_id": 0})
    if not item:
        raise HTTPException(status_code=404, detail="Not found")
    return AnalysisResult(**item)


@api_router.delete("/analysis/{analysis_id}")
async def delete_analysis(analysis_id: str, device_id: str = ""):
    if not device_id or len(device_id) < 8:
        raise HTTPException(status_code=400, detail="device_id required")
    res = await db.analyses.delete_one({"id": analysis_id, "device_id": device_id})
    return {"deleted": res.deleted_count}


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
