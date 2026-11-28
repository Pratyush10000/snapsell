# SnapSell

**Sell your things from one photo.** Take a photo, and AI writes the listing: the title, description, category, condition and a fair price. Buyers search in plain words and chat with sellers live.

[![Tests](https://github.com/Pratyush10000/snapsell/actions/workflows/tests.yml/badge.svg)](https://github.com/Pratyush10000/snapsell/actions/workflows/tests.yml)

**Live demo:** [snapsell-eight.vercel.app](https://snapsell-eight.vercel.app). Tap **Try demo**; no sign-up is needed. If nobody has visited for a while, the first visit takes about a minute while the free server wakes up.

![The SnapSell home page](docs/screenshots/home.jpg)

## Try it in a minute

1. On the home page, tap **Try demo**. You get a guest account of your own.
2. Tap one of the example searches, like **cycle under 5000**.
3. Tap **Sell**, then **Use a sample photo**. The real AI fills in the listing for you to check. There's no need to post it; anything a guest posts is removed after 24 hours.
4. Open any listing sold by **SnapSell Samples**, tap **Chat with seller** and send a message. The demo seller replies live. Send a second message, and its reply shows a scam warning.

## What it does

| Feature | What happens |
| --- | --- |
| Photo to listing | AI fills in the title, description, category, condition and a suggested price. The seller can edit everything before posting. |
| Plain-words search | "cheap study table" or "chair under 1000" is read as words, a price limit and a sort order. |
| Live chat | Buyers and sellers chat in real time, with unread counts. |
| One photo, many listings | A photo of a shelf becomes a separate listing for each item, each with its own close-up. |
| Clean photos | One tap removes the photo's background. |
| Fair price tag | Each price is compared with similar listings in the app, or with the AI's estimate: Good price, Fair price or Above usual. |
| Scam warnings | Messages like "pay in advance" or "share the OTP" get a warning that only the person receiving them sees. |
| Try demo | Every visitor gets a private guest account, removed after 24 hours, and the app ships with 15 sample listings. |

## How good is the AI?

Measured on a fixed set of 49 photos with known answers: 34 in [`measure/`](measure/), plus the app's 15 sample photos.

- **Category:** right 85% of the time on the strict score, and 95% when the 7 photos that honestly fit two categories accept either one.
- **Items in a busy photo:** exactly right in 3 of 8 photos, and within one in 6 of 8.

These are Gemini's answers: in this run it read all 49 photos, and Groq read none. Every photo's answer is in [`measure/results.md`](measure/results.md).

To measure again, run `cd server && npm run measure`. It always uses the real AIs, with the keys in `server/.env`. It takes about 25 minutes and uses part of the day's free AI allowance.

## Screenshots

These come from a local copy with sample listings and made-up users. The AI fields on the Sell page are the real AI's (Gemini's) answers for the two sample photos.

| A listing with its fair price tag | The Sell page after the AI has read a photo |
| --- | --- |
| ![A listing page](docs/screenshots/listing.jpg) | ![The Sell page, filled in by the AI](docs/screenshots/sell.jpg) |
| **One photo, four listings** | **Chat, with scam warnings** |
| ![Four items found in one photo](docs/screenshots/several-items.jpg) | ![A chat with two warnings](docs/screenshots/chat.jpg) |

![SnapSell on a phone](docs/screenshots/phone.jpg)

## How it works

```mermaid
flowchart LR
  W["React website<br/>(Vercel)"] -- "REST and Socket.IO" --> S["Express API<br/>(Render)"]
  S --> D[("MongoDB Atlas M0")]
  S --> P["Cloudinary<br/>(photos)"]
  S --> G["Gemini<br/>(first, in allowed countries)"]
  S -. "other countries, or Gemini fails or is resting" .-> Q["Groq"]
```

- **The photo path.** The browser shrinks the photo and makes a fingerprint of it. The server checks the daily limits and stores the photo.
  - **Who reads it.** Visitors in countries where Gemini's free plan may be used (India, the US, Canada, Singapore, the UAE and Australia) get Gemini first. Everyone else gets Groq, and so does anyone while Gemini is failing, or resting for 10 minutes after hitting its limit.
  - **Refused photos.** A photo Gemini refuses for safety reasons is not sent on to Groq.
  - **Saved answers.** The answer is checked against the fixed lists of categories and conditions, then saved, so a photo isn't sent to the AI again once it has an answer.
- **Free plans only.** Every service runs on a free plan, so the limits are part of the design:
  - daily AI limits per seller and for the whole app;
  - rate limits on logging in, demo accounts, chat and search;
  - cleanup of guest data, so it doesn't pile up in the 512 MB database.
- **Tests.** More than 460 automated tests run on every push:
  - server tests, with Vitest, Supertest and an in-memory MongoDB;
  - website tests, with Vitest and Testing Library.
- **The look.** Hand-written CSS built on a few named colours and sizes, with a self-hosted font. The price tag doubles as the logo.

## Run it on your computer

You need Node 26 and a MongoDB connection string (a free Atlas cluster works).

In a first terminal, from the repo root:

```bash
cd server
cp .env.example .env      # fill in MONGODB_URI and JWT_SECRET
npm install
npm run dev               # the API, on http://localhost:3000
```

In a second terminal, from the repo root:

```bash
cd client
cp .env.example .env
npm install
npm run dev               # the website, on http://localhost:5173
```

With `AI_MODE=fake` (the default in `.env.example`), a fake AI answers, so no AI keys are needed. Photos are stored on Cloudinary, so uploading photos and adding the sample listings need a free Cloudinary account, set up as in section C of the build notes. The real AI needs free Gemini and Groq keys.

[`docs/build-notes.md`](docs/build-notes.md) tells the whole story step by step, with the reason behind each part and the runbook for going live.

## Project layout

- `client/`: the React and Vite website.
- `server/`: the Express API. `src/` is split by feature: `auth`, `photos`, `ai`, `listings`, `search`, `chat`, `storage`, `geo` (the country check), `seed` (the sample listings) and `measure` (the scoring).
- `measure/`: 34 test photos, the answers for all 49 and the results.
- `docs/`: the build notes and the screenshots.

## Credits

- **Sample and test photos:** Wikimedia Commons, all CC0 or public domain. See `server/seed/CREDITS.md` and `measure/CREDITS.md`.
- **Font:** Anek Latin by Ek Type, under the SIL Open Font License.
- **Country lookup:** GeoLite2 data by MaxMind.

## License

The code is under the MIT license, in [`LICENSE`](LICENSE). The photos and the font keep their own licences.
