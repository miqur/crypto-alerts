/**
 * Telegram Bot Setup Instructions:
 * 1. Create a bot via @BotFather on Telegram
 * 2. Get BOT_TOKEN from BotFather
 * 3. Get CHAT_ID by messaging @userinfobot on Telegram
 * 4. Add to your .env file:
 *    TELEGRAM_BOT_TOKEN=your_bot_token_here
 *    TELEGRAM_CHAT_ID=your_chat_id_here
 */

import { createHash } from 'node:crypto';
import { env } from '$env/dynamic/private';

interface TelegramResponse {
	ok: boolean;
	result?: unknown;
	description?: string;
}

export type TelegramParseMode = 'HTML';

/** Убрать reply-клавиатуру у клиента (после того как она больше не нужна). */
export type TelegramReplyMarkup = {
	remove_keyboard: true;
	selective?: boolean;
};

const TELEGRAM_MENU_REGISTERED_KEY = '__cryptoTelegramSetMyCommandsDone__';
const TELEGRAM_WEBHOOK_REGISTERED_KEY = '__cryptoTelegramSetWebhookDone__';
const TELEGRAM_WEBHOOK_SECRET_PATTERN = /^[A-Za-z0-9_-]{1,256}$/;

export function getTelegramReplyKeyboardRemove(): TelegramReplyMarkup {
	return { remove_keyboard: true };
}

export function isAllowedTelegramChat(chatId: number): boolean {
	const raw = [env.TELEGRAM_ALLOWED_CHAT_IDS ?? '', env.TELEGRAM_CHAT_ID ?? ''].join(',');
	const allowedIds = raw
		.split(/[,\s]+/)
		.map((value) => value.trim())
		.filter((value) => value.length > 0)
		.map((value) => Number(value))
		.filter((value) => Number.isSafeInteger(value));
	return allowedIds.includes(chatId);
}

export function getTelegramWebhookSecret(): string | null {
	const configuredSecret = env.TELEGRAM_WEBHOOK_SECRET?.trim();
	if (configuredSecret && TELEGRAM_WEBHOOK_SECRET_PATTERN.test(configuredSecret)) {
		return configuredSecret;
	}
	const botToken = env.TELEGRAM_BOT_TOKEN?.trim();
	if (!botToken) {
		return null;
	}
	return createHash('sha256').update(`crypto-dashboard-webhook:${botToken}`).digest('hex');
}

export function ensureTelegramWebhookConfigured(): void {
	const g = globalThis as typeof globalThis & Record<string, boolean | undefined>;
	if (g[TELEGRAM_WEBHOOK_REGISTERED_KEY]) {
		return;
	}
	g[TELEGRAM_WEBHOOK_REGISTERED_KEY] = true;
	void registerTelegramWebhook().catch((err) => {
		console.error('Telegram setWebhook failed:', err);
	});
}

async function registerTelegramWebhook(): Promise<void> {
	const botToken = env.TELEGRAM_BOT_TOKEN?.trim();
	const secret = getTelegramWebhookSecret();
	const baseUrl = (env.APP_BASE_URL?.trim() || env.RENDER_EXTERNAL_URL?.trim() || '').replace(
		/\/+$/,
		''
	);
	if (!botToken || !secret || !baseUrl) {
		console.warn(
			'Telegram setWebhook skipped: TELEGRAM_BOT_TOKEN and a public base URL are required.'
		);
		return;
	}

	const response = await fetch(`https://api.telegram.org/bot${botToken}/setWebhook`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			url: `${baseUrl}/api/telegram/webhook`,
			secret_token: secret,
			allowed_updates: ['message']
		}),
		signal: AbortSignal.timeout(10_000)
	});

	const data = (await response.json()) as TelegramResponse;
	if (!data.ok) {
		console.error('Telegram setWebhook error:', data.description);
		return;
	}
	console.log('Telegram webhook registered (setWebhook).');
}

export function ensureTelegramBotMenuConfigured(): void {
	const g = globalThis as typeof globalThis & Record<string, boolean | undefined>;
	if (g[TELEGRAM_MENU_REGISTERED_KEY]) {
		return;
	}
	g[TELEGRAM_MENU_REGISTERED_KEY] = true;
	void registerTelegramBotCommands().catch((err) => {
		console.error('Telegram setMyCommands failed:', err);
	});
}

async function registerTelegramBotCommands(): Promise<void> {
	const botToken = env.TELEGRAM_BOT_TOKEN?.trim();
	if (!botToken) {
		console.warn('Telegram setMyCommands skipped: TELEGRAM_BOT_TOKEN is missing.');
		return;
	}

	const commands = [
		{ command: 'start', description: '👋 Справка и список команд' },
		{ command: 'help', description: '📖 Все команды одним сообщением' },
		{ command: 'status', description: '📊 Статус рынка (BTC, ETH, тренд)' },
		{ command: 'alerts', description: '🚨 Топ сигналов по рынку' },
		{ command: 'btc', description: '₿ Курс и импульс Bitcoin' },
		{ command: 'news', description: '📰 Топ-5 новостей крипторынка' },
		{
			command: 'forever_notes',
			description: '📜 forever-notes — последние изменения WoW: Forever'
		},
		{ command: 'currency', description: '💱 USD/BYN — курсы НБРБ и банков' },
		{ command: 'healthz', description: '✅ Доступность сервиса' },
		{ command: 'llm', description: '🤖 Универсальный ИИ: /llm ваш вопрос' }
	];

	const response = await fetch(`https://api.telegram.org/bot${botToken}/setMyCommands`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ commands })
	});

	const data: TelegramResponse = await response.json();
	if (!data.ok) {
		console.error('Telegram setMyCommands error:', data.description);
		return;
	}
	console.log('Telegram bot commands menu registered (setMyCommands).');
}

export type TelegramSendMessageOptions = {
	parseMode?: TelegramParseMode;
	replyMarkup?: TelegramReplyMarkup;
};

export async function sendTelegramMessage(
	text: string,
	chatIdOverride?: string | number,
	options?: TelegramSendMessageOptions
): Promise<boolean> {
	const botToken = env.TELEGRAM_BOT_TOKEN;
	const chatId = chatIdOverride ?? env.TELEGRAM_CHAT_ID;

	if (!botToken || !chatId) {
		console.error(
			'Telegram credentials not configured. Please set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env'
		);
		return false;
	}

	try {
		const body: Record<string, unknown> = {
			chat_id: chatId,
			text
		};
		if (options?.parseMode) {
			body.parse_mode = options.parseMode;
		}
		if (options?.replyMarkup) {
			body.reply_markup = options.replyMarkup;
		}

		const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body)
		});

		const data: TelegramResponse = await response.json();

		if (!data.ok) {
			console.error('Telegram API error:', data.description);
			return false;
		}

		return true;
	} catch (error) {
		console.error('Error sending Telegram message:', error);
		return false;
	}
}
