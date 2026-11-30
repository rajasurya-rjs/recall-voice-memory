# Recall — Never lose what was said

Voice-first memory for students. Record a lecture or a spoken thought. Recall transcribes it, pulls out **Open Loops** (deadlines, promises, doubts, instructions) with the exact quote they came from, and answers questions across all your sessions with citations.

Product spec: [`../../../../PRD.md`](../../../../PRD.md) (repo parent folder).

## Run it

```bash
npm install
npm run dev            # http://localhost:3000
```

Sample sessions (clearly marked **Sample**) are created on first run, so the demo works with no microphone and no API keys. Use **Reset sample** on the dashboard to restore them.

## Environment variables (all optional)

Create `.env.local`:

| Variable | Enables | Without it |
|---|---|---|
| `GROQ_API_KEY` (free, recommended) | One free key for both: Whisper large v3 transcription with segment timestamps, and `openai/gpt-oss-120b` extraction + cited answers (strict JSON schema). Get it at https://console.groq.com/keys. Free tier per Groq docs: Whisper 20 req/min, 2,000 req/day, 28,800 audio-seconds/day; gpt-oss-120b 30 req/min, 1,000 req/day, 8K tokens/min | Used only when the keys below are absent |
| `ANTHROPIC_API_KEY` | Claude (`claude-opus-5-5`) memory extraction and grounded, cited answers (structured JSON output; server-side refusal fallback on) | Offline rule-based extractor and extractive answers, labelled as such in the UI |
| `DEEPGRAM_API_KEY` | Deepgram Nova-3 (`language=multi`, Hinglish code-switching) transcription with timestamps | Live browser speech-recognition captions (Chrome/Edge/Safari) if available; otherwise you add a typed transcript or the labelled demo transcript |

Keys are only read server-side.

## How it works

```
Browser MediaRecorder ─▶ POST /api/sessions/:id/process (audio + captions/typed text)
  ─▶ transcribe (Deepgram ▸ browser captions ▸ typed)  ─▶ transcript segments
  ─▶ extract (Claude ▸ rules)  ─▶ verify each quote exists in its segment (else dropped)
  ─▶ resolve dates deterministically from the quote ("Friday tak", "kal", "next Monday")
  ─▶ dedupe against open loops  ─▶ memories
Ask ─▶ keyword + intent retrieval over memories AND transcript segments (all sessions)
  ─▶ Claude answers only from numbered sources ─▶ every sentence must cite a real source, else removed
  ─▶ "I couldn't find that information in your recorded sessions." when nothing supports an answer
```

- Storage: local JSON file in `.data/` (single-user demo mode). The Supabase/Postgres schema for multi-user production is in PRD §K.
- Citations open the session, highlight the quote, and seek the audio when a real timestamp exists. Sample and typed transcripts have no timestamps, so no playback position is invented.
- Wispr Flow: dictate into the Ask box or the Quick capture box. No API integration (the Flow API is approval-gated).

## API

`GET/POST /api/sessions` · `GET/DELETE /api/sessions/:id` · `POST /api/sessions/:id/process` · `GET /api/audio/:id` (Range support) · `GET /api/memories` · `PATCH/DELETE /api/memories/:id` · `POST /api/ask` · `GET /api/status` · `POST /api/sample`
