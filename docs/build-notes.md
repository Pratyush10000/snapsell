# SnapSell build notes

## Step 1: Server settings and health check

- **Express** is a small tool for Node.js that lets us say "when someone visits this address, send back this answer". The whole SnapSell server is built on it. Right now it has one address, `/api/health`, and it answers `{ ok: true }`.
- **Settings are read in one place** (`config.js`). The server reads them from environment variables, which are values kept outside the code (in a `.env` file on your laptop, in the host's settings online). That way secret keys never get committed.
- **Settings are checked when the server starts.** If something is missing, the server refuses to start and says which setting is missing. In production it also refuses the fake AI, so the demo can't go live by accident with pretend answers.
- **The health check is for the waking banner.** Free hosting puts the server to sleep when nobody visits. The website asks `/api/health` and, if there is no answer after a few seconds, shows "Waking up the server, about a minute…".
- **Vitest and supertest test the server without a browser.** Vitest runs the tests. supertest calls the app directly in memory, as if a browser had asked, and checks the answer. No port is opened and nothing is clicked.
- **Interview question:** "Why does your server crash on start-up if a setting is missing?" Because a loud failure when it starts is better than a quiet mistake when a real user shows up.

## Step 2: Database connection and test guard

- **MongoDB Atlas M0** is the free online database we will use. MongoDB stores data as documents (like JSON objects). M0 is the free size, with 512 MB of space.
- **There are three databases with three names, and a guard keeps tests away from real data.** `snapsell` is the live one, `snapsell_dev` is the one your laptop uses, and `snapsell_test` is only for tests. Tests clear collections between runs, so `assertTestDbName` throws an error unless the database name ends in `_test`. That way a test can never be pointed at `snapsell` or `snapsell_dev` by mistake. A second guard works the other way round: in production the server only starts when `MONGODB_URI` names `snapsell`. It was added after the first live deploy quietly used `snapsell_dev` and showed test listings from the laptop.
- **`connectDb` refuses a connection string with no database name.** Without a name, MongoDB quietly picks a default one, and data would land in the wrong place. A loud error at start-up is better.
- **Tests run on an in-memory MongoDB** (`mongodb-memory-server`). It starts a real, empty MongoDB inside your computer's memory for each test run and throws it away after. Tests are fast, free and never need the internet after the first download. That first download is saved inside this project, in `server/node_modules/.cache`.
- **`syncIndexes`** tells MongoDB to make the real indexes match the ones written in our code (an index is like the index at the back of a book: it makes searches fast). The server does it once at start-up, before it begins listening.
- **Interview question:** "How do you make sure your tests can't delete production data?" Tests use a separate in-memory database, and a guard refuses to run unless the database name ends in `_test`.

## Step 3: Accounts: sign up, log in, token check

- **Hashing** turns a password into a long scrambled string that cannot be turned back. We store only the scramble (`passwordHash`), never the password. At log-in we scramble what the person typed and compare. We use **bcrypt** with cost 10: each step up doubles the work, so a thief guessing passwords is slowed down. Cost 10 is slow enough to hurt a thief but fast enough for Render's tiny 0.1 CPU.
- **A JWT token** is a small signed note that says "this is user 123, valid for 7 days". The server signs it with `JWT_SECRET`, so nobody can fake one. After log-in the browser keeps it and sends it back in an `Authorization` header on each request. `requireAuth` checks it and answers "Please log in again." if it is missing, wrong or expired. It goes in a header and not a cookie because the website (Vercel) and the server (Render) have different addresses, and Safari blocks cookies between different sites.
- **`trust proxy`** is about how Express learns who the visitor is. On Render a request passes Cloudflare and then two of Render's own machines. Each one adds, at the end of the `X-Forwarded-For` header, the address of whoever handed it the request: Cloudflare adds the visitor's, and Render's first machine adds Cloudflare's. So the visitor's real address is the third from the end, and anything a visitor writes into the header sits further forward. With `true`, Express believes the whole header, so anyone can fake their address by sending their own. If it is unset, every visitor looks like Render's machine, so one person's 20 bad tries lock everyone out. SnapSell's setting (`trustRenderAndCloudflare` in `server/src/visitorAddress.js`) always trusts Render's two machines, and the third step back only when it is one of Cloudflare's published addresses. So Express reads the address Cloudflare added, and if Render ever drops a machine or someone reaches Render without Cloudflare, it still never believes an address a visitor wrote. The first live check showed that the earlier `trust proxy 1` was wrong: it picked one of Render's machines, so visitors shared the rate limits, the country was unknown and Gemini was never used. `/api/health/visitor` shows whether it still reads the right address (runbook K). The log-in and sign-up limit is 20 tries per 15 minutes per address, and a test proves faking the header does not dodge it. CORS lets only our own website (`CLIENT_ORIGIN`) call the server from a browser, and request bodies are capped at 20 KB.
- **The 18+ box:** Gemini's terms say the people using it must be adults, so sign-up refuses anyone who does not tick it.
- **Interview question:** "How do you stop someone guessing passwords?" Passwords are stored as bcrypt hashes, and log-in and sign-up are rate limited per visitor address. Express believes only Render's machines and Cloudflare about that address, so writing a fake one into a header doesn't change it.

## Step 4: Fixed lists and field checks

- **Categories and conditions are fixed lists** (10 categories, 5 conditions), and `GET /api/lists` hands them to the website. With a fixed list, we can later score how often the AI picks the right category, and search can filter by category. Free text like "Table" or "furniture " could not be counted or filtered.
- **The AI's answer is checked field by field.** An AI can reply with a made-up category, a price like `"1500"` in quotes, or a title that is too long. Each field is checked alone: a good one is kept, a bad one is emptied and its name goes into `blankFields`. So one wrong field never throws away the other four. Text is trimmed of spaces first. Price must be a whole number of rupees from 0 to 10,00,000.
- **The same rules check what the seller posts.** `validatePostedFields` uses the same checks, needs all five fields, and answers with a plain message for each problem, so the website can show it next to the right box.
- **"Fields kept" is counted by `changedFields`.** It compares what the AI filled in with what the seller finally posted, and lists the fields that were edited. Fields the AI left blank are not counted, because the seller had to fill them anyway. Kept fields = AI-filled fields minus edited fields.
- **Interview question:** "How do you stop the AI putting bad data in your database?" We never trust its reply: every field is checked against fixed lists and limits, and bad ones are blanked so the seller fills them in.

## Step 5: Photo storage on Cloudinary

- **Photos live on Cloudinary, not in MongoDB.** Our free database holds only 512 MB, and a few hundred photos would fill it. Cloudinary is a free photo-hosting service: we send it a photo and it keeps the photo and serves it fast. The database keeps only a short text pointer.
- **We store a public ID, not a full address.** A public ID is the photo's name on Cloudinary (like `snapsell/abc`). The full web address is built from it when needed, so if the address style or the sizes change, we change one function and not every saved listing.
- **Two named sizes, and "strict transformations", protect our free credits.** A transformation is a resize done by Cloudinary when the address asks for it. The two named sizes, `snapsell_thumb` (small square) and `snapsell_full` (big), are the only ones allowed. With strict transformations on, a stranger cannot edit the address to ask for a huge or odd size and use up our free credits.
- **A fake storage for tests.** It has the same three actions (`upload`, `remove`, `urls`) but keeps photos in a list in memory, so tests never touch the real Cloudinary. It can also be told to fail the next upload, so we can test what happens when saving a photo goes wrong.
- **Interview question:** "Why not keep photos in your database?" The free database is small (512 MB) and photos are big, so photos go to a service made for them, and the database keeps only the public ID.

## Step 6: AI readers (Gemini, Groq and a fake)

- **A prompt is the written instruction we send the AI, and a JSON shape is the exact form we ask it to answer in.** The prompt says "describe the main item, pick a category and condition from our lists, give a price in rupees". The JSON shape (a schema) says the answer must have five fields: title, description, category, condition and price. Gemini is told the shape directly, so its answers come back in the right form.
- **Gemini is asked first and Groq is the backup.** Gemini reads photos well, but its free limit is small: people report about 20 requests a day. Groq's only free model that reads photos is a preview, which means it can change or disappear, so it is the second choice. Each reader never crashes: it always answers "here is the answer", "the AI refused this photo" or "it failed" (with the error number when there is one).
- **Groq's "thinking" is switched off.** Some models write out long thoughts before answering, and those thoughts count against the free daily token limit. We need only the five fields, so switching it off saves the limit. We also turn off automatic retries, because a retry would quietly use up the small free quota.
- **A fake AI is for tests and for local work.** It has the same shape as the real readers but returns a ready-made sample answer, or a list of answers we choose, and counts how many times it was called. So tests never touch the real services.
- **Interview question:** "What if the AI service is down or refuses a photo?" Each reader turns every failure into a plain result, so the rest of the app can decide what to do, such as trying the other AI, without any crash.

## Step 7: The AI router (Gemini first, Groq backup)

- **A router is the one place that decides which AI to ask.** The rule is "Gemini first, then Groq once". If the visitor is not on the Gemini list (or Gemini is paused), we go straight to Groq. If Gemini gives an answer, we use it and never call Groq. If Gemini fails for any other reason, we ask Groq one time. If Groq also fails, the answer is "failed" and the seller fills in the details by hand.
- **A photo Gemini blocks is never sent on to Groq.** Gemini has a safety check that blocks harmful or prohibited content, so a block means the photo may be unsafe. Ordinary photos of people are not blocked, which is why the Sell page asks sellers not to upload them. Sending a blocked photo to a second AI would just try to get around that check, so a block ends the story with "refused". A block from Groq is only counted as "failed".
- **A 429 pauses Gemini for 10 minutes.** A 429 is the error number for "you asked too many times". When Gemini says it, we stop asking it for 10 minutes, so we don't waste the small free quota and the seller doesn't wait for a call that will fail. We chose a plain 10-minute timer because it is simple and needs no time zones (the daily reset happens at a different clock time for each place). Only Gemini's 429 starts the pause.
- **The pause is remembered in memory only.** It is one variable inside the router. If the server restarts, the pause ends, and that is fine: the worst case is one more 429, which starts a new pause. The router also gets the clock as an input (`now`), so tests can move time forward without waiting 10 minutes.
- **Interview question:** "What happens when your main AI hits its free limit?" The router sees the 429, pauses Gemini for 10 minutes and sends photos to Groq in the meantime, so sellers can keep listing things.

## Step 8: Country check for Gemini

- **Google's free Gemini plan does not allow users in the UK, the EU or Switzerland, or outside Google's list of available regions.** So before we send a photo to Gemini, we ask "which country is this visitor in?" (worked out from their IP address, the number that identifies their connection). Everyone else gets Groq only.
- **We use a short allowlist, not a blocklist.** Only `IN`, `US`, `CA`, `SG`, `AE` and `AU` get Gemini. A blocklist ("everyone except the UK and EU") would let in any country we forgot about, and any visitor whose country we cannot find. An allowlist fails safe: if we are unsure, Groq is used.
- **The lookup data ships inside the package, so it makes no outside calls.** `geoip-country` carries its own country table (it is about 13 MB in memory, which fits Render's 512 MB). It never downloads anything when it starts or runs; the update script in the package only runs if someone starts it by hand, and we never do.
- **On your own computer, the address `127.0.0.1` (or `::1`) means "this machine", so it counts as India, but only when not in production.** Without this, local testing would always fall back to Groq.
- **Interview question:** "How do you follow the AI provider's regional terms?" We find the visitor's country from their IP using data stored in our own server, and send photos to Gemini only for countries on a short allowlist; anyone else, or anyone unknown, goes to Groq.

Footer credit (copy exactly): This product includes GeoLite2 Data created by MaxMind, available from https://www.maxmind.com/.

(Found in `server/node_modules/geoip-country/EULA`, section on the Creative Commons licence: "You must provide attribution of your use to MaxMind (an example of attribution: ..."; README also says "you must create attribusion to MaxMind" under "License and EULA".)

## Step 9: Photo records and daily limits

- **A photo record is one line in the database for each photo a seller tries.** It remembers who sent it, a fingerprint (a long code worked out from the photo's bytes, so the same photo always gets the same code), when it was last tried, how many times it was tried, and what the AI said. It has four statuses: `reading` (the AI is working on it), `done` (we got an answer), `failed` (the AI could not read it) and `refused` (the AI's safety check blocked it). The database allows only one record per seller, fingerprint and mode ("One item" or "Several items"), so the same photo sent twice at once cannot be read twice.
- **We count tries, not AI calls.** One try can cause two AI calls (Gemini, then Groq as the backup), but it counts once, which is fair to the seller and easy to explain. A new photo is one try, and trying a failed photo again is another try, because it asks the AI again. The limits cover a rolling 24 hours: 10 per seller, and `APP_DAILY_PHOTOS` for the whole app. 60 is only its default; set it from your Gemini daily limit (see runbook section F).
- **The counts live in MongoDB, not in the server's memory.** Render's free server can restart at any time, and a memory counter would go back to zero each time, so anyone could get past the limit. The records in the database survive restarts.
- **The owner is never stopped, and the owner's photos are not counted in the app-wide total.** That way you can test and demo freely, and your own tries never use up the limit meant for visitors.
- **Interview question:** "How do you protect a free AI quota from being used up?" Every photo is saved as a record that counts its tries. Before a new read, we add up the tries from the last 24 hours, for that seller and for the whole app, and say no when a limit is reached.

## Step 10: The photo read endpoint

- **The photo path, in order.** The seller must be logged in, then a limiter allows 20 reads per 10 minutes per IP address, then we check the file (a JPEG up to 2 MB plus a fingerprint) and find the visitor's country. Next we look for a saved answer, check the daily limits and claim the photo. Last we save the photo to Cloudinary, ask the AI and send the filled form back.
- **The fingerprint is a 64-character code worked out from the photo's bytes, so the same photo always gets the same code.** Before doing any work we look for a record with that seller and fingerprint. If it is already `done`, we send the saved answer and make no AI call. "Claim first" means we write the `reading` record before asking the AI; the database allows only one record per seller, fingerprint and mode ("One item" or "Several items"), so if two identical uploads arrive at once, only one wins the claim and the other gets "This photo is still being read." A claim older than 2 minutes counts as stuck and can be taken over.
- **When things fail, the seller is never stuck.** If both AIs fail, the seller gets an empty form and a message to fill it in by hand. The failed photo can be tried again later, and that try counts toward the daily limits. If the upload fails, they get a "please try again" error. If the AI's safety check blocks the photo, we delete it from Cloudinary and refuse it.
- **The photo is uploaded before the AI is asked.** The upload is what we can retry cheaply, while an AI call uses up the small free quota. If saving fails, we stop before spending any AI call, and a retry never reads the same photo twice.
- **Interview question:** "What if a user double-clicks or two requests arrive together?" We write a `reading` record first, and a unique database index lets only one request win; the other gets a "still being read" reply, so the free AI quota is used once.

## Step 11: Listings API

- **The browser sends only the photo record's ID and the five fields.** It is not trusted with the photo or with the AI's answer. The server looks up the record, checks it belongs to the logged-in seller, and takes the photo and the AI's answer from its own database. So nobody can post a listing with someone else's photo or a made-up "AI answer".
- **One live listing per photo, enforced by the database.** A unique index (a rule the database itself checks) on the photo record, which only applies to listings that are not deleted. If two posts for the same photo arrive together, the database refuses the second and the seller sees "This photo is already in a listing."
- **Delete hides the listing instead of erasing it, and removes the photo.** We keep the row (with a `deletedAt` date) so our measurements of how often sellers keep the AI's answers stay correct. We delete the photo from Cloudinary for privacy. If that removal fails, we write one log line and still tell the seller it worked.
- **Browsing is paged, 20 listings at a time, newest first, and shows only the seller's name.** We fetch 21 rows so we know if there is another page, and never send email or password data.
- **Interview question:** "How do you stop the same photo being listed twice?" A partial unique index on the photo record in MongoDB lets only one non-deleted listing exist per photo, so even two requests at the same moment cannot both succeed.

## Step 12: Client skeleton and waking banner

- **Vite and React Router.** Vite is the tool that runs the React app while you work (`npm run dev`) and packs it into plain files for hosting (`npm run build`). React Router (the library that shows a different page for each web address, like `/sell`) lets one page act like many.
- **The client keeps two settings: `VITE_API_URL`, the server's address, and the optional `VITE_GOOGLE_CLIENT_ID` (Step 27), which is public by design.** Anything starting with `VITE_` is copied into the public JavaScript that every visitor can read, so no secret ever goes in it. The secret keys stay on the server.
- **The waking banner handles Render's sleep.** Render's free server falls asleep when nobody uses it and takes about a minute to wake. On load, the page asks `/api/health`; if there is no proper `{ ok: true }` answer within 3 seconds, it shows "Waking up the server, about a minute…" and asks again every 3 seconds until the server answers.
- **`vercel.json` fixes page refreshes.** The app really has only one file, `index.html`. Without the rewrite (a rule that serves another file for a web address), refreshing on `/sell` would give a "not found" page; with it, Vercel always sends `index.html` and React Router picks the page.
- **Interview question:** "What happens when your free server is asleep?" The page checks the server's health address, shows a "waking up" message after 3 seconds, and keeps retrying until the server replies, so visitors see a message instead of a broken page.

## Step 13: Sign-up and log-in pages

- **Forms use React state.** "State" is a value React remembers for a page. Each box (name, email, password, the 18-or-older tick) has its own state, and every keystroke updates it, so the page always knows what is typed. The 18 box starts unticked, so the seller must tick it on purpose. While the request is running the button is switched off, so a double click cannot send it twice.
- **The token is kept in the browser's localStorage under `snapsell.session`.** localStorage is a small store inside the visitor's browser that survives a refresh. After sign-up or log-in we save the token and the name there. If the token expires (after 7 days) or is refused, the server answers 401, the client wipes the saved session and sends the visitor to `/login`.
- **The session context shares "who is logged in" with every page.** A context is React's way to hand one value to many pages without passing it down by hand. `useSession()` gives `session`, `signIn` and `signOut`, and the nav bar uses it to show the name and a Log out button. `RequireSession` sends visitors without a session to `/login`; Tasks 14 and 15 will use it.
- **Interview question:** "Where do you keep the login token, and what happens when it expires?" In localStorage; when the server says 401, the client clears it and goes to the log-in page. (Trade-off: any script on the page could read localStorage, so we keep the page free of untrusted scripts. The only outside script is Google's sign-in script. Once Google sign-in is turned on, it loads when someone opens the log-in or sign-up page and stays in the tab until a reload, so we also trust Google's script with the token.)

## Step 14: Browse pages: home, one listing, my listings

- **Loading data in a page.** A page asks the server for its data inside `useEffect` (React's way to run code when a page appears). Until the answer arrives it shows "Loading…", and if the server says no it shows the error text. A small `ignore` flag stops the page updating itself after you have already left it.
- **Page-by-page loading.** The home page asks for page 1 (20 listings), and the "Load more" button asks for the next page and adds those listings below the ones already shown. The button disappears when the server says there are no more (`hasMore` is false).
- **One listing, and a missing photo.** Each card links to `/listings/:id`, which shows the big photo, price, condition, description and "Sold by". If a listing has no photo, we show "No photo" instead of crashing. Prices go through `formatPrice`, which writes 1000000 the Indian way: ₹10,00,000.
- **Delete asks first.** On "My listings", Delete shows a confirm box, because it cannot be undone. The listing's photo is removed too, unless another listing made from the same photo still uses it (see Step 20). Only if the seller agrees does the page call the server, and it drops the listing from the screen once the server answers 204 ("done, nothing more to say").
- **Interview question:** "How does your page load more listings without reloading?" It keeps the list in state, fetches the next page when the button is clicked, and appends the new listings to the list.

## Step 15: The Sell page

- **The browser does two jobs before it uploads.** It first makes a "fingerprint" of the original file (a SHA-256 hash: a short code that is always the same for the same bytes), and only then shrinks the photo. The server uses the fingerprint to spot a photo it has already read, so the same photo is never sent to the AI twice. The upload holds the `fingerprint`, the `mode` ("one" or "many") and the `photo`; the server refuses anything else.
- **The photo is always re-encoded, never sent as it came.** The page draws it onto a canvas (a hidden drawing area) with the longest side at most 1024 pixels, and saves it as a JPEG at quality 0.85. That makes it much smaller for the free plans, and it also drops the hidden GPS location phones put inside photos, because only the pixels are copied.
- **Fingerprint first uses Web Crypto, which only works on HTTPS or localhost.** Web Crypto is the browser's built-in code maker. A plain `http://` address on your network (for example your phone opening your laptop) will not have it, so to test from a phone use the live site.
- **The form is filled by the AI, but the seller owns it.** After the read, the boxes show the AI's answers (a blank answer stays blank, and a "Choose…" option shows an empty dropdown). The seller edits anything, and Post sends the record ID with the final values. If the server says 400, each message appears next to its own box.
- **Interview question:** "Why do you shrink the photo in the browser?" It saves upload size and the free AI and storage limits, and re-drawing the picture removes the GPS data, so the seller's location is never sent.

## Step 16: Going live

- **Three free services run the live site.** Render runs the Express server, Vercel serves the React files, and MongoDB Atlas holds the data. Cloudinary stores the photos, and Gemini and Groq read them. Every one of them is on a free plan, so nothing here costs money.
- **Why the website is not on the server.** Render's free server sleeps after 15 minutes without visitors. Vercel serves the pages straight away, so a visitor sees the site and the "Waking up the server" banner instead of a blank page.
- **Why Vercel and not Netlify (checked November 2026).** Netlify's free plan charges 15 of its 300 monthly credits for every live update and takes the whole site offline when they run out. Vercel's free plan has no charge per update (up to 100 a day). Vercel's free plan is only "for your personal or non-commercial use". SnapSell fits because it has no payments, ads or paid listings; keep it that way while it is on the free plan.
- **The two halves must know each other's address.** The client gets the server's address in `VITE_API_URL`, and the server only accepts browser requests from the exact address in `CLIENT_ORIGIN` (CORS: the browser rule that decides which sites may talk to a server). If `CLIENT_ORIGIN` is off by even a trailing slash, the browser blocks every request.
- **Secrets live only in Render's settings, never in the code.** The database password, `JWT_SECRET` and the API keys are typed into Render's Environment page. The code on GitHub has none of them.
- **The first real photo is the proof.** After deploy, sell one photo on the live site and read the Render log line (see the runbook). It shows which AI answered and whether the server sees the visitor's real IP address.
- **Interview question:** "Why does your demo take a minute to open sometimes?" It runs on free plans: Render puts the server to sleep after 15 minutes without visitors, and the "Waking up the server" banner shows while it starts again. That is expected, not a bug.

## Step 17: Clean photos (background removal)

- **It is optional, and the seller stays in charge.** After the AI reads a photo, the seller can tap "Remove background". "Use original photo" switches back, and Post sends `cleanBackground` so the listing keeps whichever photo was picked. Buyers see that photo. If the cleaning fails or is used up, the seller can still post with the original.
- **Cloudinary does the cleaning, not our server.** Removing a background needs a heavy image model, and the free Render server is too small for that. Cloudinary does it when the picture is first asked for, and the result comes back as a JPEG on a white background.
- **The cleaned addresses are signed, and the named transformations are not "allowed".** A named transformation is a saved recipe (`snapsell_nobg`, then `snapsell_thumb_white` or `snapsell_full_white`). Marking a recipe "allowed for strict transformations" would let anyone use it with an unsigned address, and every use of background removal costs free credits. So all three stay not allowed, and the server adds a signature (a code only it can make) to each address. Without the signature, Cloudinary refuses.
- **Daily limits protect the free credits.** Each seller gets 2 cleanups a day and the whole app gets 3 (rolling 24 hours). The owner is exempt. The server counts only after a check: it fetches the signed small picture itself, and only an answer of 200 with an `image/` type counts as a success (a 423 means "still working", so it retries every 3 seconds for up to 30). A failed cleaning is never counted. A new upload resets `cleanedAt`, but `cleanups` is never reset, so uploading again cannot earn extra cleanups.
- **Clean-ups take turns.** Inside the server, only one cleanup runs at a time, so nobody can slip past the daily limit by tapping many photos at once. In an interview: "The limit is checked and counted inside one queue, so many taps at the same moment cannot all pass the check before the count goes up."
- **Its limit.** The daily limits add up each photo's cleanups over its whole life, whenever its latest cleanup was in the last 24 hours. So if a seller deletes a listing, then sells the same photo again and cleans it again, the older cleanups count again too, and cleaning can stop early that day, for that seller or even for the whole app. This was kept on purpose: it can only count too many, never too few, so more cleanups than the limits allow can never get through.
- **Interview question:** "Why does the server fetch the cleaned picture before it counts the cleanup?" Cloudinary makes the picture only when it is first requested, and it can fail. Checking first means the seller is charged a daily cleanup only when a real picture exists.

## Step 18: Search in plain words

- **What a buyer can type.** Everyday words like "study table", "cheap" or "cheapest", a price limit like "under 3000" or "chair up to 2k", "bike under 2 lacs", "sofa under 50 thousand" or "phone under 15000rs", other names for a thing, and plurals ("chairs" finds "chair"). The page puts the search in the address (`/?q=...`), so Back works and a search can be shared.
- **Each listing keeps a list of its own words,** taken from its title, category, description and condition. MongoDB indexes that list, like the index at the back of a book, so it can find listings by word without reading every one.
- **The AI's extra words are free.** They come from the photo read that already happens (for example "almirah" for a wardrobe), so there is no AI call during a search. If the seller changes the category, those extra words are dropped, because they may no longer fit.
- **How results are ordered.** A listing needs at least one of your words. Listings with more of your words come first, then the ones that have your words in the title or category, then the cheapest (if you typed "cheap") or the newest. The page shows a short line saying what was understood, and "Show all listings" clears the search.
- **Interview question:** "Why not MongoDB's built-in text search?" It matches any one word and cannot count how many matched, so "cheap study table" would put a cheap table lamp first. Our own word lists rank by how many of your words each listing has.

## Step 19: Live chat

- **One chat per buyer per listing.** A buyer taps "Chat with seller" and gets one conversation for that listing. Tapping twice, or in two tabs, still gives one. Every message is saved in the database.
- **Requests write, Socket.IO is only the doorbell.** Sending a message is a normal request to the server, and the server saves it. Then the server pushes the saved message itself, over the live connection (Socket.IO), to both people's open pages. If the live connection is down, nothing is lost, because the message is already saved.
- **Unread counters.** Each conversation keeps a count of unread messages for the buyer and one for the seller. The menu shows `Messages (N)` with the total. Opening a conversation marks it read.
- **Privacy.** Only the buyer and the seller of a conversation can open it. Anyone else, or a made-up id, gets "Conversation not found." The live connection checks the login token too.
- **After the free server sleeps.** Render's free server sleeps after 15 minutes with no visitors. An open SnapSell tab with the live connection counts as a visitor, so the server stays awake while someone has the app open. When it restarts or redeploys, the live connection drops. When it comes back, the menu count and the open conversation reload by themselves. A message shows only once, even if it arrives twice (as the send reply and as the live copy), because each message has an id and the page skips ids it already shows.
- **Interview question:** "What happens if the seller is offline?" The message is saved, their counter goes up, and they see `Messages (1)` the next time they open the app.

## Step 20: One photo, many listings

- **The seller says how many.** The Sell page asks "What's in your photo?". "One item" works exactly as before. With "Several items", one AI call finds up to 10 items and fills in a draft for each, so a shelf photo with 6 items still uses only 1 AI call. Each choice is its own saved record, so the same photo is read at most once per choice.
- **A box around each item.** The AI gives each item a box as four numbers from 0 to 1000 (top, left, bottom, right), so the numbers fit a photo of any size. The server turns the box into pixels, adds a 10% margin, and asks Cloudinary for just that part of the photo. If a box is broken or smaller than 48 pixels, that item uses the whole photo, and the seller can pick the whole photo for any item. Boxes from the backup AI (Groq) are not used, because in our live test they often showed the wrong part, so its items use the whole photo.
- **Stored once, cut on request.** The photo is uploaded once. Each close-up is only an address that tells Cloudinary which part to cut. The address is signed, because strict transformations stay on, so nobody else can make Cloudinary cut pictures and use up our free credits. The whole photo's own address is still public, so a close-up hides the rest of the photo on the page, not from someone who edits the address.
- **Each item is its own listing.** The seller posts items one at a time. The database allows one live listing per item of a photo, so a double tap can't post an item twice. Deleting a listing keeps the photo while other listings still show it. Choosing the same photo again shows the same drafts, with the posted ones marked, and makes no new AI call.
- **No background removal here.** The whole app gets only 3 a day, which can't cover a shelf of items.
- **Interview question:** "Why are the box numbers from 0 to 1000 and not pixels?" Gemini is trained to give boxes on a 0 to 1000 scale (Google's documented format), whatever the photo's size. The server multiplies by the photo's real width and height, which Cloudinary gives back when the photo is uploaded.

## Step 21: Fair price tag

- **Similar listings.** Two listings are similar when they are in the same category, at least one word of the item's title appears in the other listing's name words, and they share at least 2 name words (1 if the item has only one), not counting the category's own words. Name words are the title's words plus the AI's extra words from Step 18, kept when the seller kept the AI's category. Listings by the same seller don't count, so nobody can push their own range. The 10 closest are used, and the database finds them with the same word index as search.
- **The middle price.** SnapSell sorts their prices and takes the middle one (the median). 20% or more below it is a "Good price", 25% or more above it is "Above usual", and anything between is a "Fair price". With 5 or more prices, the range shown leaves out the single cheapest and the single dearest.
- **Too few? The AI's estimate.** With fewer than 3 similar listings, the tag compares with the price the AI guessed when the photo was read, and says so. That guess was saved then, so this feature never calls the AI. With neither, no tag shows.
- **The seller sees it while pricing.** Under the price box, the Sell page shows the usual range or the AI's estimate, and "Buyers will see: …" changes as the seller types. The page asks the server only after the title or category stops changing for 0.6 seconds, never on every key, and it works out the label for the typed price itself.
- **Its limit.** It matches words; it doesn't understand items. In a mixed category like "Cycles & Vehicle Parts", a "Hero cycle" can still be compared with "Hero cycle brake parts". The line under the tag always says what it is based on, so a buyer can judge it.
- **Interview question:** "Why the middle price and not the average?" One very cheap or very expensive listing drags an average a long way, but it barely moves the middle price.

## Step 22: Scam warnings

- **Word rules, not AI.** The server checks each chat message with a small list of word rules for the scams Indian second-hand sellers see most: paying an "advance" or "token amount" first (including "army officer" courier stories), asking for an OTP, UPI PIN or QR-code tricks, moving the chat to WhatsApp or a phone number, and links. No AI is called, so it is free and instant.
- **Only the person at risk sees it.** The warning shows under the message for the person who received it. The sender never sees a warning on their own message, so the app never tells a scammer which words set off a warning. The warning about paying first goes only to buyers, because a seller is not the one being asked to pay.
- **Worked out every time, never stored.** The warnings are worked out when messages are sent or loaded, so old messages get them too, and improving a rule fixes every past message. Message text still never appears in the logs.
- **Every warning says what to do,** for example "Pay only when you meet and check it." Every conversation also starts with a fixed safety tip.
- **Its limit.** It matches words, not meaning. Misspellings it doesn't know slip through, and a price range like "60000-70000" can look like a phone number. Some harmless phrases ("thanks in advance", "no advance, cash on pickup") are cleared first, so they don't warn.
- **Interview question:** "Why not block those messages?" Because word rules make mistakes: a real buyer might write "I'll pay the delivery charges". A warning protects people without stopping honest chats.

## Step 23: Try demo

- **A new guest for every tap.** The "Try demo" button makes a fresh guest account each time, with a made-up name like "Guest 4821" and a password nobody knows, so nobody can log in to it and every visitor gets a clean start. Its email ends in `.invalid`, which sign-up refuses, so nobody can take a guest's address. A small line under the button says that tapping it confirms you're 18 or older.
- **Removed in two steps.** A guest's login token lasts 24 hours. Just after each start, once the site is already answering, and then every hour, the server empties guests made more than 24 hours and 5 minutes ago, so their token has surely run out: their photos, listings, chats and messages go. Their photo records stay, emptied, for one more day, because the daily limits add up the tries and cleanups saved on them; deleting them at once would give that day's allowance back. After 48 hours the records and the guest go too. A banner tells guests this, and how to try chat.
- **A rate limit.** One address can make only 10 guests an hour, so nobody can fill the free database by tapping the button again and again.
- **15 sample listings, kept up to date.** Every time the server starts, it adds any missing samples under a "SnapSell Samples" seller and updates the others to match `server/seed/samples.json`, so a demo is never empty. Each sample has a few words buyers type, like "desk" for the study tables, so search finds them. The photos are CC0 or public domain, with credits in `server/seed/CREDITS.md`. No AI is called for them, so they have no AI answer and use none of the daily AI limit. Three are study tables, so a guest who sells a study table sees a price range.
- **Its limit.** One visitor can still use the day's whole AI allowance by making about 6 guests, just as with sign-ups, and the 10-an-hour count starts again whenever the server restarts.
- **Interview question:** "Why make a new guest for every visitor instead of one demo account?" With one shared account, everyone would see each other's private chats, and nobody could clean up safely. With one guest each, chats stay private and everything a guest adds can be removed after a day.

## Step 24: Measuring the AI

- **What it is.** 49 photos with known answers. 34 are in `measure/photos/`, and 15 are the app's own sample photos in `server/seed/photos/`. They are clean stock photos, so real seller photos may score a little lower.
- **What is scored.** The category, as a strict score and a fair score. The fair score lets 7 photos that honestly fit two categories accept either one. The item counts, scored exactly and within one. The counting rule: each separate thing a seller would list, a set kept together counts as one, and furniture or parts of the room in the background don't count. A photo with no answer counts as wrong.
- **How to run it.** `cd server && npm run measure`. It always uses the real AIs, even when `AI_MODE=fake`. It takes about 25 minutes, because Groq's free plan reads about 3 photos a minute. It can use a big part of the day's free AI allowance (on the first run, Gemini read all 49 photos), and Groq takes over if Gemini runs out, so run it on a quiet day. It stops by itself after 3 photos in a row get no answer, and the results file says which AI answered each photo.
- **Fields kept.** `npm run fields-kept` shows how many AI-filled fields sellers kept. It counts only listings read by Gemini or Groq, in the database named in `server/.env`. A real number needs real sellers on the live database.
- **First results (28 Nov 2026).** Gemini read all 49 photos. Category: 35 of 41 right on the strict score (85%), and 39 of 41 on the fair score (95%). The two real misses: a set of books read as Home & Kitchen, and a guitar read as Electronics. Item counts: 3 of 8 exact and 6 of 8 within one, with an average miss of 0.9; on busy desks it finds fewer items than are there. Every photo's answer is in `measure/results.md`.
- **Interview question:** "How do you know the AI is any good?" A fixed set of 49 photos with known answers. A strict score and a fair score for the category, and exact and within one for item counts, so a judgement call doesn't count as an AI mistake.

## Step 25: The look

- **One small design system.** All the styling is hand-written CSS in `client/src/styles.css`, with no new library. The colours and sizes are named once at the top (ink for text, ballpoint blue for every action, manila for price tags), and every page uses those names, so the site looks like one product.
- **The price tag is the brand.** Every price sits on a manila swing tag with a punched hole, drawn with CSS only: `clip-path` cuts the point and `mask` punches the hole. The logo is the same tag, and the fair price label sits next to it on the listing page as a green, blue or amber sticker.
- **A font kept in the repo.** Anek Latin, made by Ek Type in Mumbai, is free under the SIL Open Font License, with the licence in `client/public/fonts/`. It has a width setting: the narrow cut is used for headings and prices, the normal one for text. The site loads it from its own files, so no outside service is called, and it includes the ₹ sign.
- **What first-time visitors see.** The home page says what SnapSell does ("Take a photo. We'll write the listing.") and shows an example: the sample office chair photo with the fields the AI fills in. The rows appear one by one. That, a small loading spinner and the "waking up" dot are the only movement on the site, and all three stop for visitors who ask their device for less motion.
- **Same words, same behaviour.** The pages do exactly what they did before. Buttons, labels and messages keep their words, so the tests still pass. The one renamed label is "Choose a photo", and its tests changed with it. The "Search" and "Message" labels are now read only by screen readers, because the search box shows a magnifier and the chat box says "Write a message". The same goes for the "·" in message lists and the names in chat. A few short lines were added: the home page's lead line, a photo tip, and "Sell something else".
- **Checked for keyboard and contrast.** A review found two gaps, now fixed:
  - a focused field could end up hidden under the sticky header, so the page now keeps a gap below it;
  - the one-item or several-items switch showed its choice too faintly, so the chosen option now gets a blue ring, plus the system's own highlight in high-contrast mode.

  Field and button borders now stand out at the contrast the accessibility rules (WCAG) ask for.
- **Its limit.** The look was checked in Chromium browsers from 360 px phones to 1280 px desktops, using screenshots of a local copy of the app. It wasn't checked in Safari or Firefox, or with a real screen reader.
- **Interview question:** "How did you make the UI look consistent without a framework?" Design tokens: a short list of named colours, sizes and corner styles at the top of one CSS file, used everywhere. Plus one memorable element, the price tag, instead of decoration on every page.

## Step 26: Ready for recruiters

- **Every feature in about a minute.** A visitor with no photo and no second browser can still try everything:
  - "Use a sample photo" on the Sell page sends a bundled CC0 photo through the real AI, so it counts towards the same daily limits;
  - three example searches sit under the search box;
  - the "SnapSell Samples" seller replies automatically.
- **The demo seller is honest and bounded.** When a buyer writes to a sample listing, the server waits 1.5 seconds, then sends the next of three scripted replies through the same code as every real message, so the reply arrives live. The first reply says it is automatic, and the second shows what a scam message looks like, so the warning appears. It never sends more than three replies per chat, and never two at once.
- **A front page on GitHub.** `README.md` holds the pitch, a one-minute demo path, the measured AI scores, screenshots, a diagram and how to run the project. `LICENSE` makes the code MIT.
- **Tests on every push.** `.github/workflows/tests.yml` runs the server tests, the website tests and the website build on GitHub, and the README shows a green or red badge.
- **A link preview.** When the link is shared on LinkedIn or WhatsApp, it shows `client/public/og-image.png` with a title and a description. Vercel gives the build the site's address (`VERCEL_PROJECT_PRODUCTION_URL`), so normally there is nothing to set; runbook G has a one-minute check.
- **Kept in step.** The three example searches are tested against the sample listings in the server's seed test. Change `samples.json` and the searches together.
- **Its limit.**
  - A recruiter who uses "Use a sample photo" spends one AI read of the day's free allowance, like any upload.
  - Guests who post the sample photo add copies of the same listing to the home page for up to 24 hours. The README's demo path says posting isn't needed.
  - The demo seller's replies are fixed text, not AI.
- **Interview question:** "How did you make the project easy to evaluate?" I looked at it as a recruiter would: no photo at hand, no second account, no time. Then I made each feature tryable in one tap without faking anything. The sample photo goes to the real AI, and the demo replies go through the real chat.

## Step 27: Continue with Google

- **Sign in with a Google account.** The log-in and sign-up pages show Google's own "Continue with Google" button under the form. It appears only when `VITE_GOOGLE_CLIENT_ID` is set on Vercel; until then the pages look as before. This is Google's button, not Google One Tap (the pop-up prompt).
- **The browser only carries Google's answer; the server decides.** Google hands the page a signed note about the person, called an ID token. The page sends it to `POST /api/auth/google`. The server checks it with Google's own library (`google-auth-library`): Google's signature, that Google issued it, that it was made for SnapSell's client ID (`GOOGLE_CLIENT_ID` on Render) and that it hasn't expired. The library doesn't look at the email, so our route also refuses a token unless Google has verified the email. Then the server gives back SnapSell's usual token, so the rest of the app, chat included, works unchanged.
- **Who is who.** A Google account is matched by Google's fixed ID for it (`sub`, stored as `googleId`), because a Google email can change.
- **Never joined by email.** If an account with the same email already exists, Google sign-in doesn't open it: the person is told to log in with their password. Sign-up never checks that an email belongs to the person typing it, so joining by email would let someone who signed up first with your address, and their own password, into your account.
- **Age and name.** Google doesn't say how old someone is, so the button carries the same line as Try demo: "By continuing with Google, you confirm you're 18 or older." A new account gets the person's first name, or the full name if that's all Google sends, or "Seller" and four digits if it sends none. Names are shown on listings and in chats, so the email is never used.
- **No password.** A Google account gets a random password nobody knows, like guest accounts, so the log-in form simply never works for it.
- **When Google says no.** The server writes one line to the log, `{"event":"google_sign_in_refused","reason":...}`, with a fixed reason such as `Wrong recipient` (the client IDs on Render and Vercel differ). It never logs the token or the email.
- **Its limit.**
  - Google's rules treat a public app like this as "production", to be published with a home page and privacy policy on a domain we own. SnapSell stays in Google's "Testing" status, which still lets any Google account sign in with just name and email, so Google's screen shows the website's address instead of the SnapSell name. Publishing properly needs our own domain and a privacy page.
  - Google lists iPhones as needing its other sign-in mode, and SnapSell uses the pop-up. Google sign-in also doesn't work inside apps' own browsers, such as LinkedIn's or WhatsApp's; Try demo does.
  - If Google sign-in is turned off, people who joined with Google can't log in until it is back on, because their password is random.
  - Google's sign-in script is the one outside script on the website. It loads with the log-in or sign-up page and then stays in the tab until a reload.
- **Interview question:** "Why don't you link a Google sign-in to an existing account with the same email?" Because our sign-up never proves who owns an email. Someone could sign up first with a victim's Gmail address and a password they know. If Google sign-in then opened that account, the victim would be using an account the other person can still enter. So matching is by Google's own ID only, and the token must have been made for our client ID, or a token for any other website would be accepted.

## Runbook: going live and keeping it up

This part is for the owner. Claude does not deploy, push or create accounts. Never paste a real password or key into this file; the `<...>` values below are placeholders.

### A. Accounts: use Pratyush10000 only

1. Every GitHub action uses the account **Pratyush10000**, never your work account.
2. Before creating the repo or pushing, run `gh auth status`. It must show Pratyush10000 as the active account.
3. In the repo, run `git config user.name`. It must print `Pratyush10000`.
4. If either shows your work account, stop and fix it before going on.
5. When you sign up to Render, Vercel, Atlas or Cloudinary with "Continue with GitHub", the browser must be logged in to github.com as Pratyush10000. If it is not, sign up with email instead.
6. You push, not Claude. Create an empty GitHub repo under Pratyush10000, add the remote yourself, and push `round-1` (or the branch you choose).

### B. Already set up: MongoDB Atlas (local use)

- Cluster `<your-cluster-host>`, on AWS N. Virginia.
- Database user `snapsell-app`, with `readWrite` on `snapsell_dev` and `snapsell`.
- Network Access has your current IP.
- Your home router cannot do DNS TXT lookups, so the local `server/.env` uses the **standard** (non-SRV) connection string with the three shard hosts. The database name there is `snapsell_dev`.
- On Render, use the normal Atlas string instead, because Render's DNS handles it: `mongodb+srv://snapsell-app:<your-password>@<your-cluster-host>/snapsell?retryWrites=true&w=majority`. Atlas shows your cluster host under Connect → Drivers. The database name there must be `snapsell`, not `snapsell_dev`.

### C. Still to do before going live: Cloudinary

1. Sign up at cloudinary.com on the Free plan. If it asks for a card, stop.
2. Settings → Security:
   - Tick **Strict transformations**.
   - Under **Restricted image types**, tick **Fetched URL**.
3. Settings → Transformations: create two named transformations, and mark both "Allowed for strict transformations":
   - `snapsell_thumb` = `c_fill,g_auto,w_400,h_400,q_auto,f_auto`
   - `snapsell_full` = `c_limit,w_1024,h_1024,q_auto,f_auto`
4. Copy the cloud name, API key and API secret into `server/.env`.
5. For background removal, run `npm run setup:clean-photos` once, from `server/`, after the keys are in `server/.env`. It makes three named transformations (running it again is safe):
   - `snapsell_nobg` = `e_background_removal`
   - `snapsell_thumb_white` = `b_white,c_pad,w_400,h_400,q_auto,f_jpg`
   - `snapsell_full_white` = `b_white,c_limit,w_1024,h_1024,q_auto,f_jpg`
6. **None** of these three may be marked "Allowed for strict transformations". The script turns that off; do not tick it in the console. (This is the opposite of `snapsell_thumb` and `snapsell_full` above.)
7. Two settings limit cleanups per rolling 24 hours (the owner is exempt). Put them in `server/.env` locally and in Render's Environment page: `SELLER_DAILY_CLEANUPS=2` and `APP_DAILY_CLEANUPS=3`. Setting either one to `0` turns background removal off for everyone except the owner account.

### D. Still to do before going live: AI keys

1. **Gemini:** go to aistudio.google.com → Get API key, and create the key in a **new project with no billing**.
   - A phone verification is fine.
   - If it offers "Set up billing", decline.
   - Pick a current Flash model that reads images and put its name in `GEMINI_MODEL`.
   - **Write down its daily request limit** from the rate-limits page. You need it for `APP_DAILY_PHOTOS` below.
2. **Groq:** go to console.groq.com → API Keys, and put the key in `GROQ_API_KEY`.
   - Set `GROQ_MODEL=qwen/qwen3.8-27b`, and check on Groq's Models page that it is still listed.
3. `AI_MODE` is `fake` by default. To try real AI reads on your own computer, set `AI_MODE=real` in `server/.env`. Set it back to `fake` to save the free limits.

### E. Put the code on GitHub

1. Do section A first.
2. Create the empty repo under Pratyush10000, add the remote, and push (you do this yourself).
3. Name the repo `snapsell`, and make it **Public**, so recruiters can see the code and the test badge. The badge in `README.md` points at `Pratyush10000/snapsell`; with another name, change the two links in the badge line.
4. After the push, open the repo's **Actions** tab. The "Tests" run should finish green in a few minutes.

### F. Create the Render web service

Do sections C (Cloudinary) and D (AI keys) first. The live server refuses to start without those values.

The live server only starts with `AI_MODE=real`; that's on purpose, so fake answers can never go live. It also only starts when `MONGODB_URI` names the database `snapsell`, so it can never use `snapsell_dev`, the database your laptop uses. If the deploy log says `MONGODB_URI must use the database "snapsell" in production`, fix the database name in `MONGODB_URI` and redeploy.

Settings:
- Root directory: `server`
- Region: **Virginia (US East)**. It cannot be changed later.
- Build command: `npm ci`
- Start command: `npm start`
- Plan: Free
- Health check path: `/api/health`

Nothing new is needed for chat: the live connection uses the same server and the same `CLIENT_ORIGIN`.

Environment variables:
- `NODE_ENV=production`
- `AI_MODE=real`
- `MONGODB_URI` = the `mongodb+srv://` string from section B, with database `snapsell`. Don't copy the one in `server/.env`: it names `snapsell_dev`.
- `JWT_SECRET` = the output of this command, run on your computer:
  `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`
- `GEMINI_API_KEY`, `GEMINI_MODEL`, `GROQ_API_KEY`, `GROQ_MODEL`
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- `SELLER_DAILY_PHOTOS=10`
- `APP_DAILY_PHOTOS` = (the Gemini daily limit from section D) + 75 − 10. For example, if AI Studio shows a daily limit of 250, enter 250 + 75 − 10 = 315.
- `CLIENT_ORIGIN=https://placeholder.invalid` for now (section H sets the real value)

Then, in this order:
1. After the service is created, the **first deploy is expected to fail** with a database timeout, because Atlas only lets in your home IP. If it succeeds instead, Atlas is probably letting everyone in (`0.0.0.0/0`), and section I fixes that.
2. Do section I now, to add Render's outbound IP ranges to Atlas. The ranges only show once the service exists.
3. Click **Manual Deploy**, or redeploy.
4. **Expected:** the deploy succeeds, and `https://<render-address>/api/health` shows `{"ok":true}`. A minute later, `https://<render-address>/api/listings` lists only the sample listings (`"sellerName":"SnapSell Samples"`).

### G. Create the Vercel project

1. Sign up with the free **Hobby** plan, not "Pro Trial". If any screen asks for a card, stop.
2. Root directory: `client`. Framework: Vite.
3. Environment variable: `VITE_API_URL=https://<render-address>`. Use the exact Render address, with **no trailing slash**.
4. Expected: the site loads, and opening `/listings/x` directly shows the app, not a Vercel 404. Until section H, the page keeps showing "Waking up the server, about a minute…" and "Can't reach the server. Please try again." That is expected: the server still only accepts the placeholder address.
5. **Use the short address** that Vercel lists under Domains, `https://<your-site>.vercel.app`, everywhere: in `CLIENT_ORIGIN`, in the README and when you share the link. The long addresses with random letters belong to single deployments and may ask visitors to log in to Vercel.
6. **Link preview check:**
   - Open the live site, choose **View Page Source**, and find `og:image`. It must start with `https://`.
   - If it shows `/og-image.png`, go to Vercel → Settings → Environment Variables, tick **Enable access to System Environment Variables**, and redeploy.
   - Then paste the site's link into LinkedIn's Post Inspector (linkedin.com/post-inspector) to see the card. This also refreshes LinkedIn's saved copy.

### H. Connect the two

1. On Render, set `CLIENT_ORIGIN` to the short Vercel address from section G, for example `https://<your-site>.vercel.app`. **No trailing slash.**
2. Redeploy.
3. Expected: the Home page loads listings, and the browser console shows no CORS error.

### I. Atlas network access for Render

Do this right after the first deploy in section F, whether it failed or not, then redeploy there.

1. In Render, open the service → Connect → Outbound, and copy the IP ranges.
2. In Atlas, open Network Access and add each range.
3. Remove any "allow from anywhere" (`0.0.0.0/0`) entry.
4. Go back to section F step 3 and redeploy. Expected: the Render logs show no database errors.
5. If Render shows no outbound ranges for a free service, **stop and decide with Claude**. The only fallback is to allow all addresses, and the design rules that out.

### J. Sign up first, then set OWNER_USER_ID

1. Sign up on the live site **before you share the link**.
2. In Atlas, open Browse Collections → `snapsell.users` and copy your user's `_id`. Copy it exactly: it is 24 hex characters (0-9 and a-f). If the value is wrong, the server refuses to start and its log says `OWNER_USER_ID must be 24 hex characters`.
3. On Render, set `OWNER_USER_ID` to it, and redeploy.

### K. First live check

1. Open `https://<render-address>/api/health/visitor`. Expected: `"viaCloudflare":true` and `"matches":true`. It shows only yes/no answers and counts, never an address.
   - `matches` is `false`: Render now puts a different number of machines in front of the server, or Cloudflare uses new addresses. Visitors then share the rate limits and get Groq only, but nobody can fake an address. Ask Claude, and send the whole line: `cloudflareAt` says how many steps back the visitor now is.
   - `viaCloudflare` is `false`: the request did not come through Cloudflare. **Stop** and ask Claude.
2. From India, sell one real photo on the live site. Use a photo the site has never seen, because a saved answer keeps the AI that first read it.
3. Expected line in the Render log (`cached` is `true` only when a saved answer was reused, with no AI call):
   `{"event":"photo_read","result":"form","mode":"one","items":null,"provider":"gemini","cached":false,"country":"IN","ipMatchesCloudflare":true}`
4. What a failure means:
   - `provider` is `groq` with country `IN`: find the Gemini `ai_error` line just above it, and look up its `status` in the table below.
   - `ipMatchesCloudflare` is `false`: **stop.** The server is not reading the visitor's address; see step 1.
   - `ipMatchesCloudflare` is `true` but `country` is `null`: the address is right, but the country table doesn't know it, so this visitor gets Groq only. Ask Claude.
   - `ipMatchesCloudflare` is `null`: the request had no `cf-connecting-ip` header. That is normal on your own computer. On Render it should be `true`; if it is `null` there, ask Claude.
5. Background removal: on the live site, tap "Remove background" once on a real photo. Expected: the white-background photo shows, and the Render log has a `photo_clean` line with `"result":"cleaned"`.
6. Billing check: the day after the first real cleanup, open Cloudinary → Usage. Expect about 75 transformations for each cleaned photo. If it is about 150, halve `APP_DAILY_CLEANUPS`.

What the error lines in the log mean:

| Line in the log | What it means |
|---|---|
| `{"event":"ai_error","ai":"gemini","status":400}` | Gemini refused the location. |
| `{"event":"ai_error","ai":"gemini","status":403}` | The key is blocked or needs verification. |
| `{"event":"ai_error","ai":"gemini","status":404}` | The model is retired, or `GEMINI_MODEL` is wrong. |
| `{"event":"ai_error","ai":"gemini","status":429}` | The limit is reached. Gemini pauses for 10 minutes, and Groq reads photos meanwhile. |
| `{"event":"ai_error","ai":"gemini","status":null}` | A timeout, or a reply that could not be read. |
| `{"event":"ai_blocked","ai":"gemini"}` | Gemini's safety check refused the photo. |
| `{"event":"upload_failed","status":...}` | The photo could not be saved. Check the Cloudinary keys and settings. |
| `{"event":"photo_clean",...,"result":"cleaned"}` or `"result":"cached"` | Normal. |
| `{"event":"photo_clean",...,"result":"limit"}` | The daily limit is reached. |
| `{"event":"photo_clean",...,"result":"failed","status":401}` | A signature or strict-setting problem. |
| `{"event":"photo_clean",...,"result":"failed","status":400}` or `404` | The named transformations are missing. Run `npm run setup:clean-photos` in `server/`. |
| `{"event":"photo_clean",...,"result":"failed","status":null}` | Cloudinary took longer than 30 s or didn't answer. |
| `{"event":"guests_removed","count":...}` | Normal. The cleanup emptied `count` guests whose 24 hours were up: their photos, listings and chats are gone. |
| `{"event":"guest_photo_remove_failed"}` | A guest's photo could not be removed from Cloudinary. That guest is left as it was and tried again in an hour. If it keeps showing, check the Cloudinary keys. |
| `{"event":"guest_cleanup_failed"}` | The cleanup hit an error, for one guest or for the whole run. Other guests carry on, and it tries again in an hour. |
| `{"event":"samples_seeded","created":...,"updated":...}` | Normal. At start-up, `created` sample listings were added and `updated` ones were changed to match `server/seed/samples.json`. |
| `{"event":"samples_upload_failed","count":...}` | `count` sample photos could not be uploaded, so those samples are missing for now. The next start tries again. |
| `{"event":"samples_seed_failed"}` | Adding the samples failed, usually because of the database. The site still works, and the next start tries again. |
| `{"event":"demo_reply_failed"}` | The demo seller couldn't send its scripted reply, usually because of the database. The buyer's message was saved, and their next message tries again. Demo replies also log `chat_message`, so chat counts in the logs include them. |

### L. Cold-start check

1. Leave the site alone for 20 minutes, then open it.
2. Expected: "Waking up the server, about a minute…" appears, then the listings load, with no error page.
3. This is normal. The free Render plan sleeps after 15 minutes without visitors, and waking takes about a minute.
4. If the listings show an error instead (the first load can fail while the server wakes up), wait until the banner is gone, then click **Try again**.

### M. "Demo is down" checklist

Go through these in order:
1. **Render:** is the service running? Open its Logs and Events.
2. **Atlas:** is the cluster paused? Free clusters pause after 30 days without visitors. Click Resume.
3. **Gemini:** look for `{"event":"ai_error","ai":"gemini",...}` lines in the Render log, and look up the `status` in the table in section K. `404` means the model is retired or `GEMINI_MODEL` is wrong, `403` means the key is blocked or needs verification, and `400` means the location is refused. Change `GEMINI_MODEL` or the key on Render.
4. **Groq:** is the model retired? `{"event":"ai_error","ai":"groq",...}` lines on every photo are a sign. Check Groq's deprecations page, and change `GROQ_MODEL` if so.
5. **Cloudinary:** are there credits left? Check the dashboard usage. An `{"event":"upload_failed",...}` line means a photo could not be saved: check the Cloudinary keys and settings too.
6. **Atlas network access:** does it still list Render's outbound ranges?

### N. Add my current IP to Atlas

Home IP addresses change. When your local server cannot reach the database:
1. In Atlas, open Network Access.
2. Click Add IP Address → "Add Current IP Address" → Confirm.
3. Wait until the status says Active, then restart the local server.

### O. Remove an inappropriate listing

1. In Atlas, open Browse Collections → `snapsell.listings`, find the listing, and set its `deletedAt` to the current date and time.
2. In the Cloudinary console, delete its photo.
3. In `snapsell.photoanalyses`, set the matching record's `status` to `refused`.

### P. Run it on your computer

1. In one terminal: `cd server`, then `npm run dev`.
2. In a second terminal: `cd client`, then `cp .env.example .env` (once), then `npm run dev`.
3. Open http://localhost:5173.
4. Background removal on your computer uses the same Cloudinary credits as the live site. The owner account (`OWNER_USER_ID`) is not limited, so be careful when you test with it.

`client/.env` tells the website where the server is (`VITE_API_URL=http://localhost:3000`). Without it, the pages can't reach the server.

### Q. Remember

The live demo is on free plans. It sleeps after 15 minutes without visitors, and the first visit afterwards takes about a minute. That is expected.

When an update changes both the server and the website, let the Render deploy finish (open `/api/health`) before the Vercel deploy goes out. A new website talking to an old server can fail.

Going back to an older version after shelf listings exist only works one way: the older server can't rebuild its old database indexes, so it won't start. Fix forward instead.

The sample listings are added, and kept in step with server/seed/samples.json, every time the server starts. Deleting a sample listing is safe; the next start adds it back.

Once the site is live, put its link in `README.md`, in place of "_link coming soon_".

### R. Keep the free server awake (optional)

1. Sign up for a free uptime checker, such as cron-job.org or UptimeRobot.
2. Make it open `https://<render-address>/api/health` every 10 minutes.
3. Then visitors don't wait a minute for the server to wake up.
4. One always-awake server uses about 730 hours a month. Check on Render's pricing page that this still fits in the free plan's monthly hours before you turn it on.
5. Those free hours (750 a month in November 2026) are shared by every service in your Render workspace. When they run out, Render pauses all of that workspace's free services until the 1st of the next month. So turn the checker on only if SnapSell has a workspace of its own.

### S. Turn on Continue with Google (optional)

Use your **personal** Google account for all of this, never your work account. Push the code first, so Render and Vercel run it.

1. Your Google account needs **2-Step Verification** turned on; Google asks for it before the developer console opens. It's free.
2. Open console.cloud.google.com and create a project called `SnapSell`. If it asks for a billing account, skip it; if it asks for a card, stop.
3. Open **Google Auth Platform → Get started**. App name `SnapSell`, **Audience: External**. Never pick "Personal": then only your own account could sign in, and it can't be changed later.
   - **Support email:** everyone who signs in with Google can see it, so use an address you're happy to share. A Google Group you manage also works.
   - **Contact email:** where Google sends warnings, such as the one before it deletes an unused client (step 10).
4. **Data Access → Add or remove scopes:** tick `openid`, `.../auth/userinfo.email` and `.../auth/userinfo.profile`, click **Update**, then **Save**. Add nothing else.
5. **Clients → Create client → Web application.** Under **Authorized JavaScript origins**, add `https://snapsell-eight.vercel.app` (the short address, no slash at the end). No redirect URI is needed. Copy the **Client ID**, which ends in `.apps.googleusercontent.com`. Keep it in Render's and Vercel's settings (and your own `.env`), not in the code. Ignore the client secret.
6. Leave the app in **Testing**. With only those basic scopes, any Google account can sign in. Don't press "Publish app": publishing needs a privacy page and a home page on a domain we own (Step 27, "Its limit").
7. On Render, add `GOOGLE_CLIENT_ID` = the Client ID, then **Save and deploy**, and wait until Render's Events say the deploy is live.
8. On Vercel, add `VITE_GOOGLE_CLIENT_ID` = the same Client ID, then redeploy the latest deployment. The website reads it only while it is built.
9. Check:
   - The log-in page shows "Continue with Google", and signing in lands on the Sell page. A new client can take from a few minutes to a few hours before Google accepts it.
   - Sign in once with a second Google account. If Google shows a "this app is in testing" warning, tell Claude.
   - Try it on an iPhone in Safari, and open the link inside the LinkedIn app. If the iPhone fails, hide the button: delete `VITE_GOOGLE_CLIENT_ID` on Vercel and redeploy (Render can keep its setting), then tell Claude.
   - "Google sign-in is not set up.": step 7 is missing, or its deploy hasn't finished.
   - "Google sign-in did not work. Please try again." every time: look in Render's Logs for `google_sign_in_refused`. The reason `Wrong recipient` means the Client IDs on Render and Vercel differ; paste the same one into both.
   - A Google window saying `origin_mismatch`: step 5's address isn't exactly `https://snapsell-eight.vercel.app`.
10. Google deletes OAuth clients that go unused for six months, and emails the contact address 30 days before. When that email comes, change any setting of the client; that counts as use. A deleted client can be restored on the Deleted Credentials page for about 30 days, with the same Client ID. Only if that is too late, make a new client and repeat steps 5, 7 and 8.
11. On your computer, leave `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID` empty: the live Client ID only works on the live address. To try Google sign-in locally, make a second project, `SnapSell dev`, whose Web client has the origins `http://localhost` and `http://localhost:5173`, and ask Claude about the Referrer-Policy header Google asks for on http.
