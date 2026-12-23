# Clearspeak: practise your interview out loud

Clearspeak runs a mock interview by voice. An interviewer asks questions for your role, listens, follows up when something is missing, and then shows you what to improve and how. It is free to use and needs no account.

## Start it

You need **Node.js 18 or newer** and **Chrome or Edge**. There is nothing to install.

- **Windows:** double-click `start.cmd`. Your browser opens by itself.
- **Any system:** run `node server.js`, then open http://localhost:3000.

Allow the microphone when the browser asks. The first-run setup offers two things that are worth doing once:

1. **Set it up** (in Chrome): your own computer turns your speech into words. It is one free download of about 250 MB. After that, speech recognition is private and works offline. In testing it also missed far fewer words than the online service.
2. **Test microphone:** say a few words. It shows the words it heard, so you know it works before you begin.

You can change this later in **Settings**, under "Speech recognition".

## What it does

| Screen | What you can do |
|---|---|
| **Set up** | Choose the role, experience, type (full, behavioural, role knowledge or HR), length (3, 5 or 8 questions) and how demanding the interviewer is. Paste a job description or your résumé to get questions written for that job. |
| **Interview** | Answer out loud. You can pause to think, say "repeat the question", "give me a moment" or "skip", and end with questions for the interviewer. Press **Done** to move on sooner, or type instead. Keys: `Space` done, `R` repeat, `S` skip, `M` mute, `P` pause, `T` type. |
| **Report** | An overall score, the one to three things to work on next, and a review of every answer: what was missing, filler words, pace and length. With AI on, each answer also gets coaching notes and a stronger version. Try any question again and compare, or save the report as a PDF. |
| **Question bank** | 77 questions with what interviewers look for. Practise one at a time and see your best score. |
| **Progress** | Your scores over time. |
| **Conversation practice** | Short exercises for small talk, explaining, storytelling and difficult conversations. |

### How scoring works

Scores are calculated on your computer from what you said, using fixed rules, so the same answer always gets the same score. They cover content (did you include the parts this kind of question needs), evidence (examples, numbers, your own contribution), structure, delivery (pace and filler words) and confidence. A capable AI model can adjust the content score. A very small local model can't.

Scores measure how you communicate. They can't tell whether a technical answer is correct. Accent is never scored.

## Turn on a free AI

The app works without AI, using the question bank and ready-made follow-ups. AI adds questions for your exact role, follow-ups about what you just said, and written notes. Choose one in **Settings**.

| Option | Cost | Where your answers go | Setup |
|---|---|---|---|
| **Ollama** | Free, no limits | Stay on your computer | Install [Ollama](https://ollama.com), then run `ollama pull gemma3:1b`. The app finds it by itself. |
| **Google Gemini** | [Free tier](https://ai.google.dev/gemini-api/docs/pricing) | Sent to Google, which may use free-tier content to improve its products | Get a key at [AI Studio](https://aistudio.google.com/apikey) and set `GEMINI_API_KEY` |
| **Groq** | [Free tier with daily limits](https://console.groq.com/docs/rate-limits) | Sent to Groq | Get a key from the [Groq console](https://console.groq.com/keys) and set `GROQ_API_KEY` |
| **OpenAI** | Paid | Sent to OpenAI | Set `OPENAI_API_KEY` |

To set a key, copy `.env.example` to `.env`, fill in the line, and restart. Keys stay on the server and never reach the browser.

Online services are used only if you choose them in Settings or set `AI_PROVIDER`. If your choice is unavailable, the app uses its built-in coach and doesn't switch to another service.

**Which Ollama model?** The app picks the largest installed model that takes up at most 45% of your memory. On an 8 GB laptop that means a small one such as `gemma3:1b`, which is quick but writes simple notes and sometimes gets details wrong. With 16 GB you can use a larger one, such as `gemma3:4b`. Larger models usually write better notes, and so do the online ones.

An AI on your computer writes its notes after a spoken interview, not during it, because speech recognition needs the processor. On an 8 GB laptop, the notes for three questions took about 50 seconds. You can read the rest of the report meanwhile.

## Privacy

- Your profile, answers, scores and recordings are stored only in this browser. There is no account and no database, and the server doesn't log what you say.
- **Speech recognition** is done by your browser. With "Online", Chrome and Edge send your audio to Google or Microsoft to turn it into text. With "This computer", your voice never leaves the computer, and the app never switches to the online service by itself.
- Audio recording is off unless you turn it on. You can also turn off saving your words, which keeps only scores and advice.
- Delete one interview from its report, or everything in Settings.

## If something doesn't work

| Problem | What to do |
|---|---|
| "No words are coming back" | In Settings, set **Speech recognition** to **This computer**. If you don't see that choice, update Chrome. You can type your answers meanwhile. |
| It gets your words wrong | Use **This computer** as above, close other programs, and set **Your English** to the closest match, for example Indian English. A headset microphone helps a lot. |
| It moves on before you finish | In Settings, under "When you pause during an answer", choose **Wait longer**. |
| The interviewer's voice sounds robotic | Pick another voice in Settings. Voices with "Natural" or "Google" in the name sound best. |
| Follow-ups are slow | The local model is short of memory. Close other programs, use a smaller model, or choose Gemini or Groq. |
| "Port 3000 is used by another program" | Set `PORT=3001` in `.env`. |

## Putting it online

The app is made to run on your own computer, and listens only there. To put it on a server:

1. Set `HOST=0.0.0.0` and `ALLOWED_HOSTS=your.domain`.
2. Put it behind a proxy with **HTTPS**, because browsers only allow the microphone on secure pages, and set `TRUST_PROXY=1`.
3. **Add a login in the proxy.** The app has no accounts, so anyone who can open the page can use your AI key. Requests are limited to 60 a minute per visitor (`RATE_LIMIT_PER_MINUTE`).

`/healthz` answers when the server is up.

## For developers

Plain Node.js and browser JavaScript, with no dependencies and no build step. Run the tests with `npm test`.

```
server.js                    pages and API routes
lib/config.js                settings from the environment and .env
lib/providers.js             Ollama, Gemini, Groq and OpenAI
lib/interview.js             prompts, and checks on everything the AI returns
lib/conversation.js          requests and replies for conversation practice
lib/http.js                  security headers, origin check, rate limit
public/js/interview/         question bank, interview flow, scoring, AI calls
public/js/voice-browser.js   speech recognition and speech, with turn-taking
public/js/voice-realtime.js  OpenAI live voice, for conversation practice
public/js/views/             one file per screen
test/                        interview logic, voice engine, server and AI checks
```

The interview is run by rules, and AI only writes the wording. Every AI step has a time limit and a built-in replacement, so a slow or missing model never stops an interview.
