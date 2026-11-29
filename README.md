# My Watch List

A personal watch list for **anime, series and movies in any language** (Arabic, English, Korean, Japanese, Spanish and more), plus a **game list** for PC, Switch, mobile and PS4.
Titles go on three shelves: **Watching**, **Finished** and **Want to Watch**. Games go on **Playing**, **Finished** and **Want to Play**.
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

## After changing files

The service worker serves cached files first. Bump its version so installed copies pick up your changes:

```sh
node tools/build-sw.js
```

These tools need Node 22+ and Chrome or Edge, but no npm packages:

| Command | What it does |
|---|---|
| `node tools/icons.js` | Renders the PNG app icons from `assets/icons/icon.svg` and `icon-maskable.svg` |
| `node tools/screenshots.js` | Retakes the install-dialog screenshots in `assets/screens/`, using the sample list in `tools/demo-list.json`. Keep the local server running while it works. |

## Credits

The design is based on these CodePens:

- List: [A Shelf of Stories — CSS Grid Comic Gallery](https://codepen.io/rodzyk/pen/QwwjYez) by rodzyk
- Cover wall: [Responsive CSS Grid - Books](https://codepen.io/andybarefoot/pen/oNjxYYG) by Andy Barefoot
- 404: [404 page animation - missing book](https://codepen.io/valerite-dev/pen/KMZyLz) by valerite-dev

The cover-wall layout, service worker and install flow follow the [ahmed-khaled-tawfik](https://github.com/samehbilal/ahmed-khaled-tawfik) site. The footer's owl and orca (`js/orca.js`, `js/footer-pet.js`) and the theme switch come from the [portfolio](https://samehbilal.github.io/portfolio).
