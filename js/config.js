/* Site settings.

   imdbProxy: the address of the Cloudflare Worker in worker/imdb-proxy.js, e.g.
     "https://watchlist-imdb-proxy.<your-subdomain>.workers.dev"
   IMDb only lets browsers call its search from localhost, so on samehbilal.github.io movie, series
   and game search go through this worker. Leave it empty to call IMDb directly (works on localhost). */
window.WL_CONFIG = {
	imdbProxy: "https://watchlist-imdb-proxy.sameh-bilal1-97c.workers.dev",
};
