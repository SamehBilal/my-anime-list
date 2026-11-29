/* The watch list as an app (after ahmed-khaled-tawfik's assets/js/pwa.js): registers sw.js,
   shows an "Install app" button where the browser offers it (or the steps on iPhone/iPad),
   says when a new version is ready, and when the connection drops or comes back.
   Loaded after app.js, which provides App.toast. */
(() => {
	"use strict";

	const toast = (msg, opts) => window.App?.toast(msg, opts);
	const html = document.documentElement;
	const btn = document.getElementById("install-btn");
	let standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
	const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
	let deferred = null;
	if (standalone) html.classList.add("is-app");

	/* ---------- install ---------- */

	const canOffer = () => !standalone && (deferred || ios);
	const placeButton = () => { if (btn) btn.hidden = !canOffer(); };

	function install() {
		if (deferred) {
			deferred.prompt();
			deferred.userChoice.then(() => { deferred = null; placeButton(); });
		} else if (ios) {
			toast("In Safari, tap Share ⎋, then “Add to Home Screen”.", { ttl: 9000 });
		}
	}

	btn?.addEventListener("click", install);
	window.addEventListener("beforeinstallprompt", (ev) => {
		ev.preventDefault();
		deferred = ev;
		placeButton();
	});
	window.addEventListener("appinstalled", () => {
		deferred = null;
		standalone = true;
		placeButton();
		toast("Watch List is on your home screen now.");
	});
	placeButton();

	/* ---------- connection ---------- */

	window.addEventListener("offline", () => toast("You're offline. Your list still works; search needs the internet.", { ttl: 6000 }));
	window.addEventListener("online", () => toast("Back online."));

	/* ---------- service worker and updates ---------- */

	if (!("serviceWorker" in navigator) || location.protocol === "file:") return;

	/* A new version's worker takes over by itself (sw.js calls skipWaiting). When it replaces an
	   older one, reload once so this page runs the new scripts — straight away, unless a dialog is
	   open (something half-typed), then with a button. Not on the very first install. */
	const hadWorker = !!navigator.serviceWorker.controller;
	let reloaded = false;
	navigator.serviceWorker.addEventListener("controllerchange", () => {
		if (!hadWorker || reloaded) return;
		const reload = () => { reloaded = true; location.reload(); };
		if (!document.querySelector("dialog[open]")) return reload();
		toast("A newer version is ready.", { ttl: 0, action: { label: "Reload", run: reload } });
	});

	window.addEventListener("load", () => {
		navigator.serviceWorker.register("sw.js", { scope: "./" }).then((reg) => {
			// a worker left waiting by an older version of this file: let it take over
			if (reg.waiting && navigator.serviceWorker.controller) reg.waiting.postMessage("skipWaiting");
			// look for a new version when the app comes back to the front
			document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
		}).catch(() => {});
	});
})();
