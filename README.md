# Santa Slot 🎅🎰

A slot-machine Secret Santa for the office. Everyone opens one shared link, finds their name, sets a 4-digit PIN, presses **Start**, and the reels land on their giftee. The host sees every match on the Host desk and downloads them as an Excel sheet. Minimum gift value is ₹500.

Add participants in the Host desk under **People**. To preload a fresh database, set `SANTA_NAMES` to a comma-separated or newline-separated list before first use. Anyone who can open the player site can see the names.

## Put it on Vercel (about 10 minutes)

1. **Use this repository or a fork.** Keep the team list, admin key and game data out of Git.
2. **Import it in Vercel.** In [vercel.com](https://vercel.com), choose **Add New → Project**, then pick the repository. Leave **Framework Preset** on **Other**, leave the build settings empty, and click **Deploy**.
3. **Add the database.** Connect a dedicated Neon Postgres database to Production in the project's **Storage** tab. The API uses `DATABASE_URL` and creates its game table on first use. Existing Upstash Redis installations also work and take precedence when configured. Keep preview deployments separate from the office database.
4. **Set the initial admin password.** Go to **Settings → Environment Variables** and add `ADMIN_KEY` with a strong initial password. Keep it configured because it also signs player sessions.
5. **Redeploy.** Open **Deployments**, click **⋯** on the latest one, then **Redeploy**, so it picks up steps 3 and 4.
6. **Open `https://<your-project>.vercel.app/admin`**, enter your initial password, and select **Password** to choose a private replacement. Sign in again, add your team if needed, and click **Copy group message**.

If the site shows "No database connected", step 3 or 5 hasn't happened yet.

## Running the game

The host can change the password at the bottom of the Host desk. Enter the current password and confirm a new one of 15 to 256 characters. Save it in a password manager. This signs out all host sessions and leaves the draw and player sessions intact. Host sessions also expire after 12 hours. After the first change, the server verifies the saved salted scrypt hash and the initial setup key no longer grants desk access. Hosting, database and repository permissions are managed separately.

1. Everyone opens the link, finds their name, and creates a 4-digit PIN. The PIN stops anyone else from spinning as them.
2. They can add a wishlist, hobbies, interests and favourite colour or skip straight to the draw. After skipping, they can open **My wishlist** to submit later, even after playing or spinning. **Save my wishlist** makes all four fields read-only, including any left blank. Press **Start** to spin. The reels stop after five seconds or when the player presses **Stop**. Each player keeps the same giftee on subsequent logins.
3. Each match appears on the Host desk right away. Watch the **joined** and **spun** counters.
4. When everyone has spun, the Host desk says **All matched** and **Download Excel** gives you the final sheet: **Matches** (each Secret Santa and who they gift to) and **Status** (who joined and who has spun).

The author, their assigned Santa and the host can read a wishlist. On the Host desk, open **Matches** and select **Show matches** to see every participant, including anyone who hasn't spun. **View Wishlist** opens the list belonging to the name beside it. **Pending** means that person has not saved any clues. The host can read clues without marking the Santa’s notification as read. Wishlist details stay out of the Excel download.

Saving clues immediately makes them available, even before the author spins. The match screen checks every 15 seconds and when the tab becomes visible. New clues stay unread across logins until the Santa selects **Mark as read**. With the app closed, the alert appears on the next visit.

The draw is open from the start. To have everyone spin together, click **Pause the draw** first. Players enter a waiting room and move to the machine automatically when you click **Open the draw**.

**Someone forgot their PIN, or someone else picked their name first?** Click **Reset PIN** next to their name. They set a new one; their match stays.

## How the draw stays fair

- You never get yourself.
- Once someone is picked, they're out of the hat: nobody can be anyone else's giftee too.
- Once you've spun, you're out of the spinning: no second spins, no re-rolls.
- Picks don't have to be pairs. If A gets B, B can still get C.
- The pick is made on the server with `crypto.randomInt`, a cryptographically secure random number generator, when the countdown ends or you press Stop. It doesn't depend on when you press it, and nobody can choose their giftee from their browser. After Stop, the reels also wait and coast for a random time before landing.
- Draws are locked one at a time in the database, so even if all 32 people press Stop in the same second, two people can never get the same giftee.
- One safeguard: when only two people are left to spin and the other one is still in the hat, they get each other's name, so the last person is never stuck with only their own name.

These rules were tested by simulating 120 full games of 32 people all pressing Stop at once, plus 42,000 smaller games: no duplicates, no self-matches, no jams.

## Christmas extras

- Santa flies in on the name screen. Instrumental Jingle Bells and Deck the Halls play on the player screens and Host desk. If your browser blocks autoplay, tap the music note or interact with the page to start playback. The speaker button mutes the music and game sounds until the next page load. The entrance does not use a ride.
- **Sleigh Ride** opens from the gamepad or by tapping Santa's sleigh. Preview it for free, then sign in and choose **Start my ride**. Each participant gets two 60-second flights. Speed increases continuously and more pairs of birds appear as you fly. Steer with the arrow keys, A and D, or tap one of three lanes.
- Gold rings earn one point and turquoise stars earn three. Five consecutive rings earn a shield that blocks the next hit. Unshielded hits cost one of three hearts and up to two points, with a brief recovery window. The last ten seconds pay double. The ride ends at zero hearts or when time runs out.
- Starting consumes the ride, including if you leave early. The server records the attempt across devices and saves a completed score. A PIN reset or clearing matches keeps both attempts on record. Previous single-ride tickets count as the first attempt. Signed-in players see the leaderboard after playing. It shows each finisher’s best score, highest first, with shared ranks for ties. The ride and its score have no effect on the gift draw.
- The player site and Host desk start in cranberry red for Christmas morning. The moon button switches to moonlight. The browser remembers your choice for the new round.
- The 3D village loads on demand, with a Canvas fallback when WebGL is unavailable. The artwork, fonts and Three.js are local. No build step is needed.
- After the draw, **Gift ideas** cycles through suggestions. **Make gift tag** creates a 1400 × 880 PNG with the recipient’s name and a note. Notes stay in the browser and clear when the tag editor closes.
- Use the sound button to mute effects. The site respects the system's reduced motion preference for decorative motion and its built-in GIFs.
- [Artwork and prompts](ARTWORK.md) describes the assets and licenses.

## Memes and videos

The waiting room and reveal mix local animated stickers with office jokes and Hinglish captions. The reels and PIN form have their own messages.

To add real GIFs or video memes, paste links in **Meme drop** on the Host desk: Giphy, Tenor, YouTube or Shorts links, or direct `.gif` / `.mp4` links. Put `wait:` in front of a link to show it only in the waiting room, or `reveal:` to show it only next to the result.

## Try it on your laptop first

You need [Node.js 18 or newer](https://nodejs.org). Nothing to install.

```powershell
node server.js
```

Open `http://localhost:3000` (players) and `http://localhost:3000/admin` (Host desk). The local initial password is in `data/admin-key.txt` unless you set `ADMIN_KEY`. Local games are saved in `data/state.json`, separate from the Vercel database.

Local ride tickets and final scores are saved separately in `data/rides/`. Back up the entire `data/` directory to preserve them along with the draw. Restart the Node process after updating the backend. Run `node --test test/ride.test.js` to check the two-ride limit and leaderboard using an isolated temporary game.

## Starting over

Hosts can add names before the first spin, reset individual PINs and use **Clear all matches** to let everyone spin again. This preserves names, PINs, wishlists and Sleigh Ride records. The Host desk and API prohibit removing participants individually or in bulk.

For PostgreSQL 14 or later, apply `db/protect-roster.sql` after the `santa_games` table exists. Reapply it when upgrading to one-time wishlist submissions so older deployments cannot replace saved clues. At startup the upgraded API moves the original game, including its roster and draw, from `office` to `office-host` in one statement. Retired builds see an empty paused game. Use the upgraded build for subsequent releases.

## Files

- `api/santa.js`: the Vercel function (all API calls go to `/api/santa?r=…`)
- `lib/core.js`: game rules, PIN login, Excel export
- `lib/draw.js`: the draw
- `lib/store-postgres.js`: PostgreSQL storage on Vercel. Each mutation locks the game row until the transaction commits.
- `lib/store-state.js`: shared game state for the local file and PostgreSQL stores
- `lib/store-redis.js`: optional Upstash Redis storage
- `lib/store-file.js`: file storage, used on your laptop
- `lib/xlsx.js`: writes the Excel file
- `lib/names.js` (optional, ignored by Git): a local Node module exporting an array of names for the first run of the local server when `SANTA_NAMES` is unset
- `public/`: the website (player screens, slot machine, Host desk, memes, sounds)
- `server.js`: the local server
