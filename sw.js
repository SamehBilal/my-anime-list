/* Service worker: the watch list works offline and installs as an app
   (the same approach as ahmed-khaled-tawfik's sw.js).
   - Pages: network first (3 s), then the saved copy, then the saved home page.
   - The app's own code, styles and icons: network first too (3 s), then the saved copy. (Serving them
     from the cache first meant a new page could run with the previous version's scripts after an
     update — e.g. Play mode without game search.)
   - A new version takes over at once (skipWaiting), so nobody stays on an old worker.
   - Posters and covers (AniList, IMDb, TVmaze): from the cache once seen, so the list shows offline.
   - Fonts: from the cache, refreshed in the background.
   - Searches (AniList, IMDb, TVmaze) are left to the network.
   VERSION is rewritten by tools/build-sw.js — run it after changing any file in PRECACHE. */
"use strict";

var VERSION = "wl-42ce648b21";
var PRECACHE = [
	"./",
	"index.html",
	"404.html",
	"manifest.webmanifest",
	"css/style.css",
	"js/config.js",
	"js/sources.js",
	"js/bookshelf.js",
	"js/app.js",
	"js/pwa.js",
	"js/theme.js",
	"js/footer-pet.js",
	"js/orca.js",
	"assets/data/game-wall.json",
	"assets/data/book-shelf.json",
	"assets/icons/icon.svg",
	"assets/icons/icon-192.png",
	"assets/icons/icon-512.png",
	"assets/icons/maskable-192.png",
	"assets/icons/maskable-512.png",
	"assets/icons/apple-touch-icon.png",
	"assets/icons/favicon-32.png"
];

var SHELL = "wl-shell-" + VERSION;
var RUNTIME = "wl-runtime";
var POSTERS = "wl-posters";
var POSTERS_MAX = 400;

var POSTER_HOSTS = /(^|\.)(anilist\.co|media-amazon\.com|tvmaze\.com|myanimelist\.net|openlibrary\.org|archive\.org|books\.google\.com|googleusercontent\.com)$/;
var FONT_HOSTS = /(^|\.)(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net)$/;

self.addEventListener("install", function (ev) {
	ev.waitUntil(caches.open(SHELL).then(function (c) {
		/* one missing file shouldn't stop the whole install */
		return Promise.all(PRECACHE.map(function (u) {
			return c.add(new Request(u, { cache: "reload" })).catch(function () {});
		}));
	}).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (ev) {
	ev.waitUntil(caches.keys().then(function (keys) {
		return Promise.all(keys.filter(function (k) { return k.indexOf("wl-shell-") === 0 && k !== SHELL; }).map(function (k) { return caches.delete(k); }));
	}).then(function () { return self.clients.claim(); }));
});

self.addEventListener("message", function (ev) {
	if (ev.data === "skipWaiting") self.skipWaiting();
});

function timeout(ms, p) {
	return new Promise(function (resolve, reject) {
		var t = setTimeout(function () { reject(new Error("timeout")); }, ms);
		p.then(function (r) { clearTimeout(t); resolve(r); }, function (e) { clearTimeout(t); reject(e); });
	});
}

function page(req) {
	var net = fetch(req).then(function (res) {
		if (res && res.ok) {
			var copy = res.clone();
			var url = new URL(req.url); url.search = ""; url.hash = "";
			caches.open(RUNTIME).then(function (c) { c.put(url.href, copy); });
		}
		return res;
	});
	return timeout(3000, net).catch(function () {
		return caches.match(req, { ignoreSearch: true }).then(function (hit) {
			return hit || net.catch(function () { return caches.match("index.html"); });
		});
	});
}

/* the app's own files: always the version on the server, so the page and its scripts match;
   the copy saved last (or at install) only when the network is down or takes over 3 s */
function networkFirst(req) {
	var net = fetch(req).then(function (res) {
		if (res && res.ok) {
			var copy = res.clone();
			caches.open(RUNTIME).then(function (c) { c.put(req, copy); });
		}
		return res;
	});
	return timeout(3000, net).catch(function () {
		return caches.open(RUNTIME).then(function (c) { return c.match(req, { ignoreSearch: true }); }).then(function (hit) {
			return hit || caches.match(req, { ignoreSearch: true });
		}).then(function (hit) {
			return hit || net;
		});
	});
}

function staleWhileRevalidate(req, cacheName) {
	return caches.open(cacheName).then(function (c) {
		return c.match(req, { ignoreSearch: req.url.indexOf(self.location.origin) === 0 }).then(function (hit) {
			var net = fetch(req).then(function (res) {
				if (res && (res.ok || res.type === "opaque")) c.put(req, res.clone());
				return res;
			}).catch(function () { return hit; });
			return hit || net;
		});
	});
}

function cacheFirst(req, cacheName, max) {
	return caches.open(cacheName).then(function (c) {
		return c.match(req).then(function (hit) {
			/* a poster first seen by a plain <img> is stored opaque; a CORS request for it (reading the
			   cover's colour) can't use that copy, so fetch a readable one and store that instead */
			if (hit && !(req.mode === "cors" && hit.type === "opaque")) return hit;
			return fetch(req).then(function (res) {
				if (res && (res.ok || res.type === "opaque")) {
					c.put(req, res.clone());
					if (max) c.keys().then(function (keys) { if (keys.length > max) c.delete(keys[0]); });
				}
				return res;
			}).catch(function () { return new Response("", { status: 504 }); });
		});
	});
}

self.addEventListener("fetch", function (ev) {
	var req = ev.request;
	if (req.method !== "GET") return;
	var url = new URL(req.url);
	var same = url.origin === self.location.origin;

	if (req.mode === "navigate" && same) { ev.respondWith(page(req)); return; }
	if (same) { ev.respondWith(networkFirst(req)); return; }
	if (req.destination === "image" && POSTER_HOSTS.test(url.hostname)) { ev.respondWith(cacheFirst(req, POSTERS, POSTERS_MAX)); return; }
	if (FONT_HOSTS.test(url.hostname) && (req.destination === "style" || req.destination === "font")) { ev.respondWith(staleWhileRevalidate(req, RUNTIME)); return; }
	/* everything else (search APIs) goes straight to the network */
});
