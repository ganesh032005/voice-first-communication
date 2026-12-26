# Contributing

Thanks for helping improve Clearspeak.

## Getting started

```bash
git clone https://github.com/ganesh032005/voice-first-communication.git
cd voice-first-communication
npm test          # runs every test, no install needed
npm start         # http://localhost:3000
```

You need Node.js 18 or newer. There are no dependencies and no build step. Copy `.env.example` to `.env` only if you want to try an AI provider.

## Guidelines

- **Keep it dependency-free.** Plain Node.js on the server, plain browser JavaScript (ES modules) in `public/`. A new library needs a strong reason.
- **Privacy first.** Nothing the user says or uploads may be stored on the server or sent anywhere they didn't choose.
- **Never judge accents.** Feedback is about how clearly someone communicates, not how they sound.
- **Every AI step needs a fallback.** A slow, missing or wrong model must never stop an interview.
- **Add a test** in `test/` for new logic, and run `npm test` before you open a pull request.
- Use 2-space indentation and LF line endings (`.editorconfig` sets this up).

## Pull requests

Keep each pull request to one change, describe how you tested it, and add a screenshot for interface changes. CI runs the tests on Linux and Windows with Node 18, 20 and 22.
