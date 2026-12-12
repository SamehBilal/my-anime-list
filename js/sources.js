/* Where titles come from. None of these needs an API key, and all of them allow calls from the browser.
   - Anime:            AniList GraphQL (https://anilist.co) — episodes, cover and cover colour.
   - Movies & series:  IMDb's title-suggestion feed (the one behind imdb.com's search box) — any language,
                       Arabic/Egyptian/Korean/Turkish… included, with posters. It's unofficial, so it is
                       wrapped here and the app falls back to manual entry if it ever stops answering.
   - Series episodes:  TVmaze (https://www.tvmaze.com), looked up by the IMDb id after a series is picked.
   Exposes window.Sources. */
(() => {
	"use strict";

	const ANILIST = "https://graphql.anilist.co";
	/* IMDb only lets browsers call it from localhost; anywhere else (samehbilal.github.io) the search
	   goes through the Cloudflare Worker in worker/imdb-proxy.js, set in js/config.js */
	const PROXY = (window.WL_CONFIG?.imdbProxy || "").replace(/\/+$/, "");
	const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
	const IMDB = PROXY ? `${PROXY}/suggestion/x/` : "https://v3.sg.media-imdb.com/suggestion/x/";
	const IMDB_REACHABLE = !!PROXY || LOCAL;
	const TVMAZE = "https://api.tvmaze.com";

	class SourceError extends Error {
		constructor(source, status) {
			super(`${source} ${status}`);
			this.status = status;
		}
	}

	async function getJSON(url, init, source) {
		const res = await fetch(url, init);
		if (!res.ok) throw new SourceError(source, res.status);
		return res.json();
	}

	/* ---------- AniList (anime) ---------- */

	async function anilist(query, variables) {
		const json = await getJSON(
			ANILIST,
			{
				method: "POST",
				headers: { "Content-Type": "application/json", Accept: "application/json" },
				body: JSON.stringify({ query, variables }),
			},
			"AniList"
		);
		return json.data?.Page?.media || [];
	}

	const formatLabel = (f) =>
		!f ? null : f === "TV" ? "TV" : f === "TV_SHORT" ? "TV short" : f === "ONA" || f === "OVA" ? f : f.charAt(0) + f.slice(1).toLowerCase().replace(/_/g, " ");

	async function searchAnime(q) {
		const media = await anilist(
			`query ($q: String) { Page(perPage: 8) { media(search: $q, type: ANIME, isAdult: false, sort: SEARCH_MATCH) {
				id idMal title { romaji english native } episodes format seasonYear coverImage { large extraLarge color } } } }`,
			{ q }
		);
		// AniList's best match is sometimes a tie-in commercial or music video ("Your Name" → a Suntory
		// special); keep the order but move specials and music videos below the real shows and films.
		const minor = (a) => (a.format === "SPECIAL" || a.format === "MUSIC" ? 1 : 0);
		media.sort((a, b) => minor(a) - minor(b));
		return media.map((a) => ({
			type: "anime", // anime films stay under Anime; `single` marks them as one sitting
			single: a.format === "MOVIE",
			anilistId: a.id,
			malId: a.idMal || null,
			title: a.title?.english || a.title?.romaji || a.title?.native || "Untitled",
			altTitle: a.title?.english && a.title.romaji !== a.title.english ? a.title.romaji : null,
			image: a.coverImage?.extraLarge || a.coverImage?.large || "",
			color: a.coverImage?.color || null,
			episodes: a.format === "MOVIE" ? null : a.episodes || null,
			year: a.seasonYear || null,
			details: [formatLabel(a.format), a.seasonYear, a.episodes && a.format !== "MOVIE" ? `${a.episodes} eps` : null],
		}));
	}

	/* ---------- IMDb suggestions (movies & series, any language) ---------- */

	const IMDB_KIND = {
		movie: "movie",
		tvMovie: "movie",
		tvSeries: "series",
		tvMiniSeries: "series",
		videoGame: "game", // PC, console and mobile games, with box art
	};

	// IMDb image URLs take a size suffix: ask for a 400px-wide copy instead of the full-size original.
	function imdbImage(url, width = 400) {
		if (!url) return "";
		return url.replace(/\._V1_.*?\.(jpe?g|png)$/i, `._V1_QL75_UX${width}_.$1`);
	}

	async function searchTitles(q, kind) {
		if (!IMDB_REACHABLE) throw new SourceError("IMDb", "no-proxy");
		const json = await getJSON(`${IMDB}${encodeURIComponent(q.toLowerCase())}.json?includeVideos=0`, {}, "IMDb");
		return (json.d || [])
			.filter((x) => x.id?.startsWith("tt") && IMDB_KIND[x.qid])
			.map((x) => ({
				type: IMDB_KIND[x.qid],
				single: IMDB_KIND[x.qid] === "movie",
				imdbId: x.id,
				title: x.l,
				image: imdbImage(x.i?.imageUrl),
				episodes: null,
				year: x.y || null,
				// "2020-2020" (one season) reads better as "2020"
				details: [
					x.qid === "videoGame" ? "Game" : x.q === "TV mini-series" ? "Mini-series" : x.q === "feature" ? "Movie" : x.q,
					x.yr && !/^(\d{4})-\1$/.test(x.yr) ? x.yr : x.y,
					x.s, // stars for films and series, genres for games
				],
			}))
			// no kind = the watch list's "Everything", which leaves games out
			.filter((x) => (kind ? x.type === kind : x.type !== "game"));
	}

	/* ---------- TVmaze (episode count of a series) ---------- */

	async function seriesDetails(imdbId) {
		const show = await getJSON(`${TVMAZE}/lookup/shows?imdb=${encodeURIComponent(imdbId)}`, {}, "TVmaze");
		const eps = await getJSON(`${TVMAZE}/shows/${show.id}/episodes`, {}, "TVmaze");
		return {
			tvmazeId: show.id,
			episodes: Array.isArray(eps) ? eps.length : null,
			language: show.language || null,
			ended: show.status === "Ended",
			image: show.image?.original || show.image?.medium || "",
		};
	}

	/* ---------- books: Open Library (any page may call it, Arabic included), Google Books as fallback ---------- */

	const OPEN_LIBRARY = "https://openlibrary.org";
	const ARABIC = /[؀-ۿ]/;

	/* the title's script decides first: Open Library's language list also counts a work's translations
	   (so The Old Man and the Sea lists Arabic) */
	function bookLang(codes, title) {
		const c = (codes || []).filter(Boolean);
		if (ARABIC.test(title || "")) return "ar";
		if (!c.length || c.includes("eng") || c.includes("en")) return "en";
		if (c.length === 1 && (c[0] === "ara" || c[0] === "ar")) return "ar";
		return "other";
	}

	async function searchOpenLibrary(q) {
		const fields = "key,title,author_name,first_publish_year,number_of_pages_median,cover_i,language";
		const json = await getJSON(`${OPEN_LIBRARY}/search.json?q=${encodeURIComponent(q)}&limit=14&fields=${fields}`, {}, "Open Library");
		const books = (json.docs || []).map((d) => {
			const author = (d.author_name || []).slice(0, 2).join(", ");
			return {
				type: "book",
				olKey: d.key || null,
				title: d.title,
				author,
				year: d.first_publish_year || null,
				pages: d.number_of_pages_median || null,
				image: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : "",
				lang: bookLang(d.language, d.title),
				details: ["Book", d.first_publish_year, author, d.number_of_pages_median ? `${d.number_of_pages_median} pages` : null],
			};
		});
		// books with a cover first (Open Library lists many editions-without-covers too)
		return books.filter((b) => b.image).concat(books.filter((b) => !b.image)).slice(0, 12);
	}

	async function searchGoogleBooks(q) {
		const json = await getJSON(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=12&printType=books`, {}, "Google Books");
		return (json.items || []).map((v) => {
			const i = v.volumeInfo || {};
			const year = i.publishedDate ? +i.publishedDate.slice(0, 4) || null : null;
			const author = (i.authors || []).slice(0, 2).join(", ");
			return {
				type: "book",
				gbId: v.id,
				title: i.subtitle ? `${i.title}: ${i.subtitle}` : i.title,
				author,
				year,
				pages: i.pageCount || null,
				image: (i.imageLinks?.thumbnail || i.imageLinks?.smallThumbnail || "").replace(/^http:/, "https:").replace("&edge=curl", ""),
				lang: bookLang([i.language], i.title),
				details: ["Book", year, author, i.pageCount ? `${i.pageCount} pages` : null],
			};
		});
	}

	async function searchBooks(q) {
		try {
			const found = await searchOpenLibrary(q);
			if (found.length) return found;
		} catch { /* Open Library down: try Google Books */ }
		return searchGoogleBooks(q);
	}

	/* a short description for the book's sheet, from its Open Library work (found by title and
	   author when the book has no Open Library link); null when there's none */
	const descriptions = new Map();
	async function bookDescription(b) {
		const id = b.olKey || `${b.title}|${b.author || ""}`;
		if (descriptions.has(id)) return descriptions.get(id);
		let key = b.olKey;
		if (!key) {
			const q = `title=${encodeURIComponent(b.title)}${b.author ? `&author=${encodeURIComponent(b.author)}` : ""}`;
			const found = await getJSON(`${OPEN_LIBRARY}/search.json?${q}&limit=1&fields=key`, {}, "Open Library");
			key = found.docs?.[0]?.key;
		}
		let text = null;
		if (key) {
			const work = await getJSON(`${OPEN_LIBRARY}${key}.json`, {}, "Open Library");
			const raw = typeof work.description === "string" ? work.description : work.description?.value || "";
			text = raw
				.split(/\n-{3,}|\n\s*\(\[source\]/i)[0] // drop the "----" link lists and source notes
				.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1") // markdown links → their text
				.replace(/\[\d+\]:.*$/gm, "")
				.replace(/\s+/g, " ")
				.trim();
			if (text.length > 700) text = text.slice(0, 700).replace(/\s+\S*$/, "") + "…";
		}
		descriptions.set(id, text || null);
		return text || null;
	}

	/* books for the shelf in Read mode before my own fill it, saved by tools/book-shelf.js */
	async function bookShelf() {
		const res = await fetch("assets/data/book-shelf.json");
		if (!res.ok) throw new SourceError("book shelf", res.status);
		return res.json();
	}

	/* series from TVmaze directly — the fallback when IMDb can't be reached */
	async function searchSeriesTVmaze(q) {
		const found = await getJSON(`${TVMAZE}/search/shows?q=${encodeURIComponent(q)}`, {}, "TVmaze");
		return found.slice(0, 8).map(({ show: s }) => {
			const year = s.premiered ? +s.premiered.slice(0, 4) : null;
			return {
				type: "series",
				imdbId: s.externals?.imdb || null,
				tvmazeId: s.id,
				title: s.name,
				image: s.image?.original || s.image?.medium || "",
				episodes: null,
				year,
				details: ["Series", year, s.language, s.network?.name || s.webChannel?.name],
			};
		});
	}

	/* ---------- one search box for everything ---------- */

	/* kind: "" (everything to watch), "anime", "series", "movie" or "game". Runs the right sources side by side and
	   interleaves their results, so a title from either shows near the top. */
	async function search(q, kind = "") {
		if (kind === "book") return searchBooks(q);
		const jobs = [];
		if (!kind || kind === "anime") jobs.push(searchAnime(q));
		if (kind !== "anime") jobs.push(searchTitles(q, kind || null));
		// no IMDb here (no proxy set): series can still come from TVmaze, which any page may call
		if (!IMDB_REACHABLE && (!kind || kind === "series")) jobs.push(searchSeriesTVmaze(q));
		const settled = await Promise.allSettled(jobs);
		const lists = settled.filter((s) => s.status === "fulfilled").map((s) => s.value);
		if (!lists.length) throw settled[0].reason;
		const out = [];
		for (let i = 0; out.length < 16 && lists.some((l) => l[i]); i++) lists.forEach((l) => l[i] && out.push(l[i]));
		return out.slice(0, 16);
	}

	/* ---------- covers to decorate the wall before the list is full ---------- */

	async function trending() {
		const [anime, web] = await Promise.allSettled([
			anilist(`query { Page(perPage: 30) { media(type: ANIME, sort: TRENDING_DESC, isAdult: false) {
				title { english romaji } coverImage { large color } } } }`),
			getJSON(`${TVMAZE}/schedule/web`, {}, "TVmaze"),
		]);
		const a = anime.status === "fulfilled"
			? anime.value.map((m) => ({ title: m.title?.english || m.title?.romaji, image: m.coverImage?.large, color: m.coverImage?.color, kind: "anime" }))
			: [];
		const seen = new Set();
		const s = web.status === "fulfilled"
			? web.value
				.map((e) => e._embedded?.show)
				.filter((sh) => sh?.image && !seen.has(sh.id) && seen.add(sh.id))
				.map((sh) => ({ title: sh.name, image: sh.image.medium, kind: "series" }))
			: [];
		const out = [];
		for (let i = 0; i < Math.max(a.length, s.length); i++) {
			if (a[i]) out.push(a[i]);
			if (s[i]) out.push(s[i]);
		}
		return out.filter((x) => x.image && x.title);
	}

	/* covers for the wall in Play mode, before my own games fill it: well-known games across PC,
	   Switch, mobile and PlayStation, saved in the repo by tools/game-wall.js (the cover images
	   themselves load from IMDb's image host, which any page may show) */
	async function gameWall() {
		const res = await fetch("assets/data/game-wall.json");
		if (!res.ok) throw new SourceError("game wall", res.status);
		return res.json();
	}

	window.Sources = { search, seriesDetails, trending, gameWall, bookShelf, bookDescription, imdbImage, imdbReachable: IMDB_REACHABLE };
})();
