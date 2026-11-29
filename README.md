# My Anime List

A personal tracker for anime I'm **watching**, have **finished**, and **want to watch**.
It's a static site with no build step, so it can be hosted on GitHub Pages.

## Features

- Search any anime by title (data and covers from [AniList](https://anilist.co)), or add one manually
- Three shelves: Watching, Finished, Want to Watch
- `+1 ep` button on Watching cards; reaching the last episode moves the show to Finished automatically
- Click a card to change its status, episodes watched, score (1–10) and notes, or to remove it
- Filter box to find a title quickly
- Export and import a JSON backup (the list is saved in the browser's `localStorage`)
- Custom animated 404 page

## Run locally

```sh
npx http-server -p 8080 -c-1
```

Then open http://localhost:8080.

## Credits

Design based on these CodePens:

- List: [A Shelf of Stories — CSS Grid Comic Gallery](https://codepen.io/rodzyk/pen/QwwjYez) by rodzyk
- Header: [Responsive CSS Grid - Books](https://codepen.io/andybarefoot/pen/oNjxYYG) by Andy Barefoot
- 404: [404 page animation - missing book](https://codepen.io/valerite-dev/pen/KMZyLz) by valerite-dev
