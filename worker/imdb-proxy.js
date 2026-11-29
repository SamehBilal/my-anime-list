/* IMDb proxy for My Watch List — a Cloudflare Worker.

   IMDb's title-suggestion feed (the one behind imdb.com's search box) only lets browsers call it from
   localhost, so on samehbilal.github.io the site's movie, series and game search is blocked by CORS.
   This worker fetches the same feed server-side and adds the CORS header for the site.

   It is deliberately narrow:
   - one route only:   GET /suggestion/x/<search>.json   (exactly the IMDb path the site uses)
   - one upstream:     https://v3.sg.media-imdb.com/suggestion/x/<search>.json
   - only answers pages from ALLOWED_ORIGINS (wrangler.toml), so other sites can't use it
   - caches each answer for a day at Cloudflare's edge, so repeat searches don't hit IMDb

   Deploy: see "IMDb proxy" in README.md. */

const UPSTREAM = "https://v3.sg.media-imdb.com/suggestion/x/";
const DEFAULT_ORIGINS = "https://samehbilal.github.io,http://localhost:8080,http://127.0.0.1:8080";
const DAY = 86400;

export default {
	async fetch(request, env, ctx) {
		const allowed = (env.ALLOWED_ORIGINS || DEFAULT_ORIGINS).split(",").map((o) => o.trim()).filter(Boolean);
		const origin = request.headers.get("Origin") || "";
		const ok = allowed.includes(origin);
		const cors = ok ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : { Vary: "Origin" };

		if (request.method === "OPTIONS") {
			return new Response(null, {
				status: ok ? 204 : 403,
				headers: { ...cors, "Access-Control-Allow-Methods": "GET", "Access-Control-Max-Age": String(DAY) },
			});
		}
		if (request.method !== "GET") return text("Only GET", 405, cors);

		const url = new URL(request.url);
		const m = url.pathname.match(/^\/suggestion\/x\/([^/]{1,300})\.json$/);
		if (!m) return text("Not found — this worker only relays /suggestion/x/<search>.json", 404, cors);
		if (!ok) return text("This proxy only answers My Watch List", 403, cors);

		const upstream = new Request(UPSTREAM + m[1] + ".json", { headers: { Accept: "application/json" } });
		const cache = caches.default;
		let res = await cache.match(upstream);
		if (!res) {
			const fresh = await fetch(upstream, { cf: { cacheTtl: DAY, cacheEverything: true } });
			if (!fresh.ok) return text(`IMDb answered ${fresh.status}`, fresh.status === 404 ? 404 : 502, cors);
			res = new Response(fresh.body, fresh);
			res.headers.set("Cache-Control", `public, max-age=${DAY}`);
			ctx.waitUntil(cache.put(upstream, res.clone()));
		}

		const out = new Response(res.body, res);
		out.headers.delete("Access-Control-Allow-Origin"); // IMDb's own header (localhost only)
		out.headers.delete("Access-Control-Allow-Credentials");
		for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
		return out;
	},
};

function text(body, status, headers) {
	return new Response(body, { status, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
}
