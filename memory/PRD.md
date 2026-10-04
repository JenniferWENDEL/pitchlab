# PitchLab — AI Music Analyzer

## Vision
Mobile app that listens to / receives music and instantly returns producer-grade analysis (BPM, key, energy, genre, mood, instruments) plus 3 ready-to-use AI pitches (concept/lyrics, marketing for labels & playlists, Suno/Udio generation prompt).

## Stack
- **Backend**: FastAPI + MongoDB + librosa (real audio analysis) + GPT-5.2 via Emergent LLM Key
- **Frontend**: React Native Expo (expo-router) — dark studio pro UI
- **Audio**: ffmpeg installed for mp3/m4a decoding

## Features (v1.0 — shipped)
- **3 capture modes**: live microphone, audio file upload (mp3/wav/m4a/ogg/flac), Spotify link (via oEmbed)
- **Real BPM detection** via librosa.beat.beat_track
- **Key estimation** (12 major + 12 minor) via Krumhansl-Schmuckler chroma profiles
- **Energy** via RMS (0-100%)
- **AI analysis** (GPT-5.2): primary genre, sub-genres, mood, instruments, summary
- **3 AI pitch modes** with tab switcher:
  - Concept / Lyrics direction
  - Marketing pitch (labels, playlists, TikTok)
  - Ready-to-paste Suno/Udio generation prompt
- **History** persisted in MongoDB
- **Share** any pitch via native share sheet

## API
- `GET  /api/` – health
- `POST /api/analyze/audio`    body: `{filename, audio_base64}` → AnalysisResult
- `POST /api/analyze/spotify`  body: `{url}` → AnalysisResult
- `GET  /api/history` → AnalysisResult[]
- `GET  /api/analysis/{id}` → AnalysisResult
- `DELETE /api/analysis/{id}`

## Frontend routes
- `/` – Home (3 capture modes + stats bento)
- `/record` – Live mic capture with pulsing record button + waveform
- `/upload` – Audio file upload dropzone
- `/spotify` – Spotify link analyzer
- `/results/[id]` – Hero BPM display + stats + AI pitch tabs
- `/history` – Past analyses list

## Business enhancement opportunity
Add a "Pro Pack" tier ($4.99/mo) unlocking unlimited analyses, batch comparison, lyric generation in user's voice, and direct export to Ableton/FL Studio project templates.

## Test status
- Backend: 10/10 pytest tests pass (audio + spotify + history + crud)
- Frontend: builds and renders correctly in preview

## Update — Langues & RTL (i18n)
- Langues supprimées : Nederlands (nl), Polski (pl), Svenska (sv), Ελληνικά (el).
- Langues ajoutées : Arabe (ar, RTL), Japonais (ja), Coréen (ko), Mandarin/Chinois simplifié (zh).
- `src/i18n/translations.ts` : LangCode, LANGUAGES, DICTS mis à jour + dictionnaires complets ar/ja/ko/zh ; export `RTL_LANGS` / `isRTLLang`.
- `src/i18n/index.tsx` : contexte expose `isRTL` ; `I18nManager.allowRTL/forceRTL` synchronisé avec la langue (RTL natif complet après relaunch de l'app).
- `app/_layout.tsx` : wrapper racine avec `direction: rtl|ltr` (flip immédiat sur web/preview).
- Validé via screenshots : modal langues OK, accueil en arabe entièrement en RTL.
