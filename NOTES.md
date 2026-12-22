# What's left

As of 23 December 2026. The app runs and all 75 automated tests pass (`npm test`). These points are still open, most important first.

## 1. Words go missing when the computer is busy

With speech recognition set to "This computer", part of an answer can be lost while the local AI (Ollama) is writing coaching notes. Both need the processor.

- **Full spoken test interview:** the four long answers came through well, with 0 to 7% of the words different. The two short replies at the end lost more than half of their words. The AI was probably writing notes at that moment, and other tests were running on the computer too.
- **The same recording, played on its own:** all 3 sentences were heard with nothing else running, but only 2 of 3 while the AI was writing (two tries). The last sentence may only have been late, because the test stopped listening after 19 seconds.

**Suggested fix:** when "This computer" and a local AI are both in use, write the notes after the interview instead of during it. `ReviewQueue` in `public/js/interview/ai.js` already has `hold()` and `resume()`, and `public/js/views/interview-live.js` creates the queue. The report page already shows notes as they arrive. Then repeat the full spoken interview.

**Until then:** close other programs during an interview. If words still go missing, choose **Built-in coach only** in Settings.

## 2. The online speech service missed most words

In a fresh Chrome profile without the download, "Online" returned only a few words of that same recording, three times out of three. The cause is unknown. It may be the way the recording was fed in, so try it with a real microphone. The first-run setup and Settings recommend "This computer" for this reason.

## 3. Not tried yet

- A real person's voice and microphone. The spoken tests used Windows voices.
- Gemini and Groq with real keys. They were tested only against stand-ins.
- A spoken interview with real speech recognition in Microsoft Edge. Both were held in Chrome.
- Starting the app while Ollama is running but not answering. The first page should now appear at once (`public/js/app.js`).
- The new way the local AI begins its follow-up questions (`FOLLOWUP_OPENINGS` in `lib/interview.js`), with the real model.
- These screens in a browser:
  - the "Speech recognition" choice in Settings, in Chrome
  - the first-run setup in a phone-sized window
  - conversation practice in a small window
  - sending a typed answer while the interview is paused
  - "Delete all practice data" in Settings

## 4. Smaller points

- `gemma3:1b` is quick but simple, and sometimes misreads an answer. It once asked why a fix "was causing the issue".
- Check the README's lines about speech recognition again once points 1 and 2 are settled.
