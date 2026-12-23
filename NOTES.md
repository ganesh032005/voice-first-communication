# What's left

As of 23 December 2026. The app runs and all 76 automated tests pass (`npm test`). These points are still open, most important first.

## 1. Try it with a real voice

The spoken tests used a Windows voice with American English. Two things can only be checked by a person:

- your own voice and microphone
- "This computer" with another kind of English, such as Indian English, which needs its own download

Press **Test microphone** first. If it shows the right words, do a short interview.

## 2. The online speech service missed most words

In a fresh Chrome profile without the download, "Online" returned only a few words of a test recording, three times out of three. The cause is unknown. It may be the way the recording was fed in, so try it with a real microphone. The first-run setup and Settings recommend "This computer" for this reason.

## 3. Not tried yet

- Gemini and Groq with real keys. They were tested only against stand-ins.
- A spoken interview with real speech recognition in Microsoft Edge. All of them were held in Chrome.

## Good to know

- **Words went missing** when the local AI wrote coaching notes while someone was speaking. Notes now wait until the interview is over, and they pause during any other practice. In the full spoken interview after that change, no words were lost.
- `gemma3:1b` is quick but simple, and sometimes misreads an answer.
