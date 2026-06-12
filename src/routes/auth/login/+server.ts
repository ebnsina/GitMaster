import { redirect, error } from '@sveltejs/kit';
import { randomUUID } from 'node:crypto';
import { env } from '$env/dynamic/private';
import { dev } from '$app/environment';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url, cookies }) => {
	const clientId = env.GITHUB_CLIENT_ID;
	if (!clientId) throw error(500, 'GITHUB_CLIENT_ID not set — copy .env.example to .env');

	const state = randomUUID();
	cookies.set('oauth_state', state, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: !dev,
		maxAge: 600
	});

	const redirectUri = `${url.origin}/auth/callback`;
	const authorize = new URL('https://github.com/login/oauth/authorize');
	authorize.searchParams.set('client_id', clientId);
	authorize.searchParams.set('redirect_uri', redirectUri);
	authorize.searchParams.set('scope', 'repo delete_repo read:user');
	authorize.searchParams.set('state', state);

	throw redirect(302, authorize.toString());
};
