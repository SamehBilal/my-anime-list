/* Theme switch, as on the portfolio: the button cycles system → light → dark, saved in
   localStorage "theme" (the same key the portfolio uses, so on samehbilal.github.io both sites
   keep the same choice). The saved theme is applied before first paint by the inline script in
   <head>; this file wires the button and keeps the browser's theme-color in step. */
(() => {
	"use strict";

	const THEMES = ["system", "light", "dark"];
	const LABEL = { system: "Theme: follows your device", light: "Theme: light", dark: "Theme: dark" };
	const COLOR = { light: "#fff8e6", dark: "#182028" };
	const html = document.documentElement;
	const darkQuery = matchMedia("(prefers-color-scheme: dark)");
	const btn = document.getElementById("theme-toggle");

	const current = () => (THEMES.includes(html.dataset.theme) ? html.dataset.theme : "system");
	const resolved = () => {
		const t = current();
		return t === "system" ? (darkQuery.matches ? "dark" : "light") : t;
	};

	function sync() {
		const t = current();
		if (btn) {
			btn.setAttribute("aria-label", `${LABEL[t]} — change`);
			btn.title = LABEL[t];
		}
		const meta = document.querySelector('meta[name="theme-color"]');
		if (meta) meta.setAttribute("content", COLOR[resolved()]);
	}

	function apply(theme) {
		// the view transition runs `set` a moment later, so the label and bar colour follow it there
		const set = () => {
			html.dataset.theme = theme;
			sync();
		};
		if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
			document.startViewTransition(set);
		} else set();
		try {
			localStorage.setItem("theme", theme);
		} catch {
			/* private mode: the choice lasts for this page only */
		}
	}

	btn?.addEventListener("click", () => apply(THEMES[(THEMES.indexOf(current()) + 1) % THEMES.length]));
	darkQuery.addEventListener("change", sync);
	sync();
})();
