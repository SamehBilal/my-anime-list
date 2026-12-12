# My Watch List

A personal watch list for **anime, series and movies in any language** (Arabic, English, Korean, Japanese, Spanish and more), plus a **game list** for PC, Switch, mobile and PS4 and a **book list** in any language.
Titles go on three shelves: **Watching**, **Finished** and **Want to Watch**. Games go on **Playing**, **Finished** and **Want to Play**, and books on **Reading**, **Finished** and **Want to Read**.
It's a static site with no build step, it installs as an app (PWA), and it works offline.

## Features

- **One search for everything.** Type a title in any language and script. For example, `ما وراء الطبيعة` finds the Egyptian series *Paranormal*.
  - Anime come from [AniList](https://anilist.co).
  - Movies and series come from IMDb's title suggestions.
  - Episode counts for series come from [TVmaze](https://www.tvmaze.com).
  - None of these needs an API key. Anything search can't find can be added by hand.
- **Filters:** All, Anime, Series or Movies, plus a text filter across titles and notes.
- **Games:** a **Watch / Play** switch at the top opens **My Game List**, with Playing / Finished / Want to Play shelves.
  - Each game is tagged with the platforms you play it on: **PC, Switch, Mobile** and **PS4**. PS4 is marked as one you used to have.
  - Filter by platform, track hours played, and press `✓ Finished` when you're done.
  - Game search uses IMDb's game entries, box art included. The platform you picked last is ticked for the next game.
  - The list lives in `PLATFORMS` in `js/app.js`, so a new console is a one-line change.
- **Books:** **📚 Read** opens **My Book List**, with Reading, Finished and Want to Read shelves.
  - The header is a **3D book shelf**, adapted from [Sumit's "3D Book Shelf" CodePen](https://codepen.io/editor/sumit011/pen/01a25663-4d4c-713b-b2fb-edb0513faea3). Your books come first, followed by well-known Arabic and English books.
  - The middle book turns to show its cover and leans toward the cursor. **Open** shows its details, or searches for a suggested book.
  - Move the shelf by dragging, with the arrows, with a sideways swipe, or with ←/→ while it's focused. The tabs jump to your Reading, Finished or Want to Read books. An up-down wheel still scrolls the page.
  - Search uses [Open Library](https://openlibrary.org) (Arabic titles included, no key needed), with Google Books as a fallback.
  - Each book tracks pages read (the stepper moves 10 at a time), its author and its language. Filter by Arabic, English or Other, and press `✓ Finished` when you're done.
- **Watching cards:** series and anime get a `+1 ep` button, and reaching the last episode moves the title to Finished. Movies get a `✓ Watched` button.
- **Details:** open any title to change its status, type, episodes watched and total, score (1–10) and notes. It also links to the title's MyAnimeList, AniList or IMDb page.
- **Cover wall:** the header is a wall of covers, built like the Works page of [ahmed-khaled-tawfik](https://samehbilal.github.io/ahmed-khaled-tawfik/works.html).
  - Rows are always full and redraw when the screen size changes.
  - Your own titles come first, then trending ones fill the rest.
  - Click a tile to open it, or click a trending tile to search for it.
  - The wall fades into the title block below.
- **App:** install it to the home screen or desktop. It shows an "Install app" button where the browser offers one, and "Update now" when a new version is ready. Your list and its posters still open offline.
- **Themes:** the button in the top corner cycles **system → light → dark**, like the [portfolio](https://samehbilal.github.io/portfolio)'s switch. The choice is saved under the same `theme` key, so both sites remember it together on samehbilal.github.io.
- **Footer pet:** from the portfolio's footer. Each visit shows an animated ASCII **orca** (3 times in 4) or **owl**. Both are sleepy in light and awake in dark, and react to hovering, scrolling and theme changes. Click the orca to make it breach.
- **Backup:** export and import your list as JSON. The list is stored in the browser's `localStorage` on each device.
- **404 page:** a custom animated page.

## Run locally

```sh
npx http-server -p 8080 -c-1
```

Then open http://localhost:8080.

## IMDb proxy (for the live site)

Movie, series and game search use IMDb's title suggestions. IMDb only lets browsers call them from `localhost`, so on `samehbilal.github.io` they're blocked by CORS. A small Cloudflare Worker in `worker/` fetches them for the site:

- It relays one path only, `/suggestion/x/<search>.json`.
- It answers only the pages listed in `worker/wrangler.toml` (`ALLOWED_ORIGINS`).
- It caches each answer for a day.

The free Cloudflare plan is plenty.

Until the proxy is set up, the live site still works, with gaps:

- The game wall works, because its covers are stored in `assets/data/game-wall.json`.
- Anime search works (AniList).
- Series search falls back to TVmaze.
- Movie and game search show a message saying the proxy is needed.

**Deploy it once (about 5 minutes):**

1. Create a free account at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up) if you don't have one.
2. In a terminal, from this repo:

   ```sh
   cd worker
   npx wrangler login
   npx wrangler deploy
   ```

   `login` opens the browser for you to approve. `deploy` prints the worker's address, like `https://watchlist-imdb-proxy.<your-subdomain>.workers.dev`.

   **Without a terminal:** in the Cloudflare dashboard, go to *Workers & Pages → Create → Create Worker*. Name it `watchlist-imdb-proxy`, deploy, then choose *Edit code*. Replace the code with `worker/imdb-proxy.js` and deploy again.
3. Put that address in `js/config.js`:

   ```js
   window.WL_CONFIG = { imdbProxy: "https://watchlist-imdb-proxy.<your-subdomain>.workers.dev" };
   ```

4. Run `node tools/build-sw.js`, then commit and push.

To check the worker, open `https://watchlist-imdb-proxy.<your-subdomain>.workers.dev/suggestion/x/hades.json` in a browser. A direct visit has no `Origin`, so it should answer *"This proxy only answers My Watch List"*: the worker is up, and it refuses anything but your site.

To use the proxy from another address too, add it to `ALLOWED_ORIGINS` in `worker/wrangler.toml` and deploy again.

## After changing files

The service worker serves cached files first. Bump its version so installed copies pick up your changes:

```sh
node tools/build-sw.js
```

These tools need Node 22+ and Chrome or Edge, but no npm packages:

| Command | What it does |
|---|---|
| `node tools/icons.js` | Renders the PNG app icons from `assets/icons/icon.svg` and `icon-maskable.svg` |
| `node tools/book-shelf.js` | Rebuilds the stored suggestions for the Read-mode shelf (`assets/data/book-shelf.json`) from Open Library |
| `node tools/game-wall.js` | Rebuilds the stored Play-mode cover wall (`assets/data/game-wall.json`) from IMDb |
| `node tools/screenshots.js` | Retakes the install-dialog screenshots in `assets/screens/`, using the sample list in `tools/demo-list.json`. Keep the local server running while it works. |

## Credits

The design is based on these CodePens:

- List: [A Shelf of Stories — CSS Grid Comic Gallery](https://codepen.io/rodzyk/pen/QwwjYez) by rodzyk
- Book shelf (Read mode): [3D Book Shelf](https://codepen.io/editor/sumit011/pen/01a25663-4d4c-713b-b2fb-edb0513faea3) by Sumit
- Cover wall: [Responsive CSS Grid - Books](https://codepen.io/andybarefoot/pen/oNjxYYG) by Andy Barefoot
- 404: [404 page animation - missing book](https://codepen.io/valerite-dev/pen/KMZyLz) by valerite-dev

The cover-wall layout, service worker and install flow follow the [ahmed-khaled-tawfik](https://github.com/samehbilal/ahmed-khaled-tawfik) site. The footer's owl and orca (`js/orca.js`, `js/footer-pet.js`) and the theme switch come from the [portfolio](https://samehbilal.github.io/portfolio).
