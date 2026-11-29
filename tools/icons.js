/* Renders the PNG app icons from assets/icons/icon.svg and icon-maskable.svg.
   Run:  node tools/icons.js   (needs Chrome or Edge; see tools/cdp.js) */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { launch } = require("./cdp");

const ROOT = path.resolve(__dirname, "..");
const DIR = path.join(ROOT, "assets/icons");

const OUT = [
	// [file, source svg, size, transparent background]
	["icon-192.png", "icon.svg", 192, true],
	["icon-512.png", "icon.svg", 512, true],
	["maskable-192.png", "icon-maskable.svg", 192, false],
	["maskable-512.png", "icon-maskable.svg", 512, false],
	["apple-touch-icon.png", "icon-maskable.svg", 180, false], // iOS rounds the corners itself, and wants no transparency
	["favicon-32.png", "icon.svg", 32, true],
];

(async () => {
	const chrome = await launch();
	try {
		for (const [file, src, size, transparent] of OUT) {
			const svg = fs.readFileSync(path.join(DIR, src), "utf8");
			const html = `<!doctype html><style>html,body{margin:0;background:transparent}img{display:block;width:${size}px;height:${size}px}</style><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}">`;
			const page = await chrome.newPage({ width: size, height: size, transparent });
			await page.goto("data:text/html;base64," + Buffer.from(html).toString("base64"), 200);
			await page.shot(path.join(DIR, file));
			await page.close();
			console.log("wrote", path.join("assets/icons", file));
		}
	} finally {
		await chrome.close();
	}
})().catch((e) => {
	console.error(e);
	process.exit(1);
});
