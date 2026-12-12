/* Builds assets/data/book-shelf.json: well-known books, Arabic and English, with Open Library covers,
   to fill the 3D shelf in Read mode before your own books do. Run:  node tools/book-shelf.js
   — then  node tools/build-sw.js */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

// [title, author] — searched by title and author, and only an exact title match with a cover is kept
const BOOKS = [
	["يوتوبيا", "أحمد خالد توفيق"],
	["عمارة يعقوبيان", "Alaa Al Aswany"],
	["بين القصرين", "نجيب محفوظ"],
	["أولاد حارتنا", "نجيب محفوظ"],
	["عزازيل", "يوسف زيدان"],
	["The Alchemist", "Paulo Coelho"],
	["Nineteen Eighty-Four", "George Orwell"],
	["Dune", "Frank Herbert"],
	["The Little Prince", "Antoine de Saint-Exupéry"],
	["Pride and Prejudice", "Jane Austen"],
	["One Hundred Years of Solitude", "Gabriel García Márquez"],
	["The Hobbit", "J.R.R. Tolkien"],
	["Crime and Punishment", "Fyodor Dostoevsky"],
	["Sapiens", "Yuval Noah Harari"],
	["The Yacoubian Building", "Alaa Al Aswany"],
	["The Old Man and the Sea", "Ernest Hemingway"],
];

const norm = (t) => (t || "").toLowerCase().replace(/\s*\(.*\)\s*$/, "").replace(/[.:]$/, "").trim();

(async () => {
	const out = [];
	for (const [title, author] of BOOKS) {
		const url = `https://openlibrary.org/search.json?title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}&limit=20&fields=key,title,author_name,first_publish_year,cover_i,language`;
		const res = await fetch(url, { headers: { "User-Agent": "my-watch-list book-shelf builder" } });
		const docs = (await res.json()).docs || [];
		const want = norm(title);
		// exact title; an Arabic title may also sit beside its English one ("Utopia يوتوبيا")
		const arabic = /[؀-ۿ]/.test(title);
		const hit =
			docs.find((d) => d.cover_i && norm(d.title) === want) ||
			(arabic ? docs.find((d) => d.cover_i && norm(d.title).includes(want)) : null);
		if (!hit) { console.warn("no cover for", title); continue; }
		// Arabic when the title is (a work's language list also counts its translations)
		const ar = /[\u0600-\u06FF]/.test(hit.title);
		out.push({
			title: hit.title.replace(/\s*\(.*\)\s*$/, ""), // drop "('Imarat Ya'qubyan)"-style transliterations
			author: (hit.author_name || []).slice(0, 1).join(", ").replace(/\s*\(.*?\)/g, ""), // and "(Author)"
			year: hit.first_publish_year || null,
			image: `https://covers.openlibrary.org/b/id/${hit.cover_i}-L.jpg`,
			lang: ar ? "ar" : "en",
			olKey: hit.key, // its Open Library work: link and description on the book's sheet
			kind: "book",
		});
		console.log(hit.title, "—", (hit.author_name || [])[0], hit.first_publish_year);
	}
	const file = path.resolve(__dirname, "../assets/data/book-shelf.json");
	fs.writeFileSync(file, JSON.stringify(out, null, "\t") + "\n");
	console.log(`wrote ${out.length} books to assets/data/book-shelf.json`);
})().catch((e) => { console.error(e); process.exit(1); });
