# SnapSell build notes

## Step 1: Server settings and health check

- **Express** is a small tool for Node.js that lets us say "when someone visits this address, send back this answer". The whole SnapSell server is built on it. Right now it has one address, `/api/health`, and it answers `{ ok: true }`.
- **Settings are read in one place** (`config.js`). The server reads them from environment variables, which are values kept outside the code (in a `.env` file on your laptop, in the host's settings online). That way secret keys never get committed.
- **Settings are checked when the server starts.** If something is missing, the server refuses to start and says which setting is missing. In production it also refuses the fake AI, so the demo can't go live by accident with pretend answers.
- **The health check is for the waking banner.** Free hosting puts the server to sleep when nobody visits. The website asks `/api/health` and, if there is no answer after a few seconds, shows "Waking up the server, about a minute…".
- **Vitest and supertest test the server without a browser.** Vitest runs the tests. supertest calls the app directly in memory, as if a browser had asked, and checks the answer. No port is opened and nothing is clicked.
- **Interview question:** "Why does your server crash on start-up if a setting is missing?" Because a loud failure when it starts is better than a quiet mistake when a real user shows up.
