/* A tiny headless-Chrome driver over the DevTools protocol — no npm packages, just Node 22+
   (it uses Node's built-in fetch and WebSocket). Used by tools/icons.js and tools/screenshots.js.
   Set CHROME=/path/to/chrome if Chrome or Edge isn't found. */
"use strict";

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const CANDIDATES = [
	process.env.CHROME,
	"C:/Program Files/Google/Chrome/Application/chrome.exe",
	"C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
	"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
	"C:/Program Files/Microsoft/Edge/Application/msedge.exe",
	"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	"/usr/bin/google-chrome",
	"/usr/bin/chromium",
	"/usr/bin/chromium-browser",
].filter(Boolean);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launch() {
	const exe = CANDIDATES.find((p) => fs.existsSync(p));
	if (!exe) throw new Error("Chrome or Edge not found — set CHROME=/path/to/chrome");
	const port = 9300 + Math.floor(Math.random() * 500);
	const profile = fs.mkdtempSync(path.join(os.tmpdir(), "watchlist-chrome-"));
	const proc = spawn(exe, [
		"--headless=new",
		`--remote-debugging-port=${port}`,
		`--user-data-dir=${profile}`,
		"--no-first-run",
		"--no-default-browser-check",
		"--hide-scrollbars",
		"--force-color-profile=srgb",
		"about:blank",
	], { stdio: "ignore" });

	let version;
	for (let i = 0; i < 50 && !version; i++) {
		await sleep(200);
		version = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json()).catch(() => null);
	}
	if (!version) throw new Error("Chrome didn't start");

	const ws = new WebSocket(version.webSocketDebuggerUrl);
	await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
	let id = 0;
	const pending = new Map();
	const listeners = [];
	ws.onmessage = (ev) => {
		const msg = JSON.parse(ev.data);
		if (msg.id && pending.has(msg.id)) {
			const { resolve, reject } = pending.get(msg.id);
			pending.delete(msg.id);
			msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
		} else if (msg.method) {
			listeners.forEach((l) => l(msg));
		}
	};
	const send = (method, params = {}, sessionId) =>
		new Promise((resolve, reject) => {
			const n = ++id;
			pending.set(n, { resolve, reject });
			ws.send(JSON.stringify({ id: n, method, params, sessionId }));
		});

	async function newPage({ width, height, scale = 1, mobile = false, transparent = false }) {
		const { targetId } = await send("Target.createTarget", { url: "about:blank" });
		const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
		const call = (m, p) => send(m, p, sessionId);
		await call("Page.enable");
		await call("Runtime.enable");
		await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile });
		if (mobile) await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
		if (transparent) await call("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });

		return {
			call,
			async goto(url, settle = 0) {
				const loaded = new Promise((res) => {
					const l = (msg) => {
						if (msg.sessionId === sessionId && msg.method === "Page.loadEventFired") {
							listeners.splice(listeners.indexOf(l), 1);
							res();
						}
					};
					listeners.push(l);
				});
				await call("Page.navigate", { url });
				await Promise.race([loaded, sleep(20000)]);
				if (settle) await sleep(settle);
			},
			async eval(expression) {
				const r = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
				if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "eval failed");
				return r.result.value;
			},
			beforeLoad: (source) => call("Page.addScriptToEvaluateOnNewDocument", { source }),
			async shot(file, { format = "png", quality = 82, clip } = {}) {
				const r = await call("Page.captureScreenshot", { format, quality: format === "jpeg" ? quality : undefined, clip, captureBeyondViewport: false });
				fs.mkdirSync(path.dirname(file), { recursive: true });
				fs.writeFileSync(file, Buffer.from(r.data, "base64"));
			},
			close: () => send("Target.closeTarget", { targetId }),
		};
	}

	async function close() {
		try { await send("Browser.close"); } catch { /* already gone */ }
		ws.close();
		proc.kill();
		await sleep(300);
		fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
	}

	return { newPage, close };
}

module.exports = { launch, sleep };
