import type { Cookies } from '@sveltejs/kit';
import { dev } from '$app/environment';

const NAME = 'sid';

export function setSessionCookie(cookies: Cookies, id: string): void {
	cookies.set(NAME, id, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: !dev,
		maxAge: 60 * 60 * 24 * 7 // 7 days
	});
}

export function clearSessionCookie(cookies: Cookies): void {
	cookies.delete(NAME, { path: '/' });
}
