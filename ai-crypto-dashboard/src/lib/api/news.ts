export interface NewsItem {
	title: string;
	url: string;
	source: string;
	published_at: string;
}

// Cache for news data (short-term cache)
let newsCache: { data: NewsItem[]; timestamp: number } | null = null;
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

export async function getCachedNews(limit = 10): Promise<NewsItem[]> {
	try {
		const now = Date.now();

		// Return cached data if available and fresh
		if (newsCache && now - newsCache.timestamp < CACHE_DURATION) {
			return newsCache.data.slice(0, limit);
		}

		// Fetch from our server-side API (no CORS issues)
		const response = await fetch('/api/news');

		if (!response.ok) {
			throw new Error('Failed to fetch news');
		}

		const news: NewsItem[] = await response.json();
		if (!Array.isArray(news)) {
			throw new Error('Invalid news response');
		}

		if (news.length === 0) {
			return newsCache ? newsCache.data.slice(0, limit) : [];
		}

		// Update cache only with real news, never with placeholder items.
		newsCache = { data: news, timestamp: now };
		return news.slice(0, limit);
	} catch (error) {
		console.error('Error fetching news:', error);
		return newsCache ? newsCache.data.slice(0, limit) : [];
	}
}
