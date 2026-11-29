/* My Watch List — anime, series and movies in any language, on three shelves:
   Watching / Finished / Want to Watch. Saved in localStorage on this device. */
(() => {
	"use strict";

	const STORAGE_KEY = "my-anime-list:v1"; // kept from the anime-only version so existing lists carry over
	const STATUSES = ["watching", "finished", "planned"];
	const STATUS_LABEL = { watching: "Watching", finished: "Finished", planned: "Want to Watch" };
	const TYPES = ["anime", "series", "movie"];
	const TYPE_LABEL = { anime: "Anime", series: "Series", movie: "Movie" };

	const $ = (sel, root = document) => root.querySelector(sel);
	const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
	const Sources = window.Sources;

	/* ---------------- storage ---------------- */

	function normalise(a) {
		if (!a || !a.title) return null;
		return {
			...a,
			id: a.id || uid(),
			type: TYPES.includes(a.type) ? a.type : "anime", // entries from before series & movies were all anime
			status: STATUSES.includes(a.status) ? a.status : "planned",
			progress: Math.max(0, a.progress || 0),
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

	let list = load();
	let filter = "";
	let typeFilter = "";
	let filler = []; // trending covers that decorate the wall until the list fills it

	/* ---------------- helpers ---------------- */

	function uid() {
		return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
	}

	const isSingle = (a) => a.type === "movie" || !!a.single;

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

	/* ---------------- shelves ---------------- */

	function cardFor(item) {
		const single = isSingle(item);
		const total = item.episodes || 0;
		const progress = item.progress || 0;

		const meta = [];
		if (item.status === "watching" && !single) {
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
			quick = single
				? el("button", {
						class: "quick",
						type: "button",
						"aria-label": `Mark ${item.title} as watched`,
						text: "✓ Watched",
						onclick: (e) => {
							e.stopPropagation();
							markWatched(item.id);
						},
				  })
				: el("button", {
						class: "quick",
						type: "button",
						"aria-label": `Watched one more episode of ${item.title}`,
						text: "+1 ep",
						onclick: (e) => {
							e.stopPropagation();
							bumpEpisode(item.id);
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
				"aria-label": `${item.title} — ${TYPE_LABEL[item.type]}, ${STATUS_LABEL[item.status]}. Open details`,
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

	function visible(item) {
		if (typeFilter && item.type !== typeFilter) return false;
		const q = filter.trim().toLowerCase();
		return !q || item.title.toLowerCase().includes(q) || (item.notes || "").toLowerCase().includes(q);
	}

	function render() {
		const filtering = !!(filter.trim() || typeFilter);
		for (const status of STATUSES) {
			const section = $(`main section[data-status="${status}"]`);
			$$("article, .empty", section).forEach((n) => n.remove());

			const items = list.filter((a) => a.status === status).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
			const shown = items.filter(visible);
			$(".count", section).textContent = filtering ? `(${shown.length} of ${items.length})` : `(${items.length})`;

			if (!shown.length) {
				section.append(
					el("div", {
						class: "empty",
						text: filtering ? "No matches" : status === "planned" ? "Nothing queued yet — add something!" : "Nothing here yet",
					})
				);
			}
			for (const item of shown) {
				section.append(cardFor(item));
				if (!item.color) ensureColor(item);
			}
		}
		renderStats();
		renderMosaic();
	}

	function renderStats() {
		const count = (s) => list.filter((a) => a.status === s).length;
		const eps = list.reduce((sum, a) => {
			if (isSingle(a)) return sum;
			return sum + (a.status === "finished" ? a.episodes || a.progress || 0 : a.progress || 0);
		}, 0);
		const films = list.filter((a) => isSingle(a) && a.status === "finished").length;
		$("#stats").innerHTML =
			`<b>${count("watching")}</b> watching · <b>${count("finished")}</b> finished · <b>${count("planned")}</b> to watch` +
			`<br><b>${eps}</b> episodes and <b>${films}</b> ${films === 1 ? "movie" : "movies"} seen`;

		for (const chip of $$("#type-filter .chip")) {
			const t = chip.dataset.type;
			$("span", chip).textContent = t ? list.filter((a) => a.type === t).length : list.length;
		}
	}

	/* ---------------- the wall of covers ----------------
	   Same rules as the Works page: with 2k+1 grid columns a row holds k covers, so the wall is
	   filled to whole rows (about one screen tall), my titles first, then trending ones; a resize
	   that changes k or the number of rows redraws it. Tiles from my list open their details,
	   trending tiles open "Add a title" with that title searched. */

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
			.slice()
			.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
			.map((a) => ({ id: a.id, title: a.title, image: a.image, color: a.color }));
		const have = new Set(mine.map((m) => m.image).filter(Boolean));
		const pool = mine.concat(filler.filter((f) => !have.has(f.image)));
		const want = Math.max(rows * k, Math.ceil(mine.length / k) * k);

		const key = [k, rows, pool.map((p) => p.id || p.image).join("|")].join("#");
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
			renderMosaic();
		} catch {
			/* offline: the diamonds still draw, with my covers only */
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

	function markWatched(id) {
		const item = find(id);
		if (!item) return;
		item.status = "finished";
		item.progress = item.episodes || 1;
		toast(`🎬 Watched ${item.title}`);
		touch(item);
	}

	function sameTitle(a, b) {
		return (
			(b.anilistId && a.anilistId === b.anilistId) ||
			(b.imdbId && a.imdbId === b.imdbId)
		);
	}

	function addTitle(data, status) {
		const existing = list.find((a) => sameTitle(a, data));
		if (existing) {
			toast(`${existing.title} is already in ${STATUS_LABEL[existing.status]}`);
			return;
		}
		const item = normalise({
			id: uid(),
			type: data.type,
			single: data.single || undefined,
			anilistId: data.anilistId || null,
			malId: data.malId || null,
			imdbId: data.imdbId || null,
			title: data.title,
			year: data.year || null,
			image: data.image || "",
			episodes: data.episodes || null,
			progress: status === "finished" ? data.episodes || (data.single ? 1 : 0) : 0,
			status,
			score: null,
			notes: "",
			color: data.color || null,
			addedAt: Date.now(),
			updatedAt: Date.now(),
		});
		list.push(item);
		save();
		render();
		toast(`Added ${item.title} to ${STATUS_LABEL[status]}`);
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
		updateAddButton();
		(tab === "search" ? $("#search-query") : $("#manual-title")).focus();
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
		$("#manual-episodes-field").hidden = false;
		if (typeFilter) {
			searchKind = typeFilter;
			setPressed($("#search-kind"), "kind", searchKind);
		}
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
					el("small", { text: owned ? `Already in ${STATUS_LABEL[owned.status]}` : details, dir: "auto" }),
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
			const data = await Sources.search(q, searchKind);
			if (seq !== searchSeq) return;
			results.innerHTML = "";
			status.textContent = data.length
				? "Pick one (double-click to add straight away):"
				: "No results. Try the original or English title, or add it manually.";
			for (const item of data) results.append(el("li", {}, resultButton(item, results)));
		} catch (err) {
			if (seq !== searchSeq) return;
			status.textContent =
				err.status === 429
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
	$("#manual-type").addEventListener("change", (e) => ($("#manual-episodes-field").hidden = e.target.value === "movie"));

	// "submit" fires at once when Add is pressed (the dialog's "close" event comes later, and is
	// skipped altogether if the dialog is reopened quickly), so act on it here.
	$("#add-form").addEventListener("submit", (e) => {
		if (e.submitter?.value !== "add") return;
		const status = $("#add-status").value;
		if (activeTab === "search" && selected) {
			addTitle(selected, status);
		} else if (activeTab === "manual") {
			const title = $("#manual-title").value.trim();
			if (!title) return;
			const type = $("#manual-type").value;
			addTitle(
				{
					type,
					single: type === "movie",
					title,
					image: $("#manual-image").value.trim(),
					episodes: type === "movie" ? null : parseInt($("#manual-episodes").value, 10) || null,
				},
				status
			);
		}
	});

	/* ---------------- edit dialog ---------------- */

	const editDialog = $("#edit-dialog");
	let editingId = null;

	function syncEpisodesField() {
		const item = find(editingId);
		const type = $("#edit-type").value;
		$("#edit-episodes-field").hidden = type === "movie" || (type === "anime" && item?.single);
	}

	function openEdit(id) {
		const a = find(id);
		if (!a) return;
		editingId = id;
		$("#edit-kind").textContent = [TYPE_LABEL[a.type], a.year].filter(Boolean).join(" · ");
		$("#edit-title").textContent = a.title;
		$("#edit-cover").src = a.image || placeholder(a.title, a.color);
		$("#edit-status").value = a.status;
		$("#edit-type").value = a.type;
		$("#edit-progress").value = a.progress || 0;
		$("#edit-total").value = a.episodes || "";
		$("#edit-score").value = a.score || "";
		$("#edit-notes").value = a.notes || "";
		syncEpisodesField();

		const link = $("#ext-link");
		const target = a.malId
			? [`https://myanimelist.net/anime/${a.malId}`, "MyAnimeList ↗"]
			: a.anilistId
			? [`https://anilist.co/anime/${a.anilistId}`, "AniList ↗"]
			: a.imdbId
			? [`https://www.imdb.com/title/${a.imdbId}/`, "IMDb ↗"]
			: null;
		link.hidden = !target;
		if (target) [link.href, link.textContent] = target;
		editDialog.showModal();
	}

	$("#edit-type").addEventListener("change", syncEpisodesField);

	$$("[data-step]", editDialog).forEach((b) =>
		b.addEventListener("click", () => {
			const input = $("#edit-progress");
			const total = parseInt($("#edit-total").value, 10) || 0;
			let v = (parseInt(input.value, 10) || 0) + Number(b.dataset.step);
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
		a.status = $("#edit-status").value;
		a.type = $("#edit-type").value;
		if (a.type === "movie") a.single = true;
		else if (a.type === "series") delete a.single;

		if (isSingle(a)) {
			a.progress = a.status === "finished" ? a.episodes || 1 : 0;
		} else {
			a.episodes = parseInt($("#edit-total").value, 10) || null;
			let progress = Math.max(0, parseInt($("#edit-progress").value, 10) || 0);
			if (a.episodes) progress = Math.min(a.episodes, progress);
			if (a.status === "finished" && prevStatus !== "finished" && a.episodes) progress = a.episodes;
			a.progress = progress;
		}
		a.score = parseInt($("#edit-score").value, 10) || null;
		a.notes = $("#edit-notes").value.trim();
		touch(a);
		toast(prevStatus !== a.status ? `Moved ${a.title} to ${STATUS_LABEL[a.status]}` : `Saved ${a.title}`);
	});

	/* ---------------- filters, export, import ---------------- */

	$("#search").addEventListener("input", (e) => {
		filter = e.target.value;
		render();
	});

	$("#type-filter").addEventListener("click", (e) => {
		const chip = e.target.closest(".chip");
		if (!chip) return;
		typeFilter = chip.dataset.type;
		setPressed($("#type-filter"), "type", typeFilter);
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
			if (!confirm(`Replace your current list (${list.length} titles) with ${valid.length} titles from the backup?`)) return;
			list = valid;
			save();
			render();
			toast(`Imported ${list.length} titles`);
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

	render();
	loadFiller();

	// Home-screen shortcut "Add a title" opens with ?add
	const params = new URLSearchParams(location.search);
	if (params.has("add")) openAdd(params.get("add") || "");
})();
