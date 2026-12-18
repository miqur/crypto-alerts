import type { AlertFeatures, SentimentLabel } from '$lib/alerts/buildFeatures';
import { generateAIResponseWithMeta } from '$lib/server/ai/provider';

export interface NewsSentimentAIResult {
	sentiment: SentimentLabel;
	confidence: number;
	model?: string;
}

export interface SignalEvaluationAIResult {
	strength: 'weak' | 'medium' | 'strong';
	explanation: string;
	model?: string;
}

export async function getNewsSentimentFromAI(headlines: string[]): Promise<NewsSentimentAIResult> {
	const safeHeadlines = headlines.slice(0, 5);
	if (safeHeadlines.length === 0) {
		return { sentiment: 'neutral', confidence: 0.5 };
	}

	const prompt = [
		'You are a crypto market sentiment classifier.',
		'Analyze these headlines and return JSON only.',
		'Required JSON format: {"sentiment":"bullish|bearish|neutral","confidence":0.0}',
		`Headlines: ${JSON.stringify(safeHeadlines)}`
	].join('\n');

	try {
		const ai = await generateAIResponseWithMeta(prompt);
		const parsed = parseJsonFromText(ai.content);
		if (!parsed || typeof parsed !== 'object') {
			return { sentiment: 'neutral', confidence: 0.5 };
		}

		const record = parsed as Record<string, unknown>;
		const sentiment = normalizeSentiment(record.sentiment);
		const confidence = normalizeConfidence(record.confidence);
		return { sentiment, confidence, model: ai.model };
	} catch (error) {
		console.warn('AI sentiment request failed; using neutral fallback.', error);
		return { sentiment: 'neutral', confidence: 0.5 };
	}
}

export async function aiEvaluateSignal(
	coin: string,
	features: AlertFeatures
): Promise<SignalEvaluationAIResult> {
	const payload = {
		coin,
		priceChange: features.priceChange24h,
		volatility: features.volatility,
		sentiment: features.sentiment,
		confidence: features.sentimentConfidence
	};
	const prompt = [
		'You are a crypto signal evaluator.',
		'Given the following structured data, classify signal strength and explain in one short sentence.',
		'Return JSON only.',
		'Required JSON format: {"strength":"weak|medium|strong","explanation":"..."}',
		`Data: ${JSON.stringify(payload)}`
	].join('\n');

	const ai = await generateAIResponseWithMeta(prompt);
	const parsed = parseJsonFromText(ai.content);
	if (!parsed || typeof parsed !== 'object') {
		throw new Error('AI signal evaluation returned invalid JSON');
	}

	const record = parsed as Record<string, unknown>;
	const strength = normalizeStrength(record.strength);
	const explanation = normalizeExplanation(record.explanation);

	if (!strength || !explanation) {
		throw new Error('AI signal evaluation missing required fields');
	}

	return { strength, explanation, model: ai.model };
}

function parseJsonFromText(text: string): unknown | null {
	try {
		return JSON.parse(text);
	} catch {
		const start = text.indexOf('{');
		const end = text.lastIndexOf('}');
		if (start === -1 || end === -1 || end <= start) {
			return null;
		}

		try {
			return JSON.parse(text.slice(start, end + 1));
		} catch {
			return null;
		}
	}
}

function normalizeSentiment(value: unknown): SentimentLabel {
	if (value === 'bullish' || value === 'bearish' || value === 'neutral') {
		return value;
	}
	return 'neutral';
}

function normalizeConfidence(value: unknown): number {
	const numeric = Number(value);
	if (!Number.isFinite(numeric)) {
		return 0.5;
	}
	if (numeric < 0) return 0;
	if (numeric > 1) return 1;
	return numeric;
}

function normalizeStrength(value: unknown): 'weak' | 'medium' | 'strong' | null {
	if (value === 'weak' || value === 'medium' || value === 'strong') {
		return value;
	}
	return null;
}

function normalizeExplanation(value: unknown): string | null {
	if (typeof value !== 'string') {
		return null;
	}
	const clean = value.trim();
	return clean.length > 0 ? clean : null;
}
