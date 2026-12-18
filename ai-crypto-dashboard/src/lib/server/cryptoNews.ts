/**
 * Server-side crypto news (CryptoPanic + cache). Shared by /api/news, Telegram, scheduler.
 */

export interface NewsItem {
	title: string;
	url: string;
	source: string;
	published_at: string;
}

let newsCache: { data: NewsItem[]; timestamp: number } | null = null;
const CACHE_DURATION = 5 * 60 * 1000;

interface CryptoPanicItem {
	title: string;
	url: string;
	source?: { title: string };
	published_at: string;
}

async function fetchFromCryptoPanic(): Promise<NewsItem[] | null> {
	const response = await fetch(
		'https://cryptopanic.com/api/v1/posts/?auth_token=free&public=true&limit=10'
	);

	if (!response.ok) {
		return null;
	}

	const data = (await response.json()) as { results?: CryptoPanicItem[] };
	const results = data.results ?? [];
	if (results.length === 0) {
		return null;
	}

	return results.map((item) => ({
		title: item.title,
		url: item.url,
		source: item.source?.title || 'Unknown',
		published_at: item.published_at
	}));
}

export async function getServerCryptoNews(limit = 10): Promise<NewsItem[]> {
	const capped = Math.min(Math.max(limit, 1), 20);
	const now = Date.now();

	if (newsCache && now - newsCache.timestamp < CACHE_DURATION) {
		return newsCache.data.slice(0, capped);
	}

	try {
		const fromApi = await fetchFromCryptoPanic();
		if (fromApi && fromApi.length > 0) {
			newsCache = { data: fromApi, timestamp: now };
			return fromApi.slice(0, capped);
		}
		console.warn('CryptoPanic API returned no usable news.');
	} catch (error) {
		console.warn('CryptoPanic API failed; keeping last known news if available.', error);
	}

	return newsCache ? newsCache.data.slice(0, capped) : [];
}
