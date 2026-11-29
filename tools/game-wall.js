/* Builds assets/data/game-wall.json: well-known games across PC, Switch, mobile and PlayStation, with
   their IMDb box art, for the cover wall in Play mode before your own games fill it.
   Stored in the repo so the live site needs no IMDb lookups for it (IMDb only lets browsers call it
   from localhost). Run:  node tools/game-wall.js   — then  node tools/build-sw.js */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const GAMES = [
	"elden ring", "zelda tears of the kingdom", "hades", "hollow knight", "god of war ragnarok", "minecraft",
	"mario kart 8 deluxe", "stardew valley", "the witcher 3", "red dead redemption 2", "genshin impact", "celeste",
	"baldur's gate 3", "animal crossing new horizons", "the last of us part ii", "clash royale",
	"super mario odyssey", "ghost of tsushima", "cyberpunk 2077", "among us",
];

const img = (u, w = 400) => (u ? u.replace(/\._V1_.*?\.(jpe?g|png)$/i, `._V1_QL75_UX${w}_.$1`) : "");

(async () => {
	const out = [];
	for (const q of GAMES) {
		const res = await fetch(`https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(q)}.json`);
		const hit = ((await res.json()).d || []).find((x) => x.qid === "videoGame" && x.i?.imageUrl);
		if (!hit) { console.warn("no cover for", q); continue; }
		out.push({ title: hit.l, image: img(hit.i.imageUrl), kind: "game" });
		console.log(hit.l);
	}
	const file = path.resolve(__dirname, "../assets/data/game-wall.json");
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, JSON.stringify(out, null, "\t") + "\n");
	console.log(`wrote ${out.length} games to assets/data/game-wall.json`);
})().catch((e) => { console.error(e); process.exit(1); });
