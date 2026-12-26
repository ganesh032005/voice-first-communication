# What's left

As of 25 December 2026. The app runs and all 86 automated tests pass (`npm test`). These points are still open, most important first.

## 1. Try it with a real voice

The spoken tests used a Windows voice with American English. Two things can only be checked by a person:

- your own voice and microphone
- "This computer" with another kind of English, such as Indian English, which needs its own download

Press **Test microphone** first. If it shows the right words, do a short interview.

## 2. The online speech service missed most words

In a fresh Chrome profile without the download, "Online" returned only a few words of a test recording, three times out of three. The cause is unknown. It may be the way the recording was fed in, so try it with a real microphone. The first-run setup and Settings recommend "This computer" for this reason.

## 3. Not tried yet

- A spoken interview with the real Groq. Real Groq was tried with typed, made-up answers, and the spoken one used a stand-in.
- A spoken interview with real speech recognition in Microsoft Edge. All of them were held in Chrome.

## Good to know

- **Résumé upload** was tried with files made by Word and Chrome, including two columns. Résumés from Canva, Google Docs and LaTeX have not been tried.
- **Words went missing** when the local AI wrote coaching notes while someone was speaking. Notes now wait until the interview is over, and they pause during any other practice. In the full spoken interview after that change, no words were lost.
- **Groq's limits** for `gpt-oss-120b` were 10 requests a minute, 100 a day and 8,000 tokens a minute in its documentation (December 2026, paid plan; the free plan may be lower). That is why there is one request per answer, and why notes wait until the end.
- **Gemini:** on 25 December 2026 the larger models were overloaded and did not answer in time. `gemini-flash-lite-latest` answered in 1 to 2 seconds, so it is the default. It takes over when Groq reaches its limit (`AI_BACKUP` in `.env`).
- `gemma3:1b` is quick but simple, and sometimes misreads an answer.
