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

	function spineFace(b) {
		const sp = document.createElement("div");
		sp.className = "face sp";
		sp.style.setProperty("--c", b.color || hashColor(b.title));
		const t = document.createElement("span");
		t.className = "sp-title";
		t.textContent = b.title;
		t.dir = "auto";
		const a = document.createElement("span");
		a.className = "sp-author";
		a.textContent = b.author || "";
		a.dir = "auto";
		sp.append(t, a);
		return sp;
	}

	function coverFace(b) {
		const cv = document.createElement("div");
		cv.className = "face cv";
		cv.style.setProperty("--c", b.color || hashColor(b.title));
		if (b.image) cv.style.backgroundImage = `url("${b.image.replace(/"/g, "%22")}")`;
		else {
			const t = document.createElement("span");
			t.className = "cv-title";
			t.textContent = b.title;
			t.dir = "auto";
			cv.append(t);
		}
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
					if (suppressClick) return;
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
		if (active >= 0) opts.onOpen?.(books[active]);
	}

	/* ---------- input ---------- */

	function wire() {
		const shelf = $(".bs-shelf");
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
			if (e.button !== 0) return;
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
		const onCover = pointerIn && Math.abs(T - s) < 0.3 && Math.abs(mx - W / 2) < 0.55 * d && Math.abs(my - cyShelf) < 0.55 * H;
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

		const openScale = smoothstep(Math.max(0, 1 - Math.abs(T - s) * 3));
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
