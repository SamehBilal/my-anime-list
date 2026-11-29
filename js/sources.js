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
	const IMDB = "https://v3.sg.media-imdb.com/suggestion/x/";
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

	/* ---------- one search box for everything ---------- */

	/* kind: "" (everything to watch), "anime", "series", "movie" or "game". Runs the right sources side by side and
	   interleaves their results, so a title from either shows near the top. */
	async function search(q, kind = "") {
		const jobs = [];
		if (!kind || kind === "anime") jobs.push(searchAnime(q));
		if (kind !== "anime") jobs.push(searchTitles(q, kind || null));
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

	/* covers for the wall in Play mode, before my own games fill it: a few well-known games
	   across PC, Switch, mobile and PlayStation, looked up once per visit */
	const GAME_WALL = [
		"elden ring", "zelda tears of the kingdom", "hades", "hollow knight", "god of war ragnarok", "minecraft",
		"mario kart 8 deluxe", "stardew valley", "the witcher 3", "red dead redemption 2", "genshin impact", "celeste",
		"baldur's gate 3", "animal crossing new horizons", "the last of us part ii", "clash royale",
	];

	async function gameWall() {
		try {
			const saved = JSON.parse(sessionStorage.getItem("wl-game-wall") || "null");
			if (Array.isArray(saved) && saved.length) return saved;
		} catch { /* no session storage */ }
		const found = await Promise.allSettled(GAME_WALL.map((q) => searchTitles(q, "game").then((r) => r[0])));
		const out = found
			.filter((f) => f.status === "fulfilled" && f.value?.image)
			.map((f) => ({ title: f.value.title, image: f.value.image, kind: "game" }));
		try { sessionStorage.setItem("wl-game-wall", JSON.stringify(out)); } catch { /* fine */ }
		return out;
	}

	window.Sources = { search, seriesDetails, trending, gameWall, imdbImage };
})();
