# Clearspeak: voice-first communication coach (MVP)

Practise speaking out loud with an AI coach, then get clear, kind feedback and track your progress.

## Run it

Requirements: **Node.js 18 or newer** and **Chrome or Edge** (any modern browser works with an OpenAI key). There are no dependencies to install.

```powershell
node server.js
```

Then open **http://localhost:3000** and allow microphone access when asked.

### Full AI voice (recommended)

1. Copy `.env.example` to `.env` and set `OPENAI_API_KEY=sk-...`. You can also set it in the shell first: `$env:OPENAI_API_KEY="sk-..."`.
2. Restart with `node server.js`. The console should say `Voice engine: OpenAI Realtime`.

Without a key the app runs in **browser-speech mode**. It uses the browser's own speech recognition and voices, a scripted scenario coach, and feedback calculated on your device. This is fine for trying the app, but the conversation is less natural.

Run the tests (`npm test`, or `node --test test/`). They cover the metrics, the feedback rules and the recommendations, and they check the OpenAI relays against a mock server.

## What's in the MVP

| Screen | What it does |
|---|---|
| **Onboarding** | Asks what you want to improve (tap, or say it), how much time you have, the coach's voice, pace, accent and difficulty, and your privacy choices. Ends with a mic check. |
| **Home** | Recommends one exercise based on your goals, time and last session's follow-up, behind a big "Start talking" button. Also has the three coaching modes, each with scenarios, and a progress snapshot. |
| **Practice** | The voice screen. An animated orb shows whether you or the coach is talking. Live captions, natural turn-taking, and you can interrupt the coach at any time (speak, or tap the orb). Mute, pause, captions on/off, type instead, countdown timer, and a gentle wrap-up near the end. Keys: `M` `P` `C` `T`. |
| **Review** | Two strengths and one or two improvements. Then 1–5 scores for clarity, pacing, fillers, confidence, structure, listening and tone. **Observations** (measured facts) are kept separate from **Suggestions** (advice). "You said → could say" rewrites, a follow-up exercise with *Practise now*, and the transcript with fillers highlighted plus optional audio playback. |
| **Progress** | Sessions, minutes and streak, plus trend charts for overall and per-skill scores and fillers per 100 words, and the session history. |
| **Settings and privacy** | Voice options, storage switches, JSON export, and delete recordings, transcripts, or everything. |

Coaching modes: **Everyday conversation** (small talk, explaining, storytelling, opinions), **Job interview** (general, STAR behavioural, 60-second pitch) and **Difficult conversation** (feedback to a colleague, asking for a raise, saying no, an upset customer). Difficulty can be Gentle, Realistic or Challenging.

## How the voice works

- **With a key:** speech-to-speech over **WebRTC** with the OpenAI Realtime API (`gpt-realtime-2.1`). The browser sends its connection offer to `/api/session`, and the server relays it to `POST /v1/realtime/calls`, so **your API key never reaches the browser**. Turn-taking uses `semantic_vad` with interruptions enabled, and its eagerness follows the difficulty setting. Live captions come from `gpt-live-transcribe` for your speech and from the model's own transcript for the coach.
- **Without a key:** `SpeechRecognition` and `speechSynthesis`, with a pause detector, barge-in (it filters out the coach's own voice picked up by the mic) and word-by-word captions.
- **Feedback:** objective metrics are computed on your device (pace, fillers, hedges, signposting, answer length, pause before answering, questions asked, references to what the coach said, interruptions). With a key, `/api/feedback` asks the model for structured feedback (a strict JSON schema). The prompt tells it never to penalise accent, dialect or speaking style. Without a key, rule-based feedback is used.

## Privacy

- Saved data (profile, sessions, transcripts, recordings) lives only in **this browser's IndexedDB**. There are no accounts and no cloud database, and the server keeps no logs of what you say.
- Audio recording is **off by default**. Saving transcripts can be turned off, in which case only scores and feedback are kept.
- With a key, audio is streamed to OpenAI during a session, and the transcript plus metrics are sent once for feedback. OpenAI's API data policies apply.
- Delete one session from its review, or delete recordings, transcripts or everything from Settings. Export everything as JSON.

## Known limits and what was tested

- **Tested:** onboarding, the home screen, a full practice session in browser-speech mode (captions, turn-taking, interruption, typed replies), the review, progress, single and full deletion, and all unit and relay tests.
- **Not tested end to end:** the live OpenAI Realtime conversation. No API key was available, and the test browser has no microphone. The request format is checked against a mock server and follows the current docs. If OpenAI rejects a model or field, the error appears in the app and the app falls back to browser speech. Model names can be changed in `.env`.
- Browser-speech recognition in Chrome and Edge uses the browser vendor's online service and needs an internet connection.
- Filler counts depend on the transcription. Speech-to-text often drops "um" and "uh", so the app says counts may be underestimated.
- Accent choice changes the coach's actual voice in browser mode (system voices). In AI mode it is a request to the model, followed where the voice supports it.
- The microphone needs `localhost` or HTTPS. Opening the app via a LAN IP over plain HTTP won't work.
- Testing hook: during a session, `clearspeak.say("text")` in the dev console simulates a spoken reply.

## Files

```
server.js                 static server + OpenAI relays (/api/status, /api/session, /api/reply, /api/feedback)
public/index.html, styles.css
public/js/app.js          router and shared state
public/js/voice-realtime.js / voice-browser.js   the two voice engines (same event interface)
public/js/scenarios.js    modes, scenarios, coach instructions, recommendations, scripted coach
public/js/metrics.js      objective measurements
public/js/feedback.js     AI or rule-based coaching feedback
public/js/store.js        IndexedDB storage
public/js/views/*.js      onboarding, home, practice, review, progress, settings
test/                     node:test unit and relay tests
```
