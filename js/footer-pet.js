/* Footer pet, from the portfolio (assets/js/owl.js + main.js): on each page load the footer shows
   the ASCII orca (3 in 4) or the ASCII owl (1 in 4). orca.js is loaded only when the orca is picked,
   and the owl stays as the fallback if it fails to load.
   Both react to the theme (sleepy in light, awake in dark), to hovering, scrolling and in-page links.
   Plain JS here — the portfolio's owl ran on jQuery. */
(() => {
	"use strict";

	// this file's URL, so orca.js can be loaded from the same folder
	const SRC = document.currentScript ? document.currentScript.src : location.href;

	document.querySelectorAll("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));

	const owl = document.getElementById("owl");
	if (!owl) return;

	const darkQuery = matchMedia("(prefers-color-scheme: dark)");
	// same as orca.js: "system" follows the device
	function currentTheme() {
		const t = document.documentElement.dataset.theme || "system";
		if (t === "dark" || t === "light") return t;
		return darkQuery.matches ? "dark" : "light";
	}

	const pick = Math.random() < 0.75 ? "orca" : "owl";
	if (pick === "orca") {
		owl.style.visibility = "hidden"; // no flash of the owl while orca.js loads
		const swap = () => {
			const orca = document.createElement("span");
			orca.id = "orca";
			orca.className = "ascii orca";
			orca.dataset.len = "34";
			orca.setAttribute("aria-hidden", "true");
			owl.replaceWith(orca);
			const sr = orca.nextElementSibling;
			if (sr && sr.classList.contains("sr-only")) sr.textContent = "Decorative orca animation indicating site activity";
			window.AsciiOrca.mount([orca]);
		};
		if (window.AsciiOrca) return swap();
		const s = document.createElement("script");
		s.src = new URL("orca.js", SRC).href;
		s.onload = swap;
		s.onerror = () => {
			owl.style.visibility = "";
			runOwl();
		};
		document.head.appendChild(s);
		return;
	}
	runOwl();

	function runOwl() {
		const OWL = {
			light: {
				idle: [`,___,\n[-,-]\n/)__)\n-"--"-`],
				nod: [`,___,\n[-,-]\n/)__)\n-"--"-`, `,___,\n[-,-]\n/)__>\n-"--"-`],
			},
			dark: {
				idle: [`,___,\n[o,o]\n/)__)\n~"--"~`, `,___,\n[o,-]\n/)__)\n~"--"~`, `,___,\n[-,o]\n/)__)\n~"--"~`],
				nod: [`,___,\n[o,o]\n/)__)\n~"--"~`, `,___,\n[o,o]\n/)__>\n~"--"~`],
			},
			scroll: [`,___,\n[o,o]\n<(__)\n/)__)\n~"--"~`, `,___,\n[o,o]\n/)__>\n~"--"~`],
			fly: [`,___,\n[o,o]\n/)__>\n~"--"~`, `,___,\n[o,o]\n<(__)\n~"--"~`, `,___,\n[o,o]\n/)__>\n~"--"~`],
		};

		let interval = null;
		let idleTimer = null;

		function play(frames, speed = 1200, once = false) {
			clearInterval(interval);
			let i = 0;
			interval = setInterval(() => {
				owl.textContent = frames[i++];
				if (i >= frames.length) {
					if (once) {
						clearInterval(interval);
						startIdle();
					} else i = 0;
				}
			}, speed);
		}

		const startIdle = () => play(OWL[currentTheme()].idle, 1400);
		const nod = () => play(OWL[currentTheme()].nod, 180, true);

		function flyAway() {
			clearInterval(interval);
			let fi = 0;
			const flap = setInterval(() => (owl.textContent = OWL.fly[fi++ % OWL.fly.length]), 120);
			owl.style.cssText = "transition:transform .8s ease,opacity .6s ease;transform:translateY(-40px) scale(.9);opacity:0";
			setTimeout(() => clearInterval(flap), 700);
		}

		function returnOwl() {
			owl.style.cssText = "transition:none;transform:translateY(0);opacity:0";
			setTimeout(() => {
				owl.style.cssText = "transition:opacity .6s ease;opacity:.85";
				startIdle();
			}, 100);
		}

		const handleRouteChange = () => {
			flyAway();
			setTimeout(returnOwl, 900);
		};

		// theme change → nod, then the new theme's idle
		new MutationObserver(nod).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
		darkQuery.addEventListener("change", nod);

		// hover → wake up
		owl.addEventListener("mouseenter", () => play(OWL.dark.idle, 300));
		owl.addEventListener("mouseleave", startIdle);

		// scroll → curious glance (throttled)
		let lastScroll = 0;
		window.addEventListener(
			"scroll",
			() => {
				const now = Date.now();
				if (now - lastScroll < 1200) return;
				lastScroll = now;
				play(OWL.scroll, 200, true);
			},
			{ passive: true }
		);

		// quiet for a while → back to idle
		["mousemove", "keydown", "scroll"].forEach((evt) =>
			document.addEventListener(
				evt,
				() => {
					clearTimeout(idleTimer);
					idleTimer = setTimeout(startIdle, 6000);
				},
				{ passive: true }
			)
		);

		// in-page links (#watching …) and back/forward → fly away and come back
		document.querySelectorAll('a[href^="#"]').forEach((a) => a.addEventListener("click", handleRouteChange));
		window.addEventListener("hashchange", handleRouteChange);
		document.addEventListener("visibilitychange", () => {
			if (document.hidden) clearInterval(interval);
			else startIdle();
		});

		startIdle();
	}
})();
