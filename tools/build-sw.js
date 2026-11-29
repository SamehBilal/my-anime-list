/* Rewrites VERSION in sw.js from a hash of every file the service worker precaches, so installed
   copies pick up the change and offer "Update now". Run after changing any of those files:
     node tools/build-sw.js */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.resolve(__dirname, "..");
const SW = path.join(ROOT, "sw.js");

let sw = fs.readFileSync(SW, "utf8");
const list = sw.match(/var PRECACHE = \[([\s\S]*?)\];/);
if (!list) throw new Error("PRECACHE not found in sw.js");
const files = [...list[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).filter((f) => f !== "./");

const hash = crypto.createHash("sha1");
const missing = [];
for (const f of files) {
	const p = path.join(ROOT, f);
	if (!fs.existsSync(p)) { missing.push(f); continue; }
	hash.update(f).update(fs.readFileSync(p));
}
if (missing.length) {
	console.error("Missing files listed in PRECACHE:", missing.join(", "));
	process.exit(1);
}

const version = "wl-" + hash.digest("hex").slice(0, 10);
sw = sw.replace(/var VERSION = "[^"]*";/, `var VERSION = "${version}";`);
fs.writeFileSync(SW, sw);
console.log(`sw.js VERSION = ${version} (${files.length} files)`);
