# SnapSell

**Sell your things from one photo.** Take a photo, and AI writes the listing: the title, description, category, condition and a fair price. Buyers search in plain words and chat with sellers live.

[![Tests](https://github.com/Pratyush10000/snapsell/actions/workflows/tests.yml/badge.svg)](https://github.com/Pratyush10000/snapsell/actions/workflows/tests.yml)

**Live demo:** _link coming soon_. Tap **Try demo**; no sign-up is needed.

![The SnapSell home page](docs/screenshots/home.jpg)

## Try it in a minute

1. On the home page, tap **Try demo**. You get a guest account of your own.
2. Tap one of the example searches, like **cycle under 5000**.
3. Tap **Sell**, then **Use a sample photo**. The AI fills in the listing; you check it and post it.
4. Open any listing sold by **SnapSell Samples** and tap **Chat with seller**. The demo seller replies live, and its second reply shows a scam warning.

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

Measured on a fixed set of 49 photos with known answers, in [`measure/`](measure/):

- **Category:** right 85% of the time on the strict score, and 95% when the 7 photos that honestly fit two categories accept either one.
- **Items in a busy photo:** exactly right in 3 of 8 photos, and within one in 6 of 8.

Every photo's answer is in [`measure/results.md`](measure/results.md). To measure again, run `cd server && npm run measure`.

## Screenshots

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
  S --> G["Gemini<br/>(reads photos first)"]
  S -. "if Gemini fails or hits its free limit" .-> Q["Groq<br/>(backup)"]
```

- **The photo path.** The browser shrinks the photo and makes a fingerprint of it. The server checks the daily limits, stores the photo and asks Gemini. If Gemini fails or reaches its free daily limit, Groq answers instead. The answer is checked against the fixed lists of categories and conditions, then saved, so the same seller's photo is never sent to the AI twice.
- **Free plans only.** Every service runs on a free plan, so the limits are part of the design:
  - daily AI limits per seller and for the whole app;
  - rate limits on logging in, demo accounts, chat and search;
  - cleanup of guest data, so the 512 MB database never fills up.
- **Tests.** 342 server tests (Vitest, Supertest and an in-memory MongoDB) and 127 website tests (Vitest and Testing Library) run on every push.
- **The look.** Hand-written CSS built on a few named colours and sizes, with a self-hosted font. The price tag doubles as the logo.

## Run it on your computer

You need Node 26 and a MongoDB connection string (a free Atlas cluster works).

```bash
cd server
cp .env.example .env      # fill in MONGODB_URI and JWT_SECRET
npm install
npm run dev               # the API, on http://localhost:3000

cd ../client              # in a second terminal
cp .env.example .env
npm install
npm run dev               # the website, on http://localhost:5173
```

With `AI_MODE=fake` (the default in `.env.example`), a fake AI answers, so no AI keys are needed. Photos are stored on Cloudinary, so uploading photos and adding the sample listings need a free Cloudinary account. The real AI needs free Gemini and Groq keys.

[`docs/build-notes.md`](docs/build-notes.md) tells the whole story step by step, with the reason behind each part and the runbook for going live.

## Project layout

- `client/`: the React and Vite website.
- `server/`: the Express API. `src/` is split by feature: `auth`, `photos`, `ai`, `listings`, `search`, `chat` and `storage`.
- `measure/`: the 49-photo test set, its answers and the results.
- `docs/`: the build notes and the screenshots.

## Credits

- **Sample and test photos:** Wikimedia Commons, all CC0 or public domain. See `server/seed/CREDITS.md` and `measure/CREDITS.md`.
- **Font:** Anek Latin by Ek Type, under the SIL Open Font License.
- **Country lookup:** GeoLite2 data by MaxMind.

## License

The code is under the MIT license, in [`LICENSE`](LICENSE). The photos and the font keep their own licences.
