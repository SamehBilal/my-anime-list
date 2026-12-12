/* The 3D book shelf at the top of Read mode — adapted from Sumit's "3D Book Shelf" CodePen
   (https://codepen.io/editor/sumit011/pen/01a25663-4d4c-713b-b2fb-edb0513faea3).
   An endless loop of spines; the one in the middle turns to show its cover, leans toward the
   cursor and opens with the round button. From the pen: the layout curve F(r), the spring scroll,
   the smoothstep turn, the masked caption swap, drag/arrows and jump tabs. Changed for this site:
   spines are drawn from each book (title, author, cover colour) instead of sprite sheets, the tabs
   jump between my shelves instead of decades, "Open" shows the book's details, and the wheel and
   arrow keys only act while the shelf is in use, so the page still scrolls.
   Exposes window.BookShelf. */
(() => {
	"use strict";

	const PERSPECTIVE = 2200;
	const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
	const isReduced = () => reduceMotion.matches;
	const smoothstep = (x) => x * x * (3 - 2 * x);
	const mod = (n, m) => ((n % m) + m) % m;

	let root = null; // section.bookshelf
	let books = [];
	let books_prev = [];
	let opts = {};
	let key = "";

	// geometry, measured from CSS --H
	let H = 0, ws = 0, d = 0, gap = 0, W = 0;
	// motion state
	let N = 0, TOTAL = 0, tapes = [];
	let s = 0, T = 0, active = -1, hover = -1;
	let tiltX = 0, tiltY = 0, mx = 0, my = 0, pointerIn = false;
	let dragging = false, moved = false, suppressClick = false, dragStartX = 0, dragStartT = 0, wheelTimer = null;
	let raf = 0, lastTime = 0, visible = true;

	const $ = (sel) => root.querySelector(sel);

	function hashColor(str) {
		let h = 0;
		for (const ch of str || "?") h = (h * 31 + ch.codePointAt(0)) % 360;
		return `hsl(${h} 38% 38%)`;
	}

	function measure() {
		const stage = $(".bs-stage");
		W = stage.clientWidth || innerWidth;
		H = parseFloat(getComputedStyle(root).getPropertyValue("--H")) || Math.min(innerHeight * 0.42, 340);
		ws = H * 0.17; // spine
		d = H * 0.66; // a book cover is about 2:3
		gap = H * 0.026;
		stage.style.setProperty("--ws", `${ws}px`);
		stage.style.setProperty("--d", `${d}px`);
		updateTabIndicator();
	}

	// the pen's layout: spines side by side, the middle one opened out to its cover width
	function B(r) {
		if (Math.abs(r) < 1) return (r + Math.sin(Math.PI * r) / Math.PI) / 2;
		return r > 0 ? 0.5 : -0.5;
	}
	const F = (r) => r * (ws + gap) + (d - ws + 2.2 * gap) * B(r);

	function relIndex(v, pos) {
		let r = mod(v - pos, TOTAL);
		if (r > TOTAL / 2) r -= TOTAL;
		return r;
	}

	/* ---------- building ---------- */

	/* How the spine is printed, from the cover's colour: pale or greyish covers get cream paper with
	   dark ink; the rest get their colour as the paper and cream lettering (like the pen's tapes). */
	// a stable 0/1 per title, so in-between colours split evenly between the two papers
	const parity = (str) => [...(str || "")].reduce((h, ch) => (h * 31 + ch.codePointAt(0)) % 1009, 7) % 2;

	function spineTone(color, title) {
		let light = 0.5, sat = 0.3;
		const hex = /^#([0-9a-f]{6})$/i.exec(color || "");
		const hsl = /hsl\(\s*[\d.]+\s+([\d.]+)%\s+([\d.]+)%/i.exec(color || "");
		if (hex) {
			const n = parseInt(hex[1], 16);
			const [r, g, bl] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
			const max = Math.max(r, g, bl), min = Math.min(r, g, bl);
			light = (max + min) / 510;
			sat = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
		} else if (hsl) {
			sat = +hsl[1] / 100;
			light = +hsl[2] / 100;
		}
		if (light > 0.55 || sat < 0.16) return "paper"; // pale or greyish cover: cream paper
		if (light < 0.3) return "ink"; // dark cover: its colour as the paper
		return parity(title) ? "paper" : "ink";
	}

	function spineFace(b) {
		const color = b.color || hashColor(b.title);
		const sp = document.createElement("div");
		sp.className = `face sp tone-${spineTone(color, b.title)}`;
		sp.style.setProperty("--c", color);
		// a little printed picture at the top, cut from the cover
		const art = document.createElement("span");
		art.className = "sp-art";
		if (b.image) art.style.backgroundImage = `url("${b.image.replace(/"/g, "%22")}")`;
		const t = document.createElement("span");
		t.className = "sp-title";
		t.textContent = b.title;
		t.dir = "auto";
		const a = document.createElement("span");
		a.className = "sp-author";
		a.textContent = (b.author || "").split(/\s+/).pop(); // the surname, like the pen's "VASARI"
		a.dir = "auto";
		// the small boxed mark at the foot (the pen's "VHS")
		const mark = document.createElement("span");
		mark.className = "sp-mark";
		mark.textContent = { ar: "عربي", en: "EN", other: "BOOK" }[b.lang] || "BOOK";
		const wear = document.createElement("span");
		wear.className = "wear";
		sp.append(art, t, a, mark, wear);
		return sp;
	}

	function coverFace(b) {
		const cv = document.createElement("div");
		cv.className = "face cv";
		cv.style.setProperty("--c", b.color || hashColor(b.title));
		if (b.image) {
			// the printed cover sits inside a worn paper sleeve
			const print = document.createElement("span");
			print.className = "cv-print";
			print.style.backgroundImage = `url("${b.image.replace(/"/g, "%22")}")`;
			cv.append(print);
		} else {
			const t = document.createElement("span");
			t.className = "cv-title";
			t.textContent = b.title;
			t.dir = "auto";
			cv.append(t);
		}
		const wear = document.createElement("span");
		wear.className = "wear";
		cv.append(wear);
		return cv;
	}

	function build() {
		const stage = $(".bs-stage");
		// keep the book in the middle when the shelf is rebuilt (a colour arrived, a book was added)
		const keep = active >= 0 && books_prev[active] ? books_prev[active].id || books_prev[active].title : null;
		stage.replaceChildren();
		tapes = [];
		N = books.length;
		if (!N) return;
		// enough copies for an endless loop even with a few books
		const copies = Math.max(3, Math.ceil(24 / N));
		TOTAL = N * copies;
		for (let copy = 0; copy < copies; copy++) {
			books.forEach((b, i) => {
				const v = copy * N + i;
				const el = document.createElement("div");
				el.className = "tape";
				const sp = spineFace(b);
				const cv = coverFace(b);
				el.append(sp, cv);
				stage.append(el);
				const tape = { v, i, el, sp, cv, lift: 0 };
				tapes.push(tape);
				el.addEventListener("pointerenter", () => (hover = v));
				el.addEventListener("pointerleave", () => { if (hover === v) hover = -1; });
				el.addEventListener("click", () => {
					if (suppressClick || isOpen) return;
					const r = relIndex(v, s);
					if (Math.abs(r) < 0.5) open();
					else T = Math.round(T + r);
				});
			});
		}
		// start on the first book of the middle copy, or on the one that was in the middle before
		const at = keep ? Math.max(0, books.findIndex((b) => (b.id || b.title) === keep)) : 0;
		s = T = N * Math.floor(copies / 2) + at;
		active = -1;
		measure();
	}

	/* ---------- caption & tabs ---------- */

	function swapLine(container, text, dir, immediate) {
		if (immediate || isReduced()) {
			container.replaceChildren(Object.assign(document.createElement("span"), { textContent: text, dir: "auto" }));
			return;
		}
		const existing = [...container.children].filter((el) => !el.dataset.leaving);
		const next = Object.assign(document.createElement("span"), { textContent: text, dir: "auto" });
		container.append(next);
		const o = { duration: 650, easing: "cubic-bezier(.2,.8,.2,1)", fill: "both" };
		next.animate([{ transform: `translateY(${dir * 105}%)` }, { transform: "translateY(0%)" }], o);
		existing.forEach((old) => {
			old.dataset.leaving = "1";
			old.animate([{ transform: "translateY(0%)" }, { transform: `translateY(${-dir * 105}%)` }], o).onfinish = () => old.remove();
		});
	}

	function setActive(idx, dir, immediate) {
		if (idx === active) return;
		active = idx;
		const b = books[idx];
		swapLine($(".bs-title"), b.title, dir, immediate);
		swapLine($(".bs-sub"), b.author || " ", dir, immediate);
		const status = b.status ? opts.statusLabel?.(b.status) : "Suggested";
		swapLine($(".bs-year"), [b.year, status].filter(Boolean).join(" · "), dir, immediate);
		updateTabIndicator();
	}

	function updateTabIndicator() {
		if (!root || active < 0 || !books[active]) return;
		const st = books[active].status || "";
		let activeBtn = null;
		root.querySelectorAll(".bs-tab").forEach((btn) => {
			const match = btn.dataset.status === st || (!st && btn.dataset.status === "");
			btn.classList.toggle("active", match);
			if (match) activeBtn = btn;
		});
		const ind = $(".bs-tab-ind");
		if (activeBtn) {
			// the first placement jumps straight there; later ones slide, like the pen
			const first = ind.style.opacity !== "1";
			if (first) ind.style.transition = "none";
			ind.style.opacity = "1";
			ind.style.width = `${activeBtn.offsetWidth}px`;
			ind.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
			if (first) {
				void ind.offsetWidth;
				ind.style.transition = "";
			}
		}
	}

	function jumpTo(idx) {
		const cur = mod(Math.round(T), N);
		let diff = idx - cur;
		if (diff > N / 2) diff -= N;
		if (diff < -N / 2) diff += N;
		T = Math.round(T) + diff;
	}

	function open() {
		if (active >= 0 && !isOpen) openDetail(books[active]);
	}

	/* ---------- the book's sheet: unfolds from the cover, poster revealed in ink (the pen's detail view) ---------- */

	const BLOB_DELAYS = [0, 120, 220, 300, 360, 420, 180];
	let isOpen = false, isClosing = false, detailAnims = [], inkRaf = 0, blobRadii = [], openBook = null, returnFocus = null;
	const sheet = () => document.getElementById("bs-detail");

	// The open cover's outline on screen, from the pen's perspective formula (a 3D-rotated face's
	// getBoundingClientRect is unreliable). The pen's shelf filled the screen; this one sits on the
	// page, so its centre comes from where the stage is.
	function coverRect() {
		const st = root.querySelector(".bs-stage").getBoundingClientRect();
		const zTotal = 0.2 * H + (ws / 2 - 0.5);
		const pScale = PERSPECTIVE / (PERSPECTIVE - zTotal);
		const pw = d * pScale;
		const ph = H * pScale;
		const cx = st.left + st.width / 2;
		const cy = st.top + st.height / 2 - 0.025 * H * pScale;
		return {
			top: Math.max(0, cy - ph / 2),
			left: Math.max(0, cx - pw / 2),
			right: Math.max(0, innerWidth - (cx + pw / 2)),
			bottom: Math.max(0, innerHeight - (cy + ph / 2)),
			cx,
			cy,
		};
	}

	function fillSheet(b) {
		const el = sheet();
		el.querySelector(".bs-d-sub").textContent = b.author || " ";
		el.querySelector(".bs-d-title").textContent = b.title;
		const lang = { ar: "Arabic", en: "English", other: "Other language" }[b.lang];
		el.querySelector(".bs-d-meta").textContent = [
			b.year,
			b.pages ? `${b.pages} pages` : null,
			lang,
			b.status ? opts.statusLabel?.(b.status) : "Suggested",
		].filter(Boolean).join(" / ");
		const text = el.querySelector(".bs-d-text");
		text.textContent = b.notes || "";
		// a description from Open Library, if this book has none of my notes
		if (!b.notes && opts.describe) {
			opts.describe(b).then((d) => { if (d && openBook === b) text.textContent = d; }).catch(() => {});
		}
		const main = el.querySelector(".bs-d-main");
		main.textContent = b.id ? "Edit details" : "Add to my books";
		const link = el.querySelector(".bs-d-link");
		link.textContent = b.olKey ? "Open Library ↗" : "";
		link.href = b.olKey ? `https://openlibrary.org${b.olKey}` : "#";
		el.querySelector(".bs-d-svg").style.setProperty("--c", b.color || hashColor(b.title));
		const img = el.querySelector(".bs-d-img");
		if (b.image) img.setAttribute("href", b.image);
		else img.removeAttribute("href");
	}

	function openDetail(b) {
		if (isOpen || isClosing) return;
		const el = sheet();
		if (!el) return opts.onOpen?.(b);
		isOpen = true;
		openBook = b;
		T = Math.round(T);
		returnFocus = document.activeElement;
		fillSheet(b);

		const blobs = [...el.querySelectorAll(".bs-blob")];
		blobRadii = blobs.map(() => 0);
		blobs.forEach((c) => c.setAttribute("r", "0"));
		cancelAnimationFrame(inkRaf);

		const rect = coverRect();
		el.scrollTop = 0;
		el.style.visibility = "visible";
		el.setAttribute("aria-hidden", "false");
		el.style.transformOrigin = `${rect.cx}px ${rect.cy}px`;
		document.documentElement.classList.add("bs-sheet-open");

		const reduced = isReduced();
		detailAnims.forEach((a) => a.cancel());
		detailAnims = [];

		// the sheet unfolds from the tilted cover
		detailAnims.push(el.animate([
			{ clipPath: `inset(${rect.top}px ${rect.right}px ${rect.bottom}px ${rect.left}px round 2px)`, transform: "rotate(-4.5deg)" },
			{ clipPath: "inset(0px 0px 0px 0px round 0px)", transform: "rotate(0deg)" },
		], { duration: reduced ? 1 : 1050, easing: "cubic-bezier(.76,0,.18,1)", fill: "both" }));

		// masked lines rise
		[...el.querySelectorAll(".bs-d-rise")].forEach((line, i) => {
			detailAnims.push(line.animate([{ transform: "translateY(110%)" }, { transform: "translateY(0%)" }], {
				duration: reduced ? 1 : 900, delay: reduced ? 0 : 620 + i * 75, easing: "cubic-bezier(.2,.8,.2,1)", fill: "both",
			}));
		});
		detailAnims.push(el.querySelector(".bs-d-close").animate([{ opacity: 0 }, { opacity: 1 }], {
			duration: reduced ? 1 : 400, delay: reduced ? 0 : 700, fill: "both",
		}));

		// the cover appears in spreading ink
		const inkStart = performance.now() + (reduced ? -5000 : 520);
		const tick = (now) => {
			const elapsed = now - inkStart;
			blobs.forEach((c, i) => {
				const p = Math.max(0, Math.min(1, (elapsed - BLOB_DELAYS[i]) / 1250));
				const r = (1 - Math.pow(1 - p, 3)) * 620;
				blobRadii[i] = r;
				c.setAttribute("r", r.toFixed(1));
			});
			if (elapsed < 2400 && isOpen && !isClosing) inkRaf = requestAnimationFrame(tick);
		};
		inkRaf = requestAnimationFrame(tick);
		setTimeout(() => el.querySelector(".bs-d-close").focus({ preventScroll: true }), reduced ? 0 : 700);
	}

	function closeDetail(after) {
		if (!isOpen || isClosing) return;
		isClosing = true;
		cancelAnimationFrame(inkRaf);
		const el = sheet();
		const rect = coverRect();
		el.style.transformOrigin = `${rect.cx}px ${rect.cy}px`;
		const reduced = isReduced();
		const dur = reduced ? 1 : 780;

		// 1. the text drops away and the close button fades, so the sheet is clean paper again
		[...el.querySelectorAll(".bs-d-rise")].forEach((line) => {
			detailAnims.push(line.animate([{ transform: "translateY(0%)" }, { transform: "translateY(110%)" }], {
				duration: reduced ? 1 : 240, easing: "cubic-bezier(.4,0,.2,1)", fill: "both",
			}));
		});
		detailAnims.push(el.querySelector(".bs-d-close").animate([{ opacity: 1 }, { opacity: 0 }], { duration: reduced ? 1 : 200, fill: "both" }));

		// 2. the ink pulls back
		const blobs = [...el.querySelectorAll(".bs-blob")];
		const from = [...blobRadii];
		const start = performance.now();
		const back = (now) => {
			const p = Math.min(1, (now - start) / (reduced ? 1 : 280));
			blobs.forEach((c, i) => {
				blobRadii[i] = from[i] * (1 - p * p);
				c.setAttribute("r", blobRadii[i].toFixed(1));
			});
			if (p < 1 && isClosing) inkRaf = requestAnimationFrame(back);
		};
		inkRaf = requestAnimationFrame(back);

		// 3. the sheet folds back onto the cover and 4. dissolves into it
		const fold = el.animate([
			{ clipPath: "inset(0px 0px 0px 0px round 0px)", transform: "rotate(0deg)" },
			{ clipPath: `inset(${rect.top}px ${rect.right}px ${rect.bottom}px ${rect.left}px round 2px)`, transform: "rotate(-4.5deg)" },
		], { duration: dur, easing: "cubic-bezier(.76,0,.18,1)", fill: "both" });
		const fade = el.animate([{ opacity: 1 }, { opacity: 0 }], {
			duration: reduced ? 1 : 300, delay: reduced ? 0 : dur - 300, easing: "ease-out", fill: "both",
		});
		detailAnims.push(fold, fade);

		fold.onfinish = () => {
			el.style.visibility = "hidden";
			el.setAttribute("aria-hidden", "true");
			detailAnims.forEach((a) => a.cancel());
			detailAnims = [];
			isOpen = false;
			isClosing = false;
			document.documentElement.classList.remove("bs-sheet-open");
			const b = openBook;
			openBook = null;
			if (after) after(b);
			else (returnFocus && document.contains(returnFocus) ? returnFocus : root.querySelector(".bs-open")).focus({ preventScroll: true });
		};
	}

	function wireSheet() {
		const el = sheet();
		if (!el) return;
		el.querySelector(".bs-d-close").addEventListener("click", () => closeDetail());
		el.querySelector(".bs-d-main").addEventListener("click", () => {
			const b = openBook;
			if (!b) return;
			// fold the sheet back, then go on to the details or the add dialog
			closeDetail(() => (b.id ? opts.onEdit?.(b) : opts.onAdd?.(b)));
		});
		document.addEventListener("keydown", (e) => {
			if (e.key === "Escape" && isOpen) {
				e.preventDefault();
				closeDetail();
			}
		});
	}

	/* ---------- input ---------- */

	function wire() {
		const shelf = $(".bs-shelf");
		wireSheet();
		$(".bs-prev").addEventListener("click", () => (T = Math.round(T) - 1));
		$(".bs-next").addEventListener("click", () => (T = Math.round(T) + 1));
		$(".bs-open").addEventListener("click", open);
		root.querySelectorAll(".bs-tab").forEach((btn) =>
			btn.addEventListener("click", () => {
				const st = btn.dataset.status;
				const idx = books.findIndex((b) => (st ? b.status === st : !b.status));
				if (idx >= 0) jumpTo(idx);
			})
		);

		// keys only while the shelf has focus, so the page's own arrow-key scrolling still works
		shelf.addEventListener("keydown", (e) => {
			if (e.key === "ArrowLeft") { e.preventDefault(); T = Math.round(T) - 1; }
			if (e.key === "ArrowRight") { e.preventDefault(); T = Math.round(T) + 1; }
			if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
		});

		// sideways wheel / trackpad swipe moves the shelf; an up-down wheel still scrolls the page
		shelf.addEventListener("wheel", (e) => {
			if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) && !e.shiftKey) return;
			e.preventDefault();
			const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
			T += (delta / (ws + gap)) * 0.5;
			clearTimeout(wheelTimer);
			wheelTimer = setTimeout(() => { if (!dragging) T = Math.round(T); }, 160);
		}, { passive: false });

		shelf.addEventListener("pointerdown", (e) => {
			if (e.button !== 0 || isOpen) return;
			dragging = true;
			moved = false;
			dragStartX = e.clientX;
			dragStartT = T;
		});
		shelf.addEventListener("pointerenter", () => (pointerIn = true));
		shelf.addEventListener("pointerleave", () => (pointerIn = false));
		addEventListener("pointermove", (e) => {
			const r = shelf.getBoundingClientRect();
			mx = e.clientX - r.left;
			my = e.clientY - r.top;
			if (dragging) {
				const dx = e.clientX - dragStartX;
				if (Math.abs(dx) > 5) moved = true;
				if (moved) T = dragStartT - dx / (ws + gap);
			}
		});
		const endDrag = () => {
			if (!dragging) return;
			dragging = false;
			if (moved) {
				T = Math.round(T);
				suppressClick = true;
				setTimeout(() => (suppressClick = false), 40);
			}
		};
		addEventListener("pointerup", endDrag);
		addEventListener("pointercancel", endDrag);
		addEventListener("resize", measure);
		// tab widths change when the fonts arrive
		document.fonts?.ready.then(updateTabIndicator);

		// only animate while the shelf is on screen
		new IntersectionObserver(([en]) => {
			visible = en.isIntersecting;
			if (visible && !raf) { lastTime = performance.now(); raf = requestAnimationFrame(frame); }
		}).observe(root);
	}

	/* ---------- the loop ---------- */

	function frame(now) {
		raf = 0;
		if (!visible || !N || root.hidden) return;
		const dt = Math.min(0.05, (now - lastTime) / 1000);
		lastTime = now;
		const reduced = isReduced();

		// spring scroll toward the target
		if (reduced) s = T;
		else {
			const k = dragging ? 18 : 5.2;
			s += (T - s) * (1 - Math.exp(-k * dt));
			if (Math.abs(T - s) < 1e-4) s = T;
		}
		if (Math.abs(s) > TOTAL * 4) {
			const shift = Math.trunc(s / TOTAL) * TOTAL;
			s -= shift;
			T -= shift;
		}

		const cur = mod(Math.round(s), N);
		if (cur !== active) setActive(cur, T - s >= 0 ? 1 : -1, active === -1);

		// lean toward the cursor while it's on the open cover
		const cyShelf = root.querySelector(".bs-shelf").clientHeight / 2;
		const onCover = !isOpen && pointerIn && Math.abs(T - s) < 0.3 && Math.abs(mx - W / 2) < 0.55 * d && Math.abs(my - cyShelf) < 0.55 * H;
		const tY = onCover ? ((mx - W / 2) / (0.55 * d)) * 9 : pointerIn ? ((mx - W / 2) / W) * 5 : 0;
		const tX = onCover ? -((my - cyShelf) / (H / 2)) * 6 : 0;
		const a = reduced ? 1 : 1 - Math.exp(-7 * dt);
		tiltX += (tX - tiltX) * a;
		tiltY += (tY - tiltY) * a;
		root.classList.toggle("on-cover", onCover);

		const cull = W / 2 + 1.5 * d;
		const liftA = reduced ? 1 : 1 - Math.exp(-12 * dt);
		for (const t of tapes) {
			const r = relIndex(t.v, s);
			const x = F(r);
			if (Math.abs(x) > cull) { t.el.style.visibility = "hidden"; continue; }
			t.el.style.visibility = "visible";
			const lifted = hover === t.v && Math.abs(r) > 0.5;
			t.lift += ((lifted ? 1 : 0) - t.lift) * liftA;
			const o = smoothstep(Math.max(0, 1 - Math.abs(r)));
			const ry = -90 * o + tiltY * o;
			const rx = tiltX * o;
			const rz = -4.5 * o;
			const tz = o * 0.2 * H;
			const ty = -o * 0.025 * H - t.lift * 0.045 * H;
			t.el.style.transform =
				`translate3d(${x.toFixed(2)}px, ${ty.toFixed(2)}px, ${tz.toFixed(2)}px) ` +
				`rotateZ(${rz.toFixed(2)}deg) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
			t.el.style.zIndex = Math.round(100 - Math.abs(r) * 4);
			t.sp.style.setProperty("--shade", (o * 0.55).toFixed(3));
			t.cv.style.setProperty("--shade", ((1 - o) * 0.5).toFixed(3));
			t.cv.style.visibility = o > 0.01 ? "visible" : "hidden";
		}

		const openScale = isOpen ? 0 : smoothstep(Math.max(0, 1 - Math.abs(T - s) * 3));
		const openBtn = $(".bs-open");
		openBtn.style.transform = `scale(${openScale.toFixed(3)})`;
		openBtn.style.pointerEvents = openScale > 0.5 ? "auto" : "none";

		raf = requestAnimationFrame(frame);
	}

	/* ---------- public ---------- */

	/* render(section, items, { onOpen(book), statusLabel(status) })
	   items: [{ id?, title, author, year, image, color, status? }] — mine (with status) and suggested */
	function render(section, items, options) {
		const first = root !== section;
		root = section;
		opts = options || {};
		if (first) wire();
		// rebuild only when the books themselves change
		const next = items.map((b) => [b.id || b.title, b.image, b.color, b.status].join("~")).join("|");
		if (next !== key) {
			key = next;
			books_prev = books;
			books = items.slice();
			build();
		}
		// tab labels follow the list's own words
		root.querySelectorAll(".bs-tab").forEach((btn) => {
			const st = btn.dataset.status;
			btn.textContent = st ? opts.statusLabel?.(st) || st : "Suggested";
			btn.hidden = !books.some((b) => (st ? b.status === st : !b.status));
		});
		measure();
		if (!raf && visible) { lastTime = performance.now(); raf = requestAnimationFrame(frame); }
	}

	window.BookShelf = { render };
})();
