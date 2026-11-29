/* My Anime List — tracks Watching / Finished / Want to Watch in localStorage. */
(() => {
	"use strict";

	const STORAGE_KEY = "my-anime-list:v1";
	const ANILIST = "https://graphql.anilist.co";
	const MEDIA_FIELDS = "id idMal title { romaji english } episodes format seasonYear coverImage { large extraLarge color }";

	async function anilist(query, variables) {
		const res = await fetch(ANILIST, {
			method: "POST",
			headers: { "Content-Type": "application/json", Accept: "application/json" },
			body: JSON.stringify({ query, variables }),
		});
		if (!res.ok) {
			const err = new Error(`AniList ${res.status}`);
			err.status = res.status;
			throw err;
		}
		const json = await res.json();
		return json.data?.Page?.media || [];
	}
	const STATUSES = ["watching", "finished", "planned"];
	const STATUS_LABEL = { watching: "Watching", finished: "Finished", planned: "Want to Watch" };
	const HERO_TILES = 34;

	const $ = (sel, root = document) => root.querySelector(sel);
	const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

	/* ---------------- storage ---------------- */

	function load() {
		try {
			const raw = localStorage.getItem(STORAGE_KEY);
			const data = raw ? JSON.parse(raw) : [];
			return Array.isArray(data) ? data.filter((a) => a && a.id && a.title) : [];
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
	let heroFiller = []; // covers of popular anime from AniList, used only to decorate the hero

	/* ---------------- helpers ---------------- */

	const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

	function hashColor(str) {
		let h = 0;
		for (const ch of str) h = (h * 31 + ch.codePointAt(0)) % 360;
		return `hsl(${h} 45% 50%)`;
	}

	// Average colour of the cover, used for the card frame (like the original pen's --avarage-color).
	function averageColor(src) {
		return new Promise((resolve) => {
			if (!src) return resolve(null);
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
					resolve(null); // tainted canvas (no CORS)
				}
			};
			img.onerror = () => resolve(null);
			img.src = src;
		});
	}

	async function ensureColor(anime) {
		if (anime.color) return;
		anime.color = (await averageColor(anime.image)) || hashColor(anime.title);
		save();
		const card = $(`article[data-id="${anime.id}"]`);
		if (card) card.style.setProperty("--avarage-color", anime.color);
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

	let toastTimer;
	function toast(msg) {
		const t = $("#toast");
		t.textContent = msg;
		t.classList.add("show");
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
	}

	/* ---------------- rendering ---------------- */

	function cardFor(anime) {
		const total = anime.episodes || 0;
		const progress = anime.progress || 0;

		const meta = [];
		if (anime.status === "watching") {
			const pct = total ? Math.min(100, (progress / total) * 100) : 0;
			meta.push(
				el("div", { class: "card-meta" }, [
					el("div", { class: "progress" }, el("span", { style: `width:${pct}%` })),
					el("span", { text: `${progress}/${total || "?"}` }),
				])
			);
		} else if (anime.status === "finished" && total) {
			meta.push(el("div", { class: "card-meta", text: `${total} eps` }));
		}

		const plusOne =
			anime.status === "watching"
				? el("button", {
						class: "plus-one",
						type: "button",
						title: "Watched one more episode",
						"aria-label": `Watched one more episode of ${anime.title}`,
						text: "+1 ep",
						onclick: (e) => {
							e.stopPropagation();
							bumpEpisode(anime.id);
						},
				  })
				: null;

		const card = el(
			"article",
			{
				"data-id": anime.id,
				tabindex: "0",
				role: "button",
				"aria-label": `${anime.title} — ${STATUS_LABEL[anime.status]}. Open details`,
				style: anime.color ? `--avarage-color:${anime.color}` : null,
				onclick: () => openEdit(anime.id),
				onkeydown: (e) => {
					if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
						e.preventDefault();
						openEdit(anime.id);
					}
				},
			},
			[
				el("figure", {}, [
					el("img", { src: anime.image || placeholder(anime.title), alt: "", loading: "lazy" }),
					anime.score ? el("span", { class: "badge", text: `★ ${anime.score}` }) : null,
					plusOne,
					el("figcaption", { text: anime.title, title: anime.title }),
				]),
				...meta,
			]
		);
		return card;
	}

	function placeholder(title) {
		const letter = (title || "?").trim().charAt(0).toUpperCase();
		const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 257 364'><rect width='257' height='364' fill='${hashColor(title)}'/><text x='50%' y='55%' font-size='140' font-family='Arial' font-weight='bold' fill='white' fill-opacity='.6' text-anchor='middle'>${letter.replace(/[<&'"]/g, "")}</text></svg>`;
		return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
	}

	function render() {
		const q = filter.trim().toLowerCase();
		for (const status of STATUSES) {
			const section = $(`main section[data-status="${status}"]`);
			$$("article, .empty", section).forEach((n) => n.remove());

			const items = list
				.filter((a) => a.status === status)
				.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
			const shown = q ? items.filter((a) => a.title.toLowerCase().includes(q)) : items;

			$(".count", section).textContent = `(${items.length})`;

			if (!shown.length) {
				section.append(
					el("div", {
						class: "empty",
						text: q ? "No matches" : status === "planned" ? "Nothing queued yet — add something!" : "Nothing here yet",
					})
				);
			}
			for (const anime of shown) {
				section.append(cardFor(anime));
				if (!anime.color) ensureColor(anime);
			}
		}
		renderStats();
		renderHero();
	}

	function renderStats() {
		const count = (s) => list.filter((a) => a.status === s).length;
		const eps = list.reduce(
			(sum, a) => sum + (a.status === "finished" ? a.episodes || a.progress || 0 : a.progress || 0),
			0
		);
		$("#stats").innerHTML = `<b>${count("watching")}</b> watching · <b>${count("finished")}</b> finished · <b>${count(
			"planned"
		)}</b> to watch · <b>${eps}</b> episodes seen`;
	}

	let heroKey = null;
	function renderHero() {
		const mine = list.filter((a) => a.image).map((a) => a.image);
		const pool = [...mine, ...heroFiller.filter((src) => !mine.includes(src))];
		const key = pool.join("|");
		if (key === heroKey) return;
		heroKey = key;

		const grid = $("#hero-grid");
		grid.innerHTML = "";
		for (let i = 0; i < HERO_TILES; i++) {
			const src = pool.length ? pool[i % pool.length] : null;
			grid.append(el("li", {}, src ? el("img", { src, alt: "", loading: "lazy" }) : null));
		}
	}

	async function loadHeroFiller() {
		try {
			const media = await anilist(
				`query { Page(perPage: 30) { media(type: ANIME, sort: TRENDING_DESC, isAdult: false) { coverImage { large } } } }`
			);
			heroFiller = media.map((m) => m.coverImage?.large).filter(Boolean);
			renderHero();
		} catch {
			/* offline: diamonds still render without covers */
		}
	}

	/* ---------------- actions ---------------- */

	function find(id) {
		return list.find((a) => a.id === id);
	}

	function bumpEpisode(id) {
		const anime = find(id);
		if (!anime) return;
		anime.progress = (anime.progress || 0) + 1;
		anime.updatedAt = Date.now();
		if (anime.episodes && anime.progress >= anime.episodes) {
			anime.progress = anime.episodes;
			anime.status = "finished";
			toast(`🎉 Finished ${anime.title}!`);
		} else {
			toast(`${anime.title}: episode ${anime.progress}${anime.episodes ? ` of ${anime.episodes}` : ""}`);
		}
		save();
		render();
	}

	function addAnime(data, status) {
		const existing = data.anilistId && list.find((a) => a.anilistId === data.anilistId);
		if (existing) {
			toast(`${existing.title} is already in ${STATUS_LABEL[existing.status]}`);
			return;
		}
		const anime = {
			id: uid(),
			anilistId: data.anilistId || null,
			malId: data.malId || null,
			title: data.title,
			image: data.image || "",
			episodes: data.episodes || null,
			progress: status === "finished" && data.episodes ? data.episodes : 0,
			status,
			score: null,
			notes: "",
			color: data.color || null,
			addedAt: Date.now(),
			updatedAt: Date.now(),
		};
		list.push(anime);
		save();
		render();
		toast(`Added ${anime.title} to ${STATUS_LABEL[status]}`);
		$(`#${status}`).scrollIntoView({ behavior: "smooth", block: "start" });
	}

	/* ---------------- add dialog ---------------- */

	const addDialog = $("#add-dialog");
	const addConfirm = $("#add-confirm");
	let activeTab = "search";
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

	function openAdd() {
		$("#add-form").reset();
		selected = null;
		$("#search-results").innerHTML = "";
		$("#search-status").textContent = "Type at least 2 letters to search.";
		addDialog.showModal();
		setTab("search");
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
			const data = await anilist(
				`query ($q: String) { Page(perPage: 10) { media(search: $q, type: ANIME, isAdult: false, sort: SEARCH_MATCH) { ${MEDIA_FIELDS} } } }`,
				{ q }
			);
			if (seq !== searchSeq) return;
			results.innerHTML = "";
			status.textContent = data.length ? "Pick one (double-click to add straight away):" : "No results. Try another title or add it manually.";

			for (const a of data) {
				const item = {
					anilistId: a.id,
					malId: a.idMal || null,
					title: a.title?.english || a.title?.romaji || "Untitled",
					image: a.coverImage?.extraLarge || a.coverImage?.large || "",
					episodes: a.episodes || null,
					color: a.coverImage?.color || null,
				};
				const owned = list.find((x) => x.anilistId === a.id);
				const format = a.format ? a.format.replace(/_/g, " ").replace(/\B\w+/g, (s) => s.toLowerCase()) : null;
				const details = [format === "Tv" ? "TV" : format, a.seasonYear, a.episodes ? `${a.episodes} eps` : null]
					.filter(Boolean)
					.join(" · ");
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
						el("img", { src: item.image, alt: "", loading: "lazy" }),
						el("span", {}, [
							el("strong", { text: item.title }),
							el("small", { text: owned ? `Already in ${STATUS_LABEL[owned.status]}` : details }),
						]),
					]
				);
				results.append(el("li", {}, btn));
			}
		} catch (err) {
			if (seq !== searchSeq) return;
			status.textContent =
				err.status === 429
					? "Too many searches — wait a few seconds and try again."
					: "Search is unavailable right now. You can still add it manually.";
		}
	}

	$("#add-btn").addEventListener("click", openAdd);
	$$(".tab", addDialog).forEach((t) => t.addEventListener("click", () => setTab(t.dataset.tab)));
	$("#search-query").addEventListener("input", (e) => {
		clearTimeout(searchTimer);
		const q = e.target.value.trim();
		searchTimer = setTimeout(() => runSearch(q), 450);
	});
	$("#search-query").addEventListener("keydown", (e) => {
		if (e.key === "Enter") e.preventDefault();
	});
	$("#manual-title").addEventListener("input", updateAddButton);

	addDialog.addEventListener("close", () => {
		if (addDialog.returnValue !== "add") return;
		const status = $("#add-status").value;
		if (activeTab === "search" && selected) {
			addAnime(selected, status);
		} else if (activeTab === "manual") {
			const title = $("#manual-title").value.trim();
			if (!title) return;
			addAnime(
				{
					title,
					image: $("#manual-image").value.trim(),
					episodes: parseInt($("#manual-episodes").value, 10) || null,
				},
				status
			);
		}
	});

	/* ---------------- edit dialog ---------------- */

	const editDialog = $("#edit-dialog");
	let editingId = null;

	function openEdit(id) {
		const a = find(id);
		if (!a) return;
		editingId = id;
		$("#edit-title").textContent = a.title;
		$("#edit-cover").src = a.image || placeholder(a.title);
		$("#edit-status").value = a.status;
		$("#edit-progress").value = a.progress || 0;
		$("#edit-progress").max = a.episodes || "";
		$("#edit-total").textContent = a.episodes || "?";
		$("#edit-score").value = a.score || "";
		$("#edit-notes").value = a.notes || "";
		const mal = $("#mal-link");
		mal.hidden = !a.malId && !a.anilistId;
		if (a.malId) {
			mal.href = `https://myanimelist.net/anime/${a.malId}`;
			mal.textContent = "MyAnimeList ↗";
		} else if (a.anilistId) {
			mal.href = `https://anilist.co/anime/${a.anilistId}`;
			mal.textContent = "AniList ↗";
		}
		editDialog.showModal();
	}

	$$("[data-step]", editDialog).forEach((b) =>
		b.addEventListener("click", () => {
			const input = $("#edit-progress");
			const a = find(editingId);
			let v = (parseInt(input.value, 10) || 0) + Number(b.dataset.step);
			v = Math.max(0, a?.episodes ? Math.min(a.episodes, v) : v);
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

	editDialog.addEventListener("close", () => {
		if (editDialog.returnValue !== "save") return;
		const a = find(editingId);
		if (!a) return;
		const prevStatus = a.status;
		a.status = $("#edit-status").value;
		let progress = Math.max(0, parseInt($("#edit-progress").value, 10) || 0);
		if (a.episodes) progress = Math.min(a.episodes, progress);
		if (a.status === "finished" && prevStatus !== "finished" && a.episodes) progress = a.episodes;
		a.progress = progress;
		a.score = parseInt($("#edit-score").value, 10) || null;
		a.notes = $("#edit-notes").value.trim();
		a.updatedAt = Date.now();
		save();
		render();
		toast(prevStatus !== a.status ? `Moved ${a.title} to ${STATUS_LABEL[a.status]}` : `Saved ${a.title}`);
	});

	/* ---------------- filter, export, import ---------------- */

	$("#search").addEventListener("input", (e) => {
		filter = e.target.value;
		render();
	});

	$("#export-btn").addEventListener("click", () => {
		const blob = new Blob([JSON.stringify(list, null, 2)], { type: "application/json" });
		const a = el("a", {
			href: URL.createObjectURL(blob),
			download: `my-anime-list-${new Date().toISOString().slice(0, 10)}.json`,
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
			const valid = data.filter((a) => a && a.title && STATUSES.includes(a.status));
			if (!confirm(`Replace your current list (${list.length} anime) with ${valid.length} anime from the backup?`)) return;
			list = valid.map((a) => ({ ...a, id: a.id || uid() }));
			save();
			render();
			toast(`Imported ${list.length} anime`);
		} catch {
			toast("That file isn't a valid backup");
		}
	});

	// Sync between open tabs
	window.addEventListener("storage", (e) => {
		if (e.key === STORAGE_KEY) {
			list = load();
			render();
		}
	});

	render();
	loadHeroFiller();
})();
