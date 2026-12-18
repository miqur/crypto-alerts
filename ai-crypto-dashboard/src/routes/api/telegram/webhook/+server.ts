import type { RequestHandler } from '@sveltejs/kit';
import { createHash, timingSafeEqual } from 'node:crypto';
import { env } from '$env/dynamic/private';
import { handleTelegramCommand } from '$lib/server/telegramCommandRouter';
import { isAllowedTelegramChat, sendTelegramMessage } from '$lib/server/telegram';

/**
 * Telegram webhook setup:
 * POST https://api.telegram.org/bot<TOKEN>/setWebhook
 * Body (application/json):
 * { "url": "https://your-domain.com/api/telegram/webhook" }
 */

interface TelegramWebhookUpdate {
	update_id?: number;
	message?: {
		text?: string;
		chat?: {
			id?: number;
		};
	};
}

function secretMatches(received: string | null, expected: string): boolean {
	if (!received) {
		return false;
	}
	const receivedHash = createHash('sha256').update(received, 'utf8').digest();
	const expectedHash = createHash('sha256').update(expected, 'utf8').digest();
	return timingSafeEqual(receivedHash, expectedHash);
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
	});
}

export const POST: RequestHandler = async ({ request }) => {
	const expectedSecret = env.TELEGRAM_WEBHOOK_SECRET?.trim();
	if (!expectedSecret) {
		console.error('Telegram webhook rejected: TELEGRAM_WEBHOOK_SECRET is not configured.');
		return jsonResponse({ ok: false, error: 'Webhook is not configured' }, 503);
	}

	const receivedSecret = request.headers.get('x-telegram-bot-api-secret-token');
	if (!secretMatches(receivedSecret, expectedSecret)) {
		return jsonResponse({ ok: false, error: 'Unauthorized' }, 401);
	}

	let payload: TelegramWebhookUpdate;
	try {
		payload = (await request.json()) as TelegramWebhookUpdate;
	} catch {
		return jsonResponse({ ok: true }, 200);
	}

	const text = payload.message?.text?.trim();
	const chatId = payload.message?.chat?.id;
	if (!text || typeof chatId !== 'number') {
		// Ignore unknown/invalid payloads safely.
		return jsonResponse({ ok: true }, 200);
	}
	if (!isAllowedTelegramChat(chatId)) {
		return jsonResponse({ ok: true }, 200);
	}

	const { command, reply, parseMode, replyMarkup } = await handleTelegramCommand(text, chatId);
	console.log(`Telegram command incoming: ${command} from chat=${chatId}`);

	const sent = await sendTelegramMessage(reply, chatId, { parseMode, replyMarkup });
	console.log(`Telegram response sent: command=${command}, chat=${chatId}, ok=${sent}`);
	return jsonResponse({ ok: true }, 200);
};
