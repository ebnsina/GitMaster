import { randomUUID } from 'node:crypto';

export interface GitHubUser {
	login: string;
	name: string | null;
	avatar_url: string;
	html_url: string;
}

export interface Session {
	id: string;
	token: string;
	user: GitHubUser;
	createdAt: number;
}

// In-memory stores. Fine for single-instance / dev.
// Swap for Redis/DB to scale horizontally.
const sessions = new Map<string, Session>();

// One-time transfer codes: code -> sessionId (clone token into a fresh session on use)
interface Transfer {
	token: string;
	user: GitHubUser;
	expires: number;
}
const transfers = new Map<string, Transfer>();

const TRANSFER_TTL = 5 * 60 * 1000; // 5 min

export function createSession(token: string, user: GitHubUser): Session {
	const session: Session = { id: randomUUID(), token, user, createdAt: Date.now() };
	sessions.set(session.id, session);
	return session;
}

export function getSession(id: string | undefined): Session | null {
	if (!id) return null;
	return sessions.get(id) ?? null;
}

export function destroySession(id: string | undefined): void {
	if (id) sessions.delete(id);
}

// --- session transfer to another browser ---

export function createTransfer(session: Session): string {
	const code = randomUUID().replace(/-/g, '');
	transfers.set(code, {
		token: session.token,
		user: session.user,
		expires: Date.now() + TRANSFER_TTL
	});
	return code;
}

// Consume a transfer code -> mint a brand new session in the new browser.
export function consumeTransfer(code: string): Session | null {
	const t = transfers.get(code);
	if (!t) return null;
	transfers.delete(code); // one-time use
	if (Date.now() > t.expires) return null;
	return createSession(t.token, t.user);
}
