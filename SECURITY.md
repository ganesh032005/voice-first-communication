# Security policy

## Reporting a problem

Please **don't open a public issue** for a security problem. Use [GitHub's private reporting](https://github.com/ganesh032005/voice-first-communication/security/advisories/new) instead, with steps to reproduce if you can. You'll get a reply within a week.

## How the app is designed

- It is made to run on your own computer and listens only on `localhost` by default.
- API keys are read from `.env` on the server and are never sent to the browser.
- Answers, scores, résumés and recordings are stored only in the browser (IndexedDB). The server has no database and doesn't log what you say.
- Requests are checked for origin and rate-limited (60 a minute per visitor by default).

If you put it online, read **Putting it online** in the README first: the app has no accounts, so it must sit behind a login.
