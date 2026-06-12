# GitMaster

A minimal GitHub control surface — the day-to-day repo actions GitHub buries
seven clicks deep, on one screen. Sign in with GitHub, then list, search,
inspect, and manage your repositories.

Built with SvelteKit 2, Svelte 5 (runes), Tailwind CSS 4, and the GitHub REST API.

## Features

- **GitHub OAuth** via a popup web flow — the access token is held server-side
  in a session, never exposed to the browser.
- **Repo index** — list owned repos (most-recently pushed first), filter, and
  read latest commits inline.
- **Repo details page** (`/repo/:owner/:name`) — stats, language breakdown,
  clone URLs, edit name/description/homepage, topics, feature toggles
  (issues/projects/wiki), default-branch select, branches, recent commits, and a
  danger zone (visibility, archive, delete).
- **Quick actions** from the list — commits, copy clone URL, edit, toggle
  visibility, delete.
- **Create repo** in a dialog (name, description, visibility, README init).
- **Session relay** — a one-time link logs you in on another browser.
- **True disconnect** — revokes the OAuth token at GitHub, not just a local logout.

## Prerequisites

- Node 18+ and [pnpm](https://pnpm.io)
- A GitHub account

## 1. Create a GitHub OAuth App

Go to **GitHub → Settings → Developer settings → OAuth Apps → New OAuth App**
(<https://github.com/settings/developers>) and set:

| Field | Value |
| --- | --- |
| Application name | GitMaster (anything) |
| Homepage URL | `http://localhost:5173` |
| Authorization callback URL | `http://localhost:5173/auth/callback` |

Create it, then copy the **Client ID** and generate a **Client Secret**.

> The app requests the `repo`, `delete_repo`, and `read:user` scopes. The
> `delete_repo` scope is required to delete repositories.

## 2. Configure environment

```sh
cp .env.example .env
```

Fill in `.env`:

```ini
GITHUB_CLIENT_ID=your_client_id
GITHUB_CLIENT_SECRET=your_client_secret
ORIGIN=http://localhost:5173
```

`.env` is gitignored — never commit it.

## 3. Install & run

```sh
pnpm install
pnpm dev
```

Open <http://localhost:5173> and click **Sign in with GitHub**.

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the dev server |
| `pnpm build` | Production build |
| `pnpm preview` | Preview the production build |
| `pnpm check` | Type-check (svelte-check) |

## Deploying

Uses `@sveltejs/adapter-auto`, which detects common platforms (Vercel,
Netlify, Cloudflare, …). For a specific target, swap in the matching
[adapter](https://svelte.dev/docs/kit/adapters).

When deploying, update the OAuth App's **Homepage** and **callback URL** to your
production origin (e.g. `https://your-app.com/auth/callback`) and set
`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `ORIGIN` in the host's
environment.

> **Note:** sessions are kept in-memory (single instance). For multi-instance or
> serverless deployments, back the session and transfer stores in
> `src/lib/server/session.ts` with a shared store such as Redis.
