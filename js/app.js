/* My Watch List — two lists on one page:
   - Watch: anime, series and movies in any language
   - Play:  games on PC, Switch, mobile and PS4
   each on three shelves (Watching|Playing / Finished / Want to Watch|Play). Saved in localStorage. */
(() => {
	"use strict";

	const STORAGE_KEY = "my-anime-list:v1"; // kept from the anime-only version so existing lists carry over
	const MODE_KEY = "my-list:mode";
	const PLATFORM_KEY = "my-list:last-platforms";
	const STATUSES = ["watching", "finished", "planned"];
	const TYPES = ["anime", "series", "movie", "game", "book"];
	const TYPE_LABEL = { anime: "Anime", series: "Series", movie: "Movie", game: "Game", book: "Book" };
	const LANG_LABEL = { ar: "Arabic", en: "English", other: "Other" };

	/* My platforms. `retired`: one I used to have — still there for the games I played on it. */
	const PLATFORMS = [
		{ id: "pc", label: "PC" },
		{ id: "switch", label: "Switch" },
		{ id: "mobile", label: "Mobile" },
		{ id: "ps4", label: "PS4", retired: true },
	];
	const PLATFORM_LABEL = Object.fromEntries(PLATFORMS.map((p) => [p.id, p.label]));

	const MODES = {
		watch: {
			title: "My Watch List",
			eyebrow: "Anime · Series · Movies",
			add: "+ Add a title",
			addHeading: "Add a title",
			status: { watching: "Watching", finished: "Finished", planned: "Want to Watch" },
			filters: [["", "All"], ["anime", "Anime"], ["series", "Series"], ["movie", "Movies"]],
			placeholder: "Title in any language — e.g. Frieren, Paranormal, كيرة والجن",
			empty: "Nothing queued yet — add something!",
		},
		games: {
			title: "My Game List",
			eyebrow: "PC · Switch · Mobile · PS4",
			add: "+ Add a game",
			addHeading: "Add a game",
			status: { watching: "Playing", finished: "Finished", planned: "Want to Play" },
			filters: [["", "All"], ...PLATFORMS.map((p) => [p.id, p.label])],
			placeholder: "Game title — e.g. Hades, Zelda, Clash Royale",
			empty: "No games queued yet — add one!",
		},
		books: {
			title: "My Book List",
			eyebrow: "Arabic · English · any language",
			add: "+ Add a book",
			addHeading: "Add a book",
			status: { watching: "Reading", finished: "Finished", planned: "Want to Read" },
			filters: [["", "All"], ["ar", "Arabic"], ["en", "English"], ["other", "Other"]],
			placeholder: "Book or author, any language — e.g. يوتوبيا, Dune, Mahfouz",
			empty: "No books queued yet — add one!",
		},
	};
	const MODE_OF = (a) => (a.type === "game" ? "games" : a.type === "book" ? "books" : "watch");

	const $ = (sel, root = document) => root.querySelector(sel);
	const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
	const Sources = window.Sources;

	/* ---------------- storage ---------------- */

	function normalise(a) {
		if (!a || !a.title) return null;
		const type = TYPES.includes(a.type) ? a.type : "anime"; // entries from before series & movies were all anime
		return {
			...a,
			id: a.id || uid(),
			type,
			status: STATUSES.includes(a.status) ? a.status : "planned",
			progress: Math.max(0, a.progress || 0),
			platforms: type === "game" ? (Array.isArray(a.platforms) ? a.platforms.filter((p) => PLATFORM_LABEL[p]) : []) : undefined,
		};
	}

	function load() {
		try {
			const raw = localStorage.getItem(STORAGE_KEY);
			const data = raw ? JSON.parse(raw) : [];
			return Array.isArray(data) ? data.map(normalise).filter(Boolean) : [];
		} catch {
			return [];
		}
	}

	function save() {
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
		} catch {
			toast("Couldn't save — browser storage is unavailable");
		}
	}

	const store = {
		get(k) { try { return localStorage.getItem(k); } catch { return null; } },
		set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
	};

	let list = load();
	let filter = "";
	let chipFilter = ""; // a type (Watch) or a platform (Play)
	const params = new URLSearchParams(location.search);
	const MODE_NAMES = ["watch", "games", "books"];
	let mode = MODE_NAMES.includes(params.get("mode")) ? params.get("mode") : MODE_NAMES.includes(store.get(MODE_KEY)) ? store.get(MODE_KEY) : "watch";
	let filler = []; // trending anime & series covers for the wall
	let gameFiller = []; // well-known game covers for the wall in Play mode
	let bookFiller = []; // well-known books for the shelf in Read mode

	/* ---------------- helpers ---------------- */

	function uid() {
		return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
	}

	const isGame = (a) => a.type === "game";
	const isBook = (a) => a.type === "book";
	const isSingle = (a) => a.type === "movie" || !!a.single;
	const inMode = (a) => MODE_OF(a) === mode;
	const M = () => MODES[mode];
	const statusLabel = (status, item) => MODES[item ? MODE_OF(item) : mode].status[status];
	const platformsText = (a) => (a.platforms || []).map((p) => PLATFORM_LABEL[p]).join(" · ");

	function hashColor(str) {
		let h = 0;
		for (const ch of str || "?") h = (h * 31 + ch.codePointAt(0)) % 360;
		return `hsl(${h} 45% 45%)`;
	}

	// Average colour of the poster, used for the card frame (the original pen's --avarage-color).
	function averageColor(src) {
		return new Promise((resolve) => {
			if (!src || src.startsWith("data:")) return resolve(null);
			const img = new Image();
			img.crossOrigin = "anonymous";
			img.onload = () => {
				try {
					const c = document.createElement("canvas");
					c.width = c.height = 16;
					const ctx = c.getContext("2d");
					ctx.drawImage(img, 0, 0, 16, 16);
					const d = ctx.getImageData(0, 0, 16, 16).data;
					let r = 0, g = 0, b = 0;
					for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
					const n = d.length / 4;
					const hex = (v) => Math.round(v / n).toString(16).padStart(2, "0");
					resolve(`#${hex(r)}${hex(g)}${hex(b)}`);
				} catch {
					resolve(null); // the image host doesn't allow reading its pixels
				}
			};
			img.onerror = () => resolve(null);
			img.src = src;
		});
	}

	async function ensureColor(item) {
		if (item.color) return;
		item.color = (await averageColor(item.image)) || hashColor(item.title);
		save();
		const card = $(`article[data-id="${item.id}"]`);
		if (card) card.style.setProperty("--avarage-color", item.color);
	}

	function el(tag, attrs = {}, children = []) {
		const node = document.createElement(tag);
		for (const [k, v] of Object.entries(attrs)) {
			if (v == null || v === false) continue;
			if (k === "class") node.className = v;
			else if (k === "text") node.textContent = v;
			else if (k === "style") node.style.cssText = v;
			else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
			else node.setAttribute(k, v === true ? "" : v);
		}
		for (const c of [].concat(children)) if (c) node.append(c);
		return node;
	}

	/* A drawn cover for titles without a poster (like the works page's mini covers). */
	function placeholder(title, color) {
		const safe = (title || "?").replace(/[<>&'"]/g, "");
		const letter = [...safe.trim()][0] || "?";
		const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 257 364'><rect width='257' height='364' fill='${color || hashColor(title)}'/><rect x='14' y='14' width='229' height='336' fill='none' stroke='white' stroke-opacity='.25' stroke-width='3'/><text x='50%' y='58%' font-size='150' font-family='Arial' font-weight='bold' fill='white' fill-opacity='.55' text-anchor='middle'>${letter}</text></svg>`;
		return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
	}

	/* toast(message, { action: { label, run }, ttl }) — also used by pwa.js */
	let toastTimer;
	function toast(msg, opts = {}) {
		const t = $("#toast");
		$(".toast-msg", t).textContent = msg;
		$$(".toast-action", t).forEach((b) => b.remove());
		if (opts.action) {
			t.append(
				el("button", {
					type: "button",
					class: "toast-action",
					text: opts.action.label,
					onclick: () => {
						t.classList.remove("show");
						opts.action.run();
					},
				})
			);
		}
		t.classList.add("show");
		clearTimeout(toastTimer);
		const ttl = opts.ttl ?? (opts.action ? 10000 : 2800);
		if (ttl) toastTimer = setTimeout(() => t.classList.remove("show"), ttl);
	}

	/* ---------------- platform chips (add + edit dialogs) ---------------- */

	function renderPlatformPick(container, selectedIds) {
		container.replaceChildren(
			...PLATFORMS.map((p) =>
				el("button", {
					type: "button",
					class: `chip${p.retired ? " retired" : ""}`,
					"data-platform": p.id,
					"aria-pressed": String(selectedIds.includes(p.id)),
					title: p.retired ? `${p.label} — one I used to have` : null,
					text: p.label,
					onclick: (e) => {
						const b = e.currentTarget;
						b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
					},
				})
			)
		);
	}

	const pickedPlatforms = (container) => $$(".chip[aria-pressed='true']", container).map((c) => c.dataset.platform);

	function lastPlatforms() {
		try {
			const saved = JSON.parse(store.get(PLATFORM_KEY) || "null");
			if (Array.isArray(saved)) return saved.filter((p) => PLATFORM_LABEL[p]);
		} catch { /* nothing saved */ }
		return ["pc"];
	}

	/* ---------------- shelves ---------------- */

	function cardFor(item) {
		const game = isGame(item);
		const book = isBook(item);
		const single = isSingle(item);
		const total = (book ? item.pages : item.episodes) || 0;
		const progress = item.progress || 0;

		const meta = [];
		if (book && item.status === "watching") {
			// pages read
			const pct = total ? Math.min(100, (progress / total) * 100) : 0;
			meta.push(
				el("div", { class: "card-meta" }, [
					el("div", { class: "progress" }, el("span", { style: `width:${pct}%` })),
					el("span", { text: `${progress}/${total || "?"} p` }),
				])
			);
		} else if (book) {
			const bits = [item.author, item.year, total ? `${total} p` : null].filter(Boolean);
			meta.push(el("div", { class: "card-meta", text: bits.join(" · ") || "Book", dir: "auto" }));
		} else if (game) {
			const bits = [platformsText(item), item.year, item.hours ? `${item.hours} h` : null].filter(Boolean);
			meta.push(el("div", { class: "card-meta", text: bits.join(" · ") || "Game" }));
		} else if (item.status === "watching" && !single) {
			const pct = total ? Math.min(100, (progress / total) * 100) : 0;
			meta.push(
				el("div", { class: "card-meta" }, [
					el("div", { class: "progress" }, el("span", { style: `width:${pct}%` })),
					el("span", { text: `${progress}/${total || "?"}` }),
				])
			);
		} else {
			const bits = [TYPE_LABEL[item.type], item.year, !single && total ? `${total} eps` : null].filter(Boolean);
			meta.push(el("div", { class: "card-meta", text: bits.join(" · ") }));
		}

		let quick = null;
		if (item.status === "watching") {
			const finishes = game || book || single;
			quick = el("button", {
				class: "quick",
				type: "button",
				"aria-label": finishes ? `Mark ${item.title} as finished` : `Watched one more episode of ${item.title}`,
				text: game || book ? "✓ Finished" : single ? "✓ Watched" : "+1 ep",
				onclick: (e) => {
					e.stopPropagation();
					finishes ? markFinished(item.id) : bumpEpisode(item.id);
				},
			});
		}

		return el(
			"article",
			{
				"data-id": item.id,
				"data-type": item.type,
				tabindex: "0",
				role: "button",
				"aria-label": `${item.title} — ${TYPE_LABEL[item.type]}, ${statusLabel(item.status, item)}. Open details`,
				style: item.color ? `--avarage-color:${item.color}` : null,
				onclick: () => openEdit(item.id),
				onkeydown: (e) => {
					if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
						e.preventDefault();
						openEdit(item.id);
					}
				},
			},
			[
				el("figure", {}, [
					el("img", {
						src: item.image || placeholder(item.title, item.color),
						alt: "",
						loading: "lazy",
						onerror: (e) => (e.currentTarget.src = placeholder(item.title, item.color)),
					}),
					item.score ? el("span", { class: "badge", text: `★ ${item.score}` }) : null,
					quick,
					el("figcaption", { text: item.title, title: item.title, dir: "auto" }),
				]),
				...meta,
			]
		);
	}

	function matchesChip(item) {
		if (!chipFilter) return true;
		if (mode === "games") return (item.platforms || []).includes(chipFilter);
		if (mode === "books") return (item.lang || "en") === chipFilter;
		return item.type === chipFilter;
	}

	function visible(item) {
		if (!matchesChip(item)) return false;
		const q = filter.trim().toLowerCase();
		return !q || [item.title, item.notes, item.author].some((t) => (t || "").toLowerCase().includes(q));
	}

	function render() {
		const filtering = !!(filter.trim() || chipFilter);
		const mine = list.filter(inMode);
		for (const status of STATUSES) {
			const section = $(`main section[data-status="${status}"]`);
			$$("article, .empty", section).forEach((n) => n.remove());
			$(".label", section).textContent = M().status[status];

			const items = mine.filter((a) => a.status === status).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
			const shown = items.filter(visible);
			$(".count", section).textContent = filtering ? `(${shown.length} of ${items.length})` : `(${items.length})`;

			if (!shown.length) {
				section.append(
					el("div", {
						class: "empty",
						text: filtering ? "No matches" : status === "planned" ? M().empty : "Nothing here yet",
					})
				);
			}
			for (const item of shown) {
				section.append(cardFor(item));
				if (!item.color) ensureColor(item);
			}
		}
		renderStats();
		renderHeader();
	}

	/* the wall of covers for Watch and Play, the 3D shelf for Read */
	function renderHeader() {
		const books = mode === "books";
		$(".mosaic").hidden = books;
		$("#bookshelf").hidden = !books;
		document.querySelector(".masthead").classList.toggle("is-books", books);
		if (books) renderBookShelf();
		else renderMosaic();
	}

	function renderBookShelf() {
		const mine = list
			.filter(isBook)
			.sort((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || (b.updatedAt || 0) - (a.updatedAt || 0))
			.map((a) => ({
				id: a.id, title: a.title, author: a.author, year: a.year, image: a.image, color: a.color, status: a.status,
				pages: a.pages, lang: a.lang, olKey: a.olKey, notes: a.notes,
			}));
		const have = new Set(mine.map((b) => b.title.toLowerCase()));
		// fill to at least a dozen spines with suggestions, so the shelf always loops
		const extra = bookFiller.filter((b) => !have.has(b.title.toLowerCase())).slice(0, Math.max(0, 14 - mine.length) + 4);
		window.BookShelf?.render($("#bookshelf"), mine.concat(extra), {
			statusLabel: (st) => MODES.books.status[st],
			describe: (b) => Sources.bookDescription(b),
			onEdit: (b) => openEdit(b.id),
			onAdd: (b) => openAdd(b.title + (b.author ? " " + b.author : "")),
			onOpen: (b) => (b.id ? openEdit(b.id) : openAdd(b.title + (b.author ? " " + b.author : ""))),
		});
	}

	function renderStats() {
		const mine = list.filter(inMode);
		const count = (s) => mine.filter((a) => a.status === s).length;
		const s = M().status;
		let second;
		if (mode === "books") {
			const pages = mine.reduce((sum, a) => sum + (a.status === "finished" ? a.pages || a.progress || 0 : a.progress || 0), 0);
			const langs = new Set(mine.map((a) => a.lang || "en")).size;
			second = `<b>${pages}</b> pages read in <b>${langs}</b> ${langs === 1 ? "language" : "languages"}`;
		} else if (mode === "games") {
			const hours = mine.reduce((sum, a) => sum + (a.hours || 0), 0);
			second = `<b>${Math.round(hours)}</b> hours played on <b>${new Set(mine.flatMap((a) => a.platforms || [])).size}</b> platforms`;
		} else {
			const eps = mine.reduce((sum, a) => {
				if (isSingle(a)) return sum;
				return sum + (a.status === "finished" ? a.episodes || a.progress || 0 : a.progress || 0);
			}, 0);
			const films = mine.filter((a) => isSingle(a) && a.status === "finished").length;
			second = `<b>${eps}</b> episodes and <b>${films}</b> ${films === 1 ? "movie" : "movies"} seen`;
		}
		$("#stats").innerHTML =
			`<b>${count("watching")}</b> ${s.watching.toLowerCase()} · <b>${count("finished")}</b> finished · ` +
			`<b>${count("planned")}</b> ${mode === "games" ? "to play" : mode === "books" ? "to read" : "to watch"}<br>${second}`;

		for (const chip of $$("#type-filter .chip")) {
			const key = chip.dataset.filter;
			$("span", chip).textContent = !key
				? mine.length
				: mode === "games"
				? mine.filter((a) => (a.platforms || []).includes(key)).length
				: mode === "books"
				? mine.filter((a) => (a.lang || "en") === key).length
				: mine.filter((a) => a.type === key).length;
		}
	}

	/* ---------------- Watch / Play ---------------- */

	function renderFilterChips() {
		const box = $("#type-filter");
		box.replaceChildren(
			...M().filters.map(([key, label]) => {
				const p = PLATFORMS.find((x) => x.id === key);
				return el(
					"button",
					{
						type: "button",
						class: `chip${p?.retired ? " retired" : ""}`,
						"data-filter": key,
						"aria-pressed": String(key === chipFilter),
						title: p?.retired ? `${label} — one I used to have` : null,
					},
					[document.createTextNode(`${label} `), el("span")]
				);
			})
		);
	}

	function setMode(next, { quiet } = {}) {
		mode = next;
		store.set(MODE_KEY, mode);
		chipFilter = "";
		document.documentElement.dataset.mode = mode;
		$$(".mode-switch button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
		$("#page-title").textContent = M().title;
		$("#eyebrow").textContent = M().eyebrow;
		$("#add-btn").textContent = M().add;
		document.title = M().title;
		$(".mosaic").setAttribute("aria-label", mode === "games" ? "Covers from my games" : "Covers from my list");
		$("#search").placeholder = mode === "books" ? "Filter by title, author or notes…" : "Filter my list…";
		renderFilterChips();
		mosaicKey = null;
		render();
		if (mode === "games" && !gameFiller.length) loadGameFiller();
		if (mode === "books" && !bookFiller.length) loadBookFiller();
		if (!quiet) history.replaceState(null, "", `?mode=${mode}${location.hash}`);
	}

	$(".mode-switch").addEventListener("click", (e) => {
		const b = e.target.closest("button[data-mode]");
		if (b && b.dataset.mode !== mode) setMode(b.dataset.mode);
	});

	/* ---------------- the wall of covers ----------------
	   Same rules as the Works page: with 2k+1 grid columns a row holds k covers, so the wall is
	   filled to whole rows (about one screen tall), my titles first, then trending ones; a resize
	   that changes k or the number of rows redraws it. Tiles from my list open their details,
	   trending tiles open "Add" with that title searched. */

	let mosaicKey = null;
	function mosaicShape() {
		const ul = $("#mosaic");
		const cols = getComputedStyle(ul).gridTemplateColumns.split(" ").length;
		const k = Math.max(1, (cols - 1) / 2);
		const colW = ul.clientWidth / cols || 100;
		const maxH = parseFloat(getComputedStyle(ul.parentNode).maxHeight) || 700;
		// rows step down by one column width (tiles are two columns tall and overlap by half)
		const rows = Math.ceil(maxH / colW) + 1;
		return { k, rows };
	}

	function renderMosaic(force) {
		const ul = $("#mosaic");
		if (!ul) return;
		const { k, rows } = mosaicShape();
		const mine = list
			.filter(inMode)
			.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
			.map((a) => ({ id: a.id, title: a.title, image: a.image, color: a.color }));
		const have = new Set(mine.map((m) => m.image).filter(Boolean));
		const extra = mode === "games" ? gameFiller : filler;
		const pool = mine.concat(extra.filter((f) => !have.has(f.image)));
		const want = Math.max(rows * k, Math.ceil(mine.length / k) * k);

		const key = [mode, k, rows, pool.map((p) => p.id || p.image).join("|")].join("#");
		if (!force && key === mosaicKey) return;
		mosaicKey = key;
		ul.dataset.k = k;

		const frag = document.createDocumentFragment();
		for (let i = 0; i < want; i++) {
			const it = pool.length ? pool[i % pool.length] : null;
			const li = el("li");
			if (it) {
				li.append(
					el(
						"button",
						{
							type: "button",
							class: "tile",
							tabindex: "-1",
							title: it.id ? it.title : `${it.title} — add to my list`,
							onclick: () => (it.id ? openEdit(it.id) : openAdd(it.title)),
						},
						el("img", {
							src: it.image || placeholder(it.title, it.color),
							alt: "",
							loading: i < k * 4 ? "eager" : "lazy",
							decoding: "async",
							onerror: (e) => (e.currentTarget.src = placeholder(it.title, it.color)),
						})
					)
				);
			}
			frag.append(li);
		}
		ul.replaceChildren(frag);
	}

	let resizeTimer;
	window.addEventListener("resize", () => {
		clearTimeout(resizeTimer);
		resizeTimer = setTimeout(() => renderMosaic(), 200);
	});

	async function loadFiller() {
		try {
			filler = await Sources.trending();
			if (mode === "watch") renderMosaic();
		} catch {
			/* offline: the diamonds still draw, with my covers only */
		}
	}

	async function loadBookFiller() {
		try {
			const shelf = await Sources.bookShelf();
			// spine colours from the covers (Open Library lets pages read cover pixels); at most ~2 s
			await Promise.race([
				Promise.all(shelf.map(async (b) => { b.color = b.color || (await averageColor(b.image)); })),
				new Promise((r) => setTimeout(r, 2000)),
			]);
			bookFiller = shelf;
			if (mode === "books") renderBookShelf();
		} catch {
			/* offline before the shelf was ever saved: my own books only */
		}
	}

	async function loadGameFiller() {
		try {
			gameFiller = await Sources.gameWall();
			if (mode === "games") renderMosaic();
		} catch {
			/* offline */
		}
	}

	/* ---------------- actions ---------------- */

	const find = (id) => list.find((a) => a.id === id);

	function touch(item) {
		item.updatedAt = Date.now();
		save();
		render();
	}

	function bumpEpisode(id) {
		const item = find(id);
		if (!item) return;
		item.progress = (item.progress || 0) + 1;
		if (item.episodes && item.progress >= item.episodes) {
			item.progress = item.episodes;
			item.status = "finished";
			toast(`🎉 Finished ${item.title}!`);
		} else {
			toast(`${item.title}: episode ${item.progress}${item.episodes ? ` of ${item.episodes}` : ""}`);
		}
		touch(item);
	}

	function markFinished(id) {
		const item = find(id);
		if (!item) return;
		item.status = "finished";
		if (isBook(item)) item.progress = item.pages || item.progress || 0;
		else if (!isGame(item)) item.progress = item.episodes || 1;
		toast(isGame(item) ? `🏆 Finished ${item.title}` : isBook(item) ? `📖 Finished ${item.title}` : `🎬 Watched ${item.title}`);
		touch(item);
	}

	function sameTitle(a, b) {
		return (
			(b.anilistId && a.anilistId === b.anilistId) ||
			(b.imdbId && a.imdbId === b.imdbId) ||
			(b.olKey && a.olKey === b.olKey) ||
			(b.gbId && a.gbId === b.gbId)
		);
	}

	function addTitle(data, status) {
		const existing = list.find((a) => sameTitle(a, data));
		if (existing) {
			toast(`${existing.title} is already in ${statusLabel(existing.status, existing)}`);
			return;
		}
		const game = data.type === "game";
		const book = data.type === "book";
		const item = normalise({
			id: uid(),
			type: data.type,
			single: data.single || undefined,
			anilistId: data.anilistId || null,
			malId: data.malId || null,
			imdbId: data.imdbId || null,
			tvmazeId: data.tvmazeId || undefined,
			title: data.title,
			year: data.year || null,
			image: data.image || "",
			episodes: game || book ? null : data.episodes || null,
			progress: book ? (status === "finished" ? data.pages || 0 : 0) : !game && status === "finished" ? data.episodes || (data.single ? 1 : 0) : 0,
			platforms: game ? data.platforms || [] : undefined,
			hours: game ? null : undefined,
			// books
			olKey: data.olKey || undefined,
			gbId: data.gbId || undefined,
			author: book ? data.author || "" : undefined,
			pages: book ? data.pages || null : undefined,
			lang: book ? data.lang || (/[\u0600-\u06FF]/.test(data.title) ? "ar" : "en") : undefined,
			status,
			score: null,
			notes: "",
			color: data.color || null,
			addedAt: Date.now(),
			updatedAt: Date.now(),
		});
		list.push(item);
		save();
		if (inMode(item)) render();
		else setMode(MODE_OF(item)); // added from another list's manual form: show it
		toast(`Added ${item.title} to ${statusLabel(status, item)}`);
		$(`#${status}`).scrollIntoView({ behavior: "smooth", block: "start" });

		// a series from IMDb: ask TVmaze how many episodes it has
		if (item.type === "series" && item.imdbId && !item.episodes) fillSeries(item.id);
	}

	async function fillSeries(id) {
		const item = find(id);
		if (!item?.imdbId) return;
		try {
			const info = await Sources.seriesDetails(item.imdbId);
			const fresh = find(id); // it may have changed while we waited
			if (!fresh) return;
			fresh.tvmazeId = info.tvmazeId;
			if (info.episodes && !fresh.episodes) {
				fresh.episodes = info.episodes;
				if (fresh.status === "finished") fresh.progress = info.episodes;
			}
			if (!fresh.image && info.image) fresh.image = info.image;
			save();
			render();
		} catch {
			/* not on TVmaze: the episode total can be typed in the details */
		}
	}

	/* ---------------- add dialog ---------------- */

	const addDialog = $("#add-dialog");
	const addConfirm = $("#add-confirm");
	let activeTab = "search";
	let searchKind = "";
	let selected = null;
	let searchTimer;
	let searchSeq = 0;

	function setTab(tab) {
		activeTab = tab;
		$$(".tab", addDialog).forEach((t) => {
			const on = t.dataset.tab === tab;
			t.classList.toggle("is-active", on);
			t.setAttribute("aria-selected", on);
		});
		$$(".tab-panel", addDialog).forEach((p) => (p.hidden = p.dataset.panel !== tab));
		syncAddFields();
		updateAddButton();
		(tab === "search" ? $("#search-query") : $("#manual-title")).focus();
	}

	// which type the dialog is about to add: games in Play mode, books in Read mode, else what's picked
	const addingType = () =>
		activeTab === "manual" ? $("#manual-type").value : mode === "games" ? "game" : mode === "books" ? "book" : selected?.type || "";

	function syncAddFields() {
		const type = addingType();
		const manual = $("#manual-type").value;
		$("#add-platform-field").hidden = type !== "game";
		$("#manual-episodes-field").hidden = ["movie", "game"].includes(manual);
		$("#manual-episodes-label").textContent = manual === "book" ? "Pages" : "Total episodes";
		$("#manual-author-field").hidden = manual !== "book";
		// status names follow the list being added to
		const labels = MODES[type === "game" ? "games" : type === "book" ? "books" : "watch"].status;
		$$("#add-status option").forEach((o) => (o.textContent = labels[o.value]));
	}

	function updateAddButton() {
		addConfirm.disabled = activeTab === "search" ? !selected : !$("#manual-title").value.trim();
	}

	function setPressed(group, attr, value) {
		$$(`.chip`, group).forEach((c) => c.setAttribute("aria-pressed", String(c.dataset[attr] === value)));
	}

	function openAdd(query = "") {
		$("#add-form").reset();
		selected = null;
		$("#search-results").innerHTML = "";
		$("#search-status").textContent = "Type at least 2 letters to search.";
		$("#add-heading").textContent = M().addHeading;
		$("#search-query").placeholder = M().placeholder;
		$("#search-kind").hidden = mode !== "watch";
		if (mode === "games") {
			$("#manual-type").value = "game";
		} else if (mode === "books") {
			$("#manual-type").value = "book";
		} else if (chipFilter) {
			searchKind = chipFilter;
			setPressed($("#search-kind"), "kind", searchKind);
		}
		renderPlatformPick($("#add-platforms"), mode === "games" && chipFilter ? [chipFilter] : lastPlatforms());
		if (!addDialog.open) addDialog.showModal();
		setTab("search");
		if (query) {
			$("#search-query").value = query;
			runSearch(query);
		}
	}

	function resultButton(item, results) {
		const owned = list.find((x) => sameTitle(x, item));
		const details = item.details.filter(Boolean).join(" · ");
		const btn = el(
			"button",
			{
				type: "button",
				class: "result",
				"aria-pressed": "false",
				disabled: owned ? true : null,
				onclick: () => {
					$$(".result", results).forEach((r) => r.setAttribute("aria-pressed", "false"));
					btn.setAttribute("aria-pressed", "true");
					selected = item;
					syncAddFields();
					updateAddButton();
				},
				ondblclick: () => {
					selected = item;
					addConfirm.click();
				},
			},
			[
				el("img", { src: item.image || placeholder(item.title, item.color), alt: "", loading: "lazy" }),
				el("span", {}, [
					el("span", { class: `kind kind-${item.type}`, text: TYPE_LABEL[item.type] }),
					el("strong", { text: item.title, dir: "auto" }),
					el("small", { text: owned ? `Already in ${statusLabel(owned.status, owned)}` : details, dir: "auto" }),
				]),
			]
		);
		return btn;
	}

	async function runSearch(q) {
		const seq = ++searchSeq;
		const status = $("#search-status");
		const results = $("#search-results");
		selected = null;
		updateAddButton();

		if (q.length < 2) {
			results.innerHTML = "";
			status.textContent = "Type at least 2 letters to search.";
			return;
		}
		status.textContent = "Searching…";
		try {
			const data = await Sources.search(q, mode === "games" ? "game" : mode === "books" ? "book" : searchKind);
			if (seq !== searchSeq) return;
			results.innerHTML = "";
			status.textContent = data.length
				? "Pick one (double-click to add straight away):"
				: "No results. Try the original or English title, or add it manually.";
			for (const item of data) results.append(el("li", {}, resultButton(item, results)));
		} catch (err) {
			if (seq !== searchSeq) return;
			status.textContent =
				err.status === "no-proxy"
					? "Movie and game search needs the IMDb proxy, which isn't set up on this site yet (see README → IMDb proxy). You can still add it manually."
					: err.status === 429
					? "Too many searches — wait a few seconds and try again."
					: navigator.onLine
					? "Search is unavailable right now. You can still add it manually."
					: "You're offline. You can still add it manually.";
		}
	}

	$("#add-btn").addEventListener("click", () => openAdd());
	$$(".tab", addDialog).forEach((t) => t.addEventListener("click", () => setTab(t.dataset.tab)));
	$("#search-kind").addEventListener("click", (e) => {
		const chip = e.target.closest(".chip");
		if (!chip) return;
		searchKind = chip.dataset.kind;
		setPressed($("#search-kind"), "kind", searchKind);
		const q = $("#search-query").value.trim();
		if (q) runSearch(q);
		$("#search-query").focus();
	});
	$("#search-query").addEventListener("input", (e) => {
		clearTimeout(searchTimer);
		const q = e.target.value.trim();
		searchTimer = setTimeout(() => runSearch(q), 450);
	});
	$("#search-query").addEventListener("keydown", (e) => {
		if (e.key === "Enter") e.preventDefault();
	});
	$("#manual-title").addEventListener("input", updateAddButton);
	$("#manual-type").addEventListener("change", syncAddFields);

	// "submit" fires at once when Add is pressed (the dialog's "close" event comes later, and is
	// skipped altogether if the dialog is reopened quickly), so act on it here.
	$("#add-form").addEventListener("submit", (e) => {
		if (e.submitter?.value !== "add") return;
		const status = $("#add-status").value;
		const platforms = pickedPlatforms($("#add-platforms"));
		if (activeTab === "search" && selected) {
			if (selected.type === "game") store.set(PLATFORM_KEY, JSON.stringify(platforms));
			addTitle(selected.type === "game" ? { ...selected, platforms } : selected, status);
		} else if (activeTab === "manual") {
			const title = $("#manual-title").value.trim();
			if (!title) return;
			const type = $("#manual-type").value;
			if (type === "game") store.set(PLATFORM_KEY, JSON.stringify(platforms));
			addTitle(
				{
					type,
					single: type === "movie",
					title,
					image: $("#manual-image").value.trim(),
					episodes: ["movie", "game", "book"].includes(type) ? null : parseInt($("#manual-episodes").value, 10) || null,
					pages: type === "book" ? parseInt($("#manual-episodes").value, 10) || null : undefined,
					author: type === "book" ? $("#manual-author").value.trim() : undefined,
					platforms: type === "game" ? platforms : undefined,
				},
				status
			);
		}
	});

	/* ---------------- edit dialog ---------------- */

	const editDialog = $("#edit-dialog");
	let editingId = null;

	function syncEditFields() {
		const item = find(editingId);
		const type = $("#edit-type").value;
		const game = type === "game";
		const book = type === "book";
		$("#edit-episodes-field").hidden = game || type === "movie" || (type === "anime" && item?.single);
		$("#edit-episodes-label").textContent = book ? "Pages read" : "Episodes watched";
		$("#edit-total").setAttribute("aria-label", book ? "Total pages" : "Total episodes");
		$("#edit-platform-field").hidden = !game;
		$("#edit-hours-field").hidden = !game;
		const labels = MODES[game ? "games" : book ? "books" : "watch"].status;
		$$("#edit-status option").forEach((o) => (o.textContent = labels[o.value]));
	}

	function openEdit(id) {
		const a = find(id);
		if (!a) return;
		editingId = id;
		$("#edit-kind").textContent = [TYPE_LABEL[a.type], a.year, isBook(a) ? a.author : null, isBook(a) ? LANG_LABEL[a.lang] : null]
			.filter(Boolean)
			.join(" · ");
		$("#edit-title").textContent = a.title;
		$("#edit-cover").src = a.image || placeholder(a.title, a.color);
		$("#edit-status").value = a.status;
		$("#edit-type").value = a.type;
		$("#edit-progress").value = a.progress || 0;
		$("#edit-total").value = (isBook(a) ? a.pages : a.episodes) || "";
		$("#edit-hours").value = a.hours ?? "";
		$("#edit-score").value = a.score || "";
		$("#edit-notes").value = a.notes || "";
		renderPlatformPick($("#edit-platforms"), a.platforms || []);
		syncEditFields();

		const link = $("#ext-link");
		const target = a.malId
			? [`https://myanimelist.net/anime/${a.malId}`, "MyAnimeList ↗"]
			: a.anilistId
			? [`https://anilist.co/anime/${a.anilistId}`, "AniList ↗"]
			: a.imdbId
			? [`https://www.imdb.com/title/${a.imdbId}/`, "IMDb ↗"]
			: a.olKey
			? [`https://openlibrary.org${a.olKey}`, "Open Library ↗"]
			: a.gbId
			? [`https://books.google.com/books?id=${encodeURIComponent(a.gbId)}`, "Google Books ↗"]
			: null;
		link.hidden = !target;
		if (target) [link.href, link.textContent] = target;
		editDialog.showModal();
	}

	$("#edit-type").addEventListener("change", syncEditFields);

	$$("[data-step]", editDialog).forEach((b) =>
		b.addEventListener("click", () => {
			const input = $("#edit-progress");
			const total = parseInt($("#edit-total").value, 10) || 0;
			const step = Number(b.dataset.step) * ($("#edit-type").value === "book" ? 10 : 1);
			let v = (parseInt(input.value, 10) || 0) + step;
			v = Math.max(0, total ? Math.min(total, v) : v);
			input.value = v;
		})
	);

	$("#delete-btn").addEventListener("click", () => {
		const a = find(editingId);
		if (!a) return;
		if (!confirm(`Remove "${a.title}" from your list?`)) return;
		list = list.filter((x) => x.id !== editingId);
		save();
		editDialog.close("deleted");
		render();
		toast(`Removed ${a.title}`);
	});

	$("#edit-form").addEventListener("submit", (e) => {
		if (e.submitter?.value !== "save") return;
		const a = find(editingId);
		if (!a) return;
		const prevStatus = a.status;
		const prevType = a.type;
		a.status = $("#edit-status").value;
		a.type = $("#edit-type").value;
		if (a.type === "movie") a.single = true;
		else if (a.type === "series" || a.type === "game" || a.type === "book") delete a.single;

		if (isBook(a)) {
			delete a.platforms;
			delete a.hours;
			a.pages = parseInt($("#edit-total").value, 10) || null;
			let progress = Math.max(0, parseInt($("#edit-progress").value, 10) || 0);
			if (a.pages) progress = Math.min(a.pages, progress);
			if (a.status === "finished" && prevStatus !== "finished" && a.pages) progress = a.pages;
			a.progress = progress;
			a.lang = a.lang || (/[\u0600-\u06FF]/.test(a.title) ? "ar" : "en");
		} else if (isGame(a)) {
			a.platforms = pickedPlatforms($("#edit-platforms"));
			const h = parseFloat($("#edit-hours").value);
			a.hours = Number.isFinite(h) && h > 0 ? h : null;
		} else {
			delete a.platforms;
			delete a.hours;
			if (isSingle(a)) {
				a.progress = a.status === "finished" ? a.episodes || 1 : 0;
			} else {
				a.episodes = parseInt($("#edit-total").value, 10) || null;
				let progress = Math.max(0, parseInt($("#edit-progress").value, 10) || 0);
				if (a.episodes) progress = Math.min(a.episodes, progress);
				if (a.status === "finished" && prevStatus !== "finished" && a.episodes) progress = a.episodes;
				a.progress = progress;
			}
		}
		a.score = parseInt($("#edit-score").value, 10) || null;
		a.notes = $("#edit-notes").value.trim();
		touch(a);
		const prevMode = MODE_OF({ type: prevType });
		if (prevMode !== MODE_OF(a)) toast(`Moved ${a.title} to ${MODES[MODE_OF(a)].title}`);
		else toast(prevStatus !== a.status ? `Moved ${a.title} to ${statusLabel(a.status, a)}` : `Saved ${a.title}`);
	});

	/* ---------------- filters, export, import ---------------- */

	$("#search").addEventListener("input", (e) => {
		filter = e.target.value;
		render();
	});

	$("#type-filter").addEventListener("click", (e) => {
		const chip = e.target.closest(".chip");
		if (!chip) return;
		chipFilter = chip.dataset.filter;
		setPressed($("#type-filter"), "filter", chipFilter);
		render();
	});

	$("#export-btn").addEventListener("click", () => {
		const blob = new Blob([JSON.stringify(list, null, 2)], { type: "application/json" });
		const a = el("a", {
			href: URL.createObjectURL(blob),
			download: `my-watch-list-${new Date().toISOString().slice(0, 10)}.json`,
		});
		document.body.append(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
	});

	$("#import-input").addEventListener("change", async (e) => {
		const file = e.target.files[0];
		e.target.value = "";
		if (!file) return;
		try {
			const data = JSON.parse(await file.text());
			if (!Array.isArray(data)) throw new Error("not a list");
			const valid = data.map(normalise).filter(Boolean);
			if (!confirm(`Replace your current list (${list.length} titles and games) with ${valid.length} from the backup?`)) return;
			list = valid;
			save();
			render();
			toast(`Imported ${list.length} titles and games`);
		} catch {
			toast("That file isn't a valid backup");
		}
	});

	// Keep open tabs in step
	window.addEventListener("storage", (e) => {
		if (e.key === STORAGE_KEY) {
			list = load();
			render();
		}
	});

	window.App = { toast };

	setMode(mode, { quiet: true });
	loadFiller();

	// Home-screen shortcut "Add a title" opens with ?add
	if (params.has("add")) openAdd(params.get("add") || "");
})();
