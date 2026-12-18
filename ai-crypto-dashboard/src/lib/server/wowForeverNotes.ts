/**
 * Server-side WoW: Forever change notes (EXWIND Russian feed + cache).
 * EXWIND publishes localized Blizzard posts for the WoW: Forever game feed.
 */

export interface WowForeverNote {
	title: string;
	url: string;
	summary: string;
	publishedAt: string | null;
	author: string | null;
}

export const WOW_FOREVER_NOTES_SOURCE_URL = 'https://exwind.net/ruRU/?game=forever';

const EXWIND_ORIGIN = 'https://exwind.net';
const CACHE_DURATION = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10 * 1000;
const MAX_NOTES = 10;

const NAMED_ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
	laquo: '«',
	raquo: '»',
	mdash: '—',
	ndash: '–',
	hellip: '…',
	rsquo: '’',
	lsquo: '‘',
	ldquo: '“',
	rdquo: '”'
};

let notesCache: { data: WowForeverNote[]; timestamp: number } | null = null;

export async function getWowForeverNotes(limit = 3): Promise<WowForeverNote[]> {
	const capped = Math.min(Math.max(Math.trunc(limit), 1), MAX_NOTES);
	const now = Date.now();

	if (notesCache && now - notesCache.timestamp < CACHE_DURATION) {
		return notesCache.data.slice(0, capped);
	}

	try {
		const notes = await fetchWowForeverNotes();
		if (notes.length > 0) {
			notesCache = { data: notes, timestamp: now };
			return notes.slice(0, capped);
		}
		console.warn('EXWIND WoW: Forever feed returned no change notes.');
	} catch (error) {
		console.error('Failed to fetch EXWIND WoW: Forever feed:', error);
	}

	return notesCache ? notesCache.data.slice(0, capped) : [];
}

async function fetchWowForeverNotes(): Promise<WowForeverNote[]> {
	const response = await fetch(WOW_FOREVER_NOTES_SOURCE_URL, {
		headers: {
			Accept: 'text/html,application/xhtml+xml',
			'Accept-Language': 'ru-RU,ru;q=0.9',
			'User-Agent': 'Mozilla/5.0 (compatible; crypto-dashboard/1.0)'
		},
		signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
	});

	if (!response.ok) {
		throw new Error(`EXWIND WoW: Forever feed HTTP ${response.status}`);
	}

	const notes = parseWowForeverNotes(await response.text());
	if (notes.length === 0) {
		throw new Error('EXWIND WoW: Forever feed has no matching articles');
	}
	return notes;
}

export function parseWowForeverNotes(html: string, limit = MAX_NOTES): WowForeverNote[] {
	const capped = Math.min(Math.max(Math.trunc(limit), 1), MAX_NOTES);
	const notes: WowForeverNote[] = [];
	const articles = html.matchAll(/<article\b[^>]*>[\s\S]*?<\/article>/gi);

	for (const match of articles) {
		const article = match[0];
		const openingTag = article.slice(0, article.indexOf('>') + 1);
		if (!/\bclass\s*=\s*["'][^"']*\blq-post\b[^"']*["']/i.test(openingTag)) {
			continue;
		}
		const gameMatch = openingTag.match(/\bdata-game\s*=\s*["']([^"']+)["']/i);
		if (gameMatch && gameMatch[1] !== 'forever') {
			continue;
		}

		const titleMatch = article.match(
			/<h2\b[^>]*class\s*=\s*["'][^"']*\blq-post__title\b[^"']*["'][^>]*>[\s\S]*?<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i
		);
		if (!titleMatch) {
			continue;
		}

		const url = toSafeExwindUrl(titleMatch[1]);
		const title = cleanText(titleMatch[2]);
		if (!url || !title) {
			continue;
		}

		const summaryMatch = article.match(
			/<p\b[^>]*class\s*=\s*["'][^"']*\blq-post__say\b[^"']*["'][^>]*>([\s\S]*?)<\/p>/i
		);
		const timeMatch = article.match(/\bdatetime\s*=\s*["']([^"']+)["']/i);
		const authorMatch = article.match(
			/<b\b[^>]*class\s*=\s*["'][^"']*\blq-post__who\b[^"']*["'][^>]*>([\s\S]*?)<\/b>/i
		);
		const publishedAt = timeMatch ? timeMatch[1] : null;

		notes.push({
			title,
			url,
			summary: summaryMatch ? cleanText(summaryMatch[1]) : '',
			publishedAt: publishedAt && !Number.isNaN(Date.parse(publishedAt)) ? publishedAt : null,
			author: authorMatch ? cleanText(authorMatch[1]) || null : null
		});

		if (notes.length >= capped) {
			break;
		}
	}

	return notes;
}

function toSafeExwindUrl(rawHref: string): string | null {
	try {
		const url = new URL(decodeHtmlEntities(rawHref), EXWIND_ORIGIN);
		if (
			url.origin !== EXWIND_ORIGIN ||
			!url.pathname.startsWith('/ruRU/post/') ||
			!url.pathname.endsWith('/')
		) {
			return null;
		}
		return url.toString();
	} catch {
		return null;
	}
}

function cleanText(value: string): string {
	return (
		decodeHtmlEntities(value.replace(/<[^>]*>/g, ' '))
			// EXWIND adds image/video dimensions and file size to card excerpts.
			.replace(
				/(^|\s)(?:изображение|видео)\s+\d+\s*[×x]\s*\d+\s+[\d.,]+\s*(?:KB|MB|GB|КБ|МБ|ГБ)(?=\s|$)/gi,
				' '
			)
			.replace(/\s+/g, ' ')
			.trim()
	);
}

function decodeHtmlEntities(value: string): string {
	return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
		if (code.startsWith('#x') || code.startsWith('#X')) {
			return decodeCodePoint(Number.parseInt(code.slice(2), 16), entity);
		}
		if (code.startsWith('#')) {
			return decodeCodePoint(Number.parseInt(code.slice(1), 10), entity);
		}
		return NAMED_ENTITIES[code.toLowerCase()] ?? entity;
	});
}

function decodeCodePoint(codePoint: number, fallback: string): string {
	if (!Number.isInteger(codePoint) || codePoint < 0 || codePoint > 0x10ffff) {
		return fallback;
	}
	return String.fromCodePoint(codePoint);
}
