import { createHash, timingSafeEqual } from 'node:crypto';
import type { Handle } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { startAlertScheduler } from '$lib/server/scheduler';
import {
	ensureTelegramBotMenuConfigured,
	ensureTelegramWebhookConfigured
} from '$lib/server/telegram';
import { startTelegramPolling, stopTelegramPolling } from '$lib/server/telegramPolling';

const PUBLIC_PATHS = new Set(['/healthz', '/api/telegram/webhook']);

function safeEqual(left: string, right: string): boolean {
	const leftHash = createHash('sha256').update(left, 'utf8').digest();
	const rightHash = createHash('sha256').update(right, 'utf8').digest();
	return timingSafeEqual(leftHash, rightHash);
}

function hasValidBasicAuth(
	authorizationHeader: string | null,
	expectedUsername: string,
	expectedPassword: string
): boolean {
	if (!authorizationHeader?.startsWith('Basic ')) {
		return false;
	}

	const encoded = authorizationHeader.slice('Basic '.length).trim();
	const decoded = Buffer.from(encoded, 'base64').toString('utf8');
	const separatorIndex = decoded.indexOf(':');
	if (separatorIndex < 0) {
		return false;
	}

	const usernameMatches = safeEqual(decoded.slice(0, separatorIndex), expectedUsername);
	const passwordMatches = safeEqual(decoded.slice(separatorIndex + 1), expectedPassword);
	return usernameMatches && passwordMatches;
}

export const handle: Handle = async ({ event, resolve }) => {
	if (PUBLIC_PATHS.has(event.url.pathname)) {
		return resolve(event);
	}

	const expectedPassword = env.DASHBOARD_PASSWORD;
	if (!expectedPassword || expectedPassword.trim().length === 0) {
		console.error('Dashboard access blocked: DASHBOARD_PASSWORD is not configured.');
		return new Response('Dashboard access is not configured.', {
			status: 503,
			headers: {
				'Content-Type': 'text/plain; charset=utf-8',
				'Cache-Control': 'no-store'
			}
		});
	}

	const expectedUsername = env.DASHBOARD_USERNAME?.trim() || 'admin';
	const isAuthorized = hasValidBasicAuth(
		event.request.headers.get('authorization'),
		expectedUsername,
		expectedPassword
	);
	if (!isAuthorized) {
		return new Response('Authentication required.', {
			status: 401,
			headers: {
				'WWW-Authenticate': 'Basic realm="Crypto Dashboard", charset="UTF-8"',
				'Content-Type': 'text/plain; charset=utf-8',
				'Cache-Control': 'no-store'
			}
		});
	}

	return resolve(event);
};

startAlertScheduler();
ensureTelegramBotMenuConfigured();

const updatesMode = String(env.TELEGRAM_UPDATES_MODE ?? 'polling')
	.trim()
	.toLowerCase();

if (updatesMode === 'polling') {
	startTelegramPolling();
} else {
	stopTelegramPolling(`updates mode is ${updatesMode}`);
	console.log(`Telegram updates mode: ${updatesMode} (webhook expected, polling disabled).`);
	ensureTelegramWebhookConfigured();
}
