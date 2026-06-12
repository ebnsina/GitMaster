import { error } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { getUser } from '$lib/server/github';
import { createSession } from '$lib/server/session';
import { setSessionCookie } from '$lib/server/cookie';
import type { RequestHandler } from './$types';

// HTML returned into the popup: notify opener + close window.
function popupClose(ok: boolean, msg = ''): Response {
	const html = `<!doctype html><meta charset="utf-8"><body style="font:14px system-ui;padding:2rem">
<p>${ok ? 'Logged in. You can close this window.' : 'Login failed: ' + msg}</p>
<script>
	try { window.opener && window.opener.postMessage({ type: 'gitmaster-auth', ok: ${ok} }, '*'); } catch (e) {}
	window.close();
</script></body>`;
	return new Response(html, { headers: { 'Content-Type': 'text/html' } });
}

export const GET: RequestHandler = async ({ url, cookies }) => {
	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state');
	const expected = cookies.get('oauth_state');
	cookies.delete('oauth_state', { path: '/' });

	if (!code || !state || state !== expected) {
		return popupClose(false, 'bad state');
	}

	// Exchange code for access token
	const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
		body: JSON.stringify({
			client_id: env.GITHUB_CLIENT_ID,
			client_secret: env.GITHUB_CLIENT_SECRET,
			code,
			redirect_uri: `${url.origin}/auth/callback`
		})
	});

	const data = await tokenRes.json();
	const token: string | undefined = data.access_token;
	if (!token) {
		return popupClose(false, data.error_description ?? 'no token');
	}

	let user;
	try {
		user = await getUser(token);
	} catch (e) {
		return popupClose(false, 'could not fetch user');
	}

	const session = createSession(token, {
		login: user.login,
		name: user.name,
		avatar_url: user.avatar_url,
		html_url: user.html_url
	});
	setSessionCookie(cookies, session.id);

	return popupClose(true);
};
