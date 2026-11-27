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
- **There are three databases with three names:** `snapsell` is the live one, `snapsell_dev` is the one on your laptop, and `snapsell_test` is only for tests. Keeping them apart means a mistake while building can never touch real users' data.
- **`connectDb` refuses a connection string with no database name.** Without a name, MongoDB quietly picks a default one, and data would land in the wrong place. A loud error at start-up is better.
- **Tests run on an in-memory MongoDB** (`mongodb-memory-server`). It starts a real, empty MongoDB inside your computer's memory for each test run and throws it away after. Tests are fast, free and never need the internet after the first download. That first download is saved inside this project, in `server/node_modules/.cache`.
- **The guard stops tests from wiping real data.** Tests clear collections between runs. `assertTestDbName` throws an error unless the database name ends in `_test`, so a test can never be pointed at `snapsell` or `snapsell_dev` by mistake.
- **`syncIndexes`** tells MongoDB to make the real indexes match the ones written in our code (an index is like the index at the back of a book: it makes searches fast). The server does it once at start-up, before it begins listening.
- **Interview question:** "How do you make sure your tests can't delete production data?" Tests use a separate in-memory database, and a guard refuses to run unless the database name ends in `_test`.

## Step 3: Accounts: sign up, log in, token check

- **Hashing** turns a password into a long scrambled string that cannot be turned back. We store only the scramble (`passwordHash`), never the password. At log-in we scramble what the person typed and compare. We use **bcrypt** with cost 10: each step up doubles the work, so a thief guessing passwords is slowed down. Cost 10 is slow enough to hurt a thief but fast enough for Render's tiny 0.1 CPU.
- **A JWT token** is a small signed note that says "this is user 123, valid for 7 days". The server signs it with `JWT_SECRET`, so nobody can fake one. After log-in the browser keeps it and sends it back in an `Authorization` header on each request. `requireAuth` checks it and answers "Please log in again." if it is missing, wrong or expired. It goes in a header and not a cookie because the website (Vercel) and the server (Render) have different addresses, and Safari blocks cookies between different sites.
- **`trust proxy 1`** is about how Express learns who the visitor is. Render's front door adds the visitor's address in an `X-Forwarded-For` header. With `true`, Express believes the whole header, so anyone can fake their address by sending their own. If it is unset, every visitor looks like Render's front door, so one person's 20 bad tries lock everyone out. With `1`, Express believes only the address Render's front door adds. The log-in and sign-up limit is 20 tries per 15 minutes per address, and a test proves faking the header does not dodge it. CORS lets only our own website (`CLIENT_ORIGIN`) call the server from a browser, and request bodies are capped at 20 KB.
- **The 18+ box:** Gemini's terms say the people using it must be adults, so sign-up refuses anyone who does not tick it.
- **Interview question:** "How do you stop someone guessing passwords?" Passwords are stored as bcrypt hashes, and log-in and sign-up are rate limited per visitor address. `trust proxy 1` makes sure the address cannot be faked.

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
- **Gemini is asked first and Groq is the backup.** Gemini reads photos well and its free plan is generous. Groq's only free model that reads photos is a preview, which means it can change or disappear, so it is the second choice. Each reader never crashes: it always answers "here is the answer", "the AI refused this photo" or "it failed" (with the error number when there is one).
- **Groq's "thinking" is switched off.** Some models write out long thoughts before answering, and those thoughts count against the free daily token limit. We need only the five fields, so switching it off saves the limit. We also turn off automatic retries, because a retry would quietly use up the small free quota.
- **A fake AI is for tests and for local work.** It has the same shape as the real readers but returns a ready-made sample answer, or a list of answers we choose, and counts how many times it was called. So tests never touch the real services.
- **Interview question:** "What if the AI service is down or refuses a photo?" Each reader turns every failure into a plain result, so the rest of the app can decide what to do, such as trying the other AI, without any crash.

## Step 7: The AI router (Gemini first, Groq backup)

- **A router is the one place that decides which AI to ask.** The rule is "Gemini first, then Groq once". If the visitor is not on the Gemini list (or Gemini is paused), we go straight to Groq. If Gemini gives an answer, we use it and never call Groq. If Gemini fails for any other reason, we ask Groq one time. If Groq also fails, the answer is "failed" and the seller fills in the details by hand.
- **A photo Gemini blocks is never sent on to Groq.** Gemini has a safety check, and a block means the photo may be unsafe, such as a person or a document. Sending it to a second AI would just try to get around that check. So a block ends the story with "refused". A block from Groq is only counted as "failed".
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

- **A photo record is one line in the database for each photo a seller tries.** It remembers who sent it, a fingerprint (a long code worked out from the photo's bytes, so the same photo always gets the same code), when it was tried, and what the AI said. It has four statuses: `reading` (the AI is working on it), `done` (we got an answer), `failed` (the AI could not read it) and `refused` (the AI's safety check blocked it). The database allows only one record per seller and fingerprint, so the same photo sent twice at once cannot be read twice.
- **We count new photos, not AI calls.** One photo can cause two AI calls (Gemini, then Groq as the backup), but the seller only used up one photo. Counting photos is fair to the seller and easy to explain. The limits cover a rolling 24 hours: 10 per seller, and 60 for the whole app.
- **The counts live in MongoDB, not in the server's memory.** Render's free server can restart at any time, and a memory counter would go back to zero each time, so anyone could get past the limit. The records in the database survive restarts.
- **The owner is never stopped, and the owner's photos are not counted in the app-wide total.** That way you can test and demo freely, and your own tries never use up the limit meant for visitors.
- **Interview question:** "How do you protect a free AI quota from being used up?" Every new photo is saved as a record, and before reading it we count the records from the last 24 hours, for that seller and for the whole app, and say no when a limit is reached.

## Step 10: The photo read endpoint

- **The photo path has six steps.** The seller must be logged in, then a limiter allows 20 reads per 10 minutes per connection, then we check the file (a JPEG up to 2 MB plus a fingerprint), then we find the visitor's country, then we save the photo to Cloudinary, and last we ask the AI and send the filled form back.
- **The fingerprint is a 64-character code worked out from the photo's bytes, so the same photo always gets the same code.** Before doing any work we look for a record with that seller and fingerprint. If it is already `done`, we send the saved answer and make no AI call. "Claim first" means we write the `reading` record before asking the AI; the database allows only one record per seller and fingerprint, so if two identical uploads arrive at once, only one wins the claim and the other gets "This photo is still being read." A claim older than 2 minutes counts as stuck and can be taken over.
- **When things fail, the seller is never stuck.** If both AIs fail, the seller gets an empty form and a message to fill it in by hand, and the next try asks the AI again. If the upload fails, they get a "please try again" error. If the AI's safety check blocks the photo, we delete it from Cloudinary and refuse it.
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
- **The client keeps only one setting, `VITE_API_URL`, the server's address.** Anything starting with `VITE_` is copied into the public JavaScript that every visitor can read, so no secret ever goes in it. The secret keys stay on the server.
- **The waking banner handles Render's sleep.** Render's free server falls asleep when nobody uses it and takes about a minute to wake. On load, the page asks `/api/health`; if there is no proper `{ ok: true }` answer within 3 seconds, it shows "Waking up the server, about a minute…" and asks again every 3 seconds until the server answers.
- **`vercel.json` fixes page refreshes.** The app really has only one file, `index.html`. Without the rewrite (a rule that serves another file for a web address), refreshing on `/sell` would give a "not found" page; with it, Vercel always sends `index.html` and React Router picks the page.
- **Interview question:** "What happens when your free server is asleep?" The page checks the server's health address, shows a "waking up" message after 3 seconds, and keeps retrying until the server replies, so visitors see a message instead of a broken page.

## Step 13: Sign-up and log-in pages

- **Forms use React state.** "State" is a value React remembers for a page. Each box (name, email, password, the 18-or-older tick) has its own state, and every keystroke updates it, so the page always knows what is typed. The 18 box starts unticked, so the seller must tick it on purpose. While the request is running the button is switched off, so a double click cannot send it twice.
- **The token is kept in the browser's localStorage under `snapsell.session`.** localStorage is a small store inside the visitor's browser that survives a refresh. After sign-up or log-in we save the token and the name there. If the token expires (after 7 days) or is refused, the server answers 401, the client wipes the saved session and sends the visitor to `/login`.
- **The session context shares "who is logged in" with every page.** A context is React's way to hand one value to many pages without passing it down by hand. `useSession()` gives `session`, `signIn` and `signOut`, and the nav bar uses it to show the name and a Log out button. `RequireSession` sends visitors without a session to `/login`; Tasks 14 and 15 will use it.
- **Interview question:** "Where do you keep the login token, and what happens when it expires?" In localStorage; when the server says 401, the client clears it and goes to the log-in page. (Trade-off: any script on the page could read localStorage, so we keep the page free of untrusted scripts.)

## Step 14: Browse pages: home, one listing, my listings

- **Loading data in a page.** A page asks the server for its data inside `useEffect` (React's way to run code when a page appears). Until the answer arrives it shows "Loading…", and if the server says no it shows the error text. A small `ignore` flag stops the page updating itself after you have already left it.
- **Page-by-page loading.** The home page asks for page 1 (20 listings), and the "Load more" button asks for the next page and adds those listings below the ones already shown. The button disappears when the server says there are no more (`hasMore` is false).
- **One listing, and a missing photo.** Each card links to `/listings/:id`, which shows the big photo, price, condition, description and "Sold by". If a listing has no photo, we show "No photo" instead of crashing. Prices go through `formatPrice`, which writes 1000000 the Indian way: ₹10,00,000.
- **Delete asks first, and it removes the photo.** On "My listings", Delete shows a confirm box saying the photo will be removed, because it cannot be undone. Only if the seller agrees does the page call the server, and it drops the listing from the screen once the server answers 204 ("done, nothing more to say").
- **Interview question:** "How does your page load more listings without reloading?" It keeps the list in state, fetches the next page when the button is clicked, and appends the new listings to the list.

## Step 15: The Sell page

- **The browser does two jobs before it uploads.** It first makes a "fingerprint" of the original file (a SHA-256 hash: a short code that is always the same for the same bytes), and only then shrinks the photo. The server uses the fingerprint to spot a photo it has already read, so the same photo is never sent to the AI twice. The upload holds exactly two parts, `fingerprint` and then `photo`; the server refuses anything else.
- **The photo is always re-encoded, never sent as it came.** The page draws it onto a canvas (a hidden drawing area) with the longest side at most 1024 pixels, and saves it as a JPEG at quality 0.85. That makes it much smaller for the free plans, and it also drops the hidden GPS location phones put inside photos, because only the pixels are copied.
- **Fingerprint first uses Web Crypto, which only works on HTTPS or localhost.** Web Crypto is the browser's built-in code maker. A plain `http://` address on your network (for example your phone opening your laptop) will not have it, so to test from a phone use the live site.
- **The form is filled by the AI, but the seller owns it.** After the read, the boxes show the AI's answers (a blank answer stays blank, and a "Choose…" option shows an empty dropdown). The seller edits anything, and Post sends the record ID with the final values. If the server says 400, each message appears next to its own box.
- **Interview question:** "Why do you shrink the photo in the browser?" It saves upload size and the free AI and storage limits, and re-drawing the picture removes the GPS data, so the seller's location is never sent.
