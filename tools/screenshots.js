/* Takes the app-store style screenshots listed in manifest.webmanifest ("screenshots"), with the
   sample list in tools/demo-list.json loaded, so the install dialog on Android/desktop Chrome shows
   what the app looks like. Run with the site served locally:
     npx http-server -p 8080 -c-1        (in another terminal)
     node tools/screenshots.js           (BASE=http://localhost:8080/ by default)
   Needs Chrome or Edge (see tools/cdp.js) and an internet connection for the covers. */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { launch, sleep } = require("./cdp");

const ROOT = path.resolve(__dirname, "..");
const BASE = process.env.BASE || "http://localhost:8080/";
const OUT = path.join(ROOT, "assets/screens");
const demo = fs.readFileSync(path.join(__dirname, "demo-list.json"), "utf8");

// put the sample list (and the shot's theme: dark unless it says light) in place before the page's scripts run (this browser profile is thrown away afterwards)
const seed = (theme) => `try { localStorage.setItem("my-anime-list:v1", ${JSON.stringify(demo)}); localStorage.setItem("theme", "${theme}"); } catch (e) {}`;

const SHOTS = [
	{ file: "wide-home.jpg", width: 1280, height: 720, run: async () => {} },
	{ file: "wide-shelves.jpg", width: 1280, height: 720, theme: "light", run: (p) => p.eval(`scrollTo(0, document.querySelector("#watching").offsetTop - 16)`) },
	{ file: "wide-add.jpg", width: 1280, height: 720, run: (p) => search(p, "paranormal") },
	{ file: "narrow-home.jpg", width: 412, height: 915, mobile: true, run: async () => {} },
	{ file: "narrow-shelves.jpg", width: 412, height: 915, mobile: true, theme: "light", run: (p) => p.eval(`scrollTo(0, document.querySelector("#watching").offsetTop - 8)`) },
	{ file: "narrow-details.jpg", width: 412, height: 915, mobile: true, run: (p) => p.eval(`document.querySelector('article[data-type="series"]').click()`) },
	// Play mode: my games
	{ file: "wide-games.jpg", width: 1280, height: 720, mode: "games", run: async () => {} },
	{ file: "narrow-games.jpg", width: 412, height: 915, mobile: true, mode: "games", run: (p) => p.eval(`scrollTo(0, document.querySelector("#watching").offsetTop - 8)`) },
	// Read mode: the 3D shelf
	{ file: "wide-books.jpg", width: 1280, height: 720, mode: "books", theme: "light", run: async () => {} },
	{ file: "narrow-books.jpg", width: 412, height: 915, mobile: true, mode: "books", run: async () => {} },
];

async function search(page, q) {
	await page.eval(`(() => {
		document.querySelector("#add-btn").click();
		const input = document.querySelector("#search-query");
		input.value = ${JSON.stringify(q)};
		input.dispatchEvent(new Event("input"));
	})()`);
	await sleep(4000);
	await page.eval(`document.querySelector(".result:not(:disabled)")?.click()`);
}

(async () => {
	const chrome = await launch();
	try {
		for (const s of SHOTS) {
			const page = await chrome.newPage({ width: s.width, height: s.height, mobile: !!s.mobile });
			await page.beforeLoad(seed(s.theme || "dark"));
			await page.goto(`${BASE}?mode=${s.mode || "watch"}`, 2500);
			// wait for the covers on screen to finish loading
			await page.eval(`Promise.race([
				Promise.all([...document.images].filter(i => i.getBoundingClientRect().top < innerHeight && !i.complete)
					.map(i => new Promise(r => { i.onload = i.onerror = r; }))),
				new Promise(r => setTimeout(r, 8000))
			])`);
			await s.run(page);
			await sleep(1500);
			await page.shot(path.join(OUT, s.file), { format: "jpeg", quality: 80 });
			await page.close();
			console.log("wrote", path.join("assets/screens", s.file));
		}
	} finally {
		await chrome.close();
	}
})().catch((e) => {
	console.error(e);
	process.exit(1);
});
