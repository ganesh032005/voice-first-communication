<div align="center">

# Clearspeak

**Practise your interview out loud.** A voice-first mock interviewer that listens, follows up, runs a live coding round, and shows you exactly what to improve.

[![CI](https://github.com/ganesh032005/voice-first-communication/actions/workflows/ci.yml/badge.svg)](https://github.com/ganesh032005/voice-first-communication/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node.js 18+](https://img.shields.io/badge/node-%3E%3D18-339933?logo=node.js&logoColor=white)
![Dependencies: none](https://img.shields.io/badge/dependencies-none-brightgreen)

<img src="docs/screenshots/interview.jpg" alt="A live interview: the interviewer repeats back a detail from the answer and asks the next question" width="820">

</div>

Clearspeak runs a mock interview by voice. An interviewer asks questions for your role, listens, follows up when something is missing, and then shows you what to improve and how. It is free to use, needs no account, and keeps your data in your own browser.

## Highlights

- 🎙️ **Voice first.** Answer out loud with live captions, natural pauses, and spoken commands like "repeat the question" or "skip".
- 🧠 **Follow-ups like a real interviewer.** It repeats back what you said, digs into gaps, and asks about your uploaded résumé.
- 💻 **Live coding round.** Explain your approach out loud, write JavaScript or Python in the browser, pass hidden tests, then state the time and space complexity, like the coding part of an AI screening interview.
- 📊 **Actionable report.** An overall score, the top things to work on, filler words, pace and a review of every answer.
- 🔒 **Private by design.** No account and no database. Speech recognition can run fully on your computer.
- 🆓 **Free AI options.** Ollama on your machine, or Gemini and Groq free tiers. A built-in coach works with no AI at all.
- ♿ **Accessible.** Keyboard shortcuts, captions, typing as an alternative to speaking, and your accent is never scored.

| Home | Report |
|---|---|
| <img src="docs/screenshots/home.jpg" alt="Home screen: enter a role and start an interview" width="400"> | <img src="docs/screenshots/report.jpg" alt="Interview report with scores, priorities and what worked" width="400"> |

<p align="center"><img src="docs/screenshots/coding.jpg" alt="Coding round: the problem and interviewer on the left, a Python editor and passing example tests on the right" width="820"></p>

## Start it

You need **Node.js 18 or newer** and **Chrome or Edge**. There is nothing to install.

- **Windows:** double-click `start.cmd`. It opens in Chrome if you have it, and otherwise in your default browser.
- **Any system:** run `node server.js`, then open http://localhost:3000.

Allow the microphone when the browser asks. The first-run setup offers two things that are worth doing once:

1. **Set it up** (in Chrome): your own computer turns your speech into words. It is one free download of about 250 MB. After that, speech recognition is private and works offline. In testing it also missed far fewer words than the online service.
2. **Test microphone:** say a few words. It shows the words it heard, so you know it works before you begin.

You can change this later in **Settings**, under "Speech recognition".

## What it does

| Screen | What you can do |
|---|---|
| **Set up** | Choose the role, experience, type (full, behavioural, role knowledge or HR), length (3, 5 or 8 questions) and how demanding the interviewer is. **Upload your résumé** (PDF or Word) and the interviewer asks about your projects, jobs and skills. You can also paste a job description. |
| **Interview** | Answer out loud. The interviewer says back something you told them, asks about it, and then moves on. You can ask things too, such as "Do you mean at work or at college?" You can pause to think, say "repeat the question", "give me a moment" or "skip", and end with questions for the interviewer. Press **Done** to move on sooner, or type instead. Keys: `Space` done, `R` repeat, `S` skip, `M` mute, `P` pause, `T` type. |
| **Report** | An overall score, the one to three things to work on next, and a review of every answer: what was missing, filler words, pace and length. With AI on, each answer also gets coaching notes and a stronger version. Try any question again and compare, or save the report as a PDF. |
| **Question bank** | 77 questions with what interviewers look for. Practise one at a time and see your best score. |
| **Coding round** | One or two problems (easy, medium or hard) in JavaScript or Python. **Explain** your approach out loud first, then **code** while you think aloud: **Run** checks the examples, **Submit** adds hidden tests. Last, say the **complexity**. A hint is there if you're stuck, for 10 points. The report gives a screening-style result, scores for correctness, explanation and complexity, and what to work on; with AI on, you can ask for a code review. Keys: `Ctrl+Enter` run, `Ctrl+Shift+Enter` submit, `Esc` then `Tab` to leave the editor. |
| **Progress** | Your scores over time. |
| **Conversation practice** | Short exercises for small talk, explaining, storytelling and difficult conversations. |

### How scoring works

Scores are calculated on your computer from what you said, using fixed rules, so the same answer always gets the same score. They cover content (did you include the parts this kind of question needs), evidence (examples, numbers, your own contribution), structure, delivery (pace and filler words) and confidence. A capable AI model can adjust the content score. A very small local model can't.

Scores measure how you communicate. They can't tell whether a technical answer is correct. Accent is never scored.

In the coding round, correctness counts for 60%: the share of tests your final code passes, hidden ones included. Your explanation counts for 25%, and is checked for the ideas a good solution needs (for example, "a hash map" or "two pointers"). Complexity counts for 15%, and is read from what you say, such as "O of n time and constant space".

## Turn on a free AI

The app works without AI, using the question bank and ready-made follow-ups. AI makes it a conversation, and how good a conversation depends on the AI. Choose one in **Settings**.

- **A capable AI** (Groq, Gemini, OpenAI, or an Ollama model of 3B or larger) leads the interview. It reacts to each answer, asks its next question from what you said, and moves to a new topic when one has been covered. If you add your résumé and the job description, it uses those too.
- **A very small AI** (such as `gemma3:1b`) asks one simple follow-up about your answer. The main questions are planned beforehand.

| Option | Cost | Where your answers go | Setup |
|---|---|---|---|
| **Ollama** | Free, no limits | Stay on your computer | Install [Ollama](https://ollama.com), then run `ollama pull gemma3:1b`. The app finds it by itself. |
| **Google Gemini** | [Free tier](https://ai.google.dev/gemini-api/docs/pricing) | Sent to Google, which may use free-tier content to improve its products | Get a key at [AI Studio](https://aistudio.google.com/apikey) and set `GEMINI_API_KEY` |
| **Groq** | [Free tier with daily limits](https://console.groq.com/docs/rate-limits) | Sent to Groq | Get a key from the [Groq console](https://console.groq.com/keys) and set `GROQ_API_KEY` |
| **OpenAI** | Paid | Sent to OpenAI | Set `OPENAI_API_KEY` |

To set a key, copy `.env.example` to `.env`, fill in the line, and restart. Keys stay on the server and never reach the browser.

Online services are used only if you choose them in Settings or set `AI_PROVIDER`. If your choice is unavailable, the app uses its built-in coach and doesn't switch to another service, with one exception that you set yourself: `AI_BACKUP=gemini` lets Gemini take over while another online AI is over its limit. An online `AI_PROVIDER` without a key counts as not set.

Free plans have limits per minute and per day. An interview uses about 15 to 30 requests. When a limit is reached, the app says so and goes on with the backup AI, or with built-in questions if there is none.

**Which Ollama model?** The app picks the largest installed model that takes up at most 45% of your memory. On an 8 GB laptop that means a small one such as `gemma3:1b`, which is quick but writes simple notes and sometimes gets details wrong. With 16 GB you can use a larger one, such as `gemma3:4b`. Larger models usually write better notes, and so do the online ones.

Coaching notes are written after the interview. Speech recognition needs your processor until then, and online services limit requests per minute. On an 8 GB laptop with an AI on the computer, the notes for three questions took about 50 seconds. You can read the rest of the report meanwhile.

## Privacy

- Your profile, résumé, answers, scores and recordings are stored only in this browser. There is no account and no database, and the server doesn't log what you say.
- **Speech recognition** is done by your browser. With "Online", Chrome and Edge send your audio to Google or Microsoft to turn it into text. With "This computer", your voice never leaves the computer, and the app never switches to the online service by itself.
- **Code from the coding round** runs inside your browser, in a separate worker that can't reach the page or your data, and is never sent anywhere. Only if you press **Get an AI code review** are that problem's code and what you said sent to the AI you chose.
- **Your résumé file** is read in the browser and never leaves the computer. Email addresses, phone numbers and links are removed from its text. An online AI receives that text during an interview; a local one keeps it here.
- Audio recording is off unless you turn it on. You can also turn off saving your words, which keeps only scores and advice.
- Delete one interview from its report, or everything in Settings.

## If something doesn't work

| Problem | What to do |
|---|---|
| "No words are coming back" | In Settings, set **Speech recognition** to **This computer**. If you don't see that choice, update Chrome. You can type your answers meanwhile. |
| It gets your words wrong | Use **This computer** as above, close other programs, and set **Your English** to the closest match, for example Indian English. A headset microphone helps a lot. |
| "No text was found" in your résumé | The file is a scan or a picture. Export it again as PDF from Word, Google Docs or Canva, or paste the text. |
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

Plain Node.js and browser JavaScript, with nothing to install and no build step. Two libraries are included: Mozilla's PDF.js for reading résumés, and Pyodide for running Python in the coding round. Run the tests with `npm test`.

```
server.js                    pages and API routes
lib/config.js                settings from the environment and .env
lib/providers.js             Ollama, Gemini, Groq and OpenAI
lib/interview.js             prompts, and checks on everything the AI returns
lib/coding.js                the AI code review prompt and its checks
lib/conversation.js          requests and replies for conversation practice
lib/http.js                  security headers, origin check, rate limit
public/js/interview/         question bank, interview flow, saying back answers, scoring, AI calls
public/js/coding/            coding problems, the code runner (a worker), scoring, speech for the round
public/js/resume.js          reads a résumé (PDF, Word, text)
public/js/voice-browser.js   speech recognition and speech, with turn-taking
public/js/voice-realtime.js  OpenAI live voice, for conversation practice
public/js/views/             one file per screen
public/vendor/pdfjs/         PDF.js, unchanged
public/vendor/pyodide/       Pyodide (Python in the browser), unchanged
test/                        interview logic, coding round, voice engine, server and AI checks
```

The page itself may not run code it was sent (its security policy forbids eval). Only `/js/coding/worker.js` is served with a policy that allows it, so code from the coding round runs in that worker alone, and a run that takes over 6 seconds ends the worker.

Rules decide how long the interview and each topic can be. Within that, a capable AI chooses the questions; a small one only words the follow-ups. Every AI step has a time limit and a built-in replacement, so a slow or missing model never stops an interview.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to run the tests and the project's guidelines, and [SECURITY.md](SECURITY.md) for reporting security problems privately. What's still open is listed in [NOTES.md](NOTES.md), and past changes in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE). PDF.js, in `public/vendor/pdfjs/`, is © Mozilla and licensed under Apache 2.0. Pyodide, in `public/vendor/pyodide/`, is licensed under the Mozilla Public License 2.0 and includes CPython under the Python Software Foundation License.
