## Getting Started

This repo uses [pnpm](https://pnpm.io) (version pinned in `package.json`'s `packageManager` field).

It also depends on `@uw-datasci/raft`, published to **GitHub Packages** rather than npm.
`.npmrc` routes the `@uw-datasci` scope there, but the token is not checked in, so
`pnpm install` fails with a `401` until you set one up. Add this line to your user-level
`~/.npmrc` (pnpm ignores `${...}` in the project's `.npmrc`):

```ini
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

and export a classic GitHub PAT with the `read:packages` scope from your shell profile:

```bash
export NODE_AUTH_TOKEN=<a GitHub PAT with the read:packages scope>
pnpm install
pnpm dev
```

`pnpm dev` injects the app's secrets from Infisical at runtime with `infisical run`
(`scripts/with-secrets.js`), so they are never written to disk. First copy
`.env.example` to `.env` and fill in an Infisical machine identity
(`INFISICAL_CLIENT_ID` / `INFISICAL_CLIENT_SECRET`), or leave those blank to log in as
yourself. Secrets come from the `/speed-dataing` path (`APP_NAME`) of the `dev`
environment. If you still have a `.env.local` from the old `pnpm pull-secrets`, delete it.

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Git hooks

`pnpm install` sets up [husky](https://typicode.github.io/husky/) hooks that mirror the CI
Quality Gate, so problems surface before a PR does:

| Hook       | Runs                                                                                                                                           | Time          |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| pre-commit | `lint-staged` (prettier `--write` on staged files, plus `eslint --fix` on staged `.ts`/`.tsx`, re-staged automatically), then `pnpm typecheck` | a few seconds |
| pre-push   | `pnpm check`: prettier `--check`, lint, typecheck, `pnpm test`, then `pnpm build:local` (with secrets injected from Infisical)                 | ~30–60s       |

Run `pnpm check` yourself at any time, and `pnpm format` to format the whole repo. Skip a hook
once with `git commit --no-verify` or `git push --no-verify` (CI still runs the same checks).
Don't run `pnpm ci`: that's pnpm's built-in clean install, and it deletes `node_modules`.

`pnpm build:local` builds with secrets injected from Infisical; plain `pnpm build` is what CI
and Vercel run, with their own environment, so it fails locally on missing secrets.

**GitHub Desktop / VS Code Source Control.** The hooks run there too. On macOS, GUI apps don't
load your shell profile, so if Node or pnpm comes from nvm, fnm, or `PNPM_HOME`, the hook fails
with "pnpm not found on PATH". Husky sources `~/.config/husky/init.sh` before every hook, so
put your PATH setup there once:

```sh
# ~/.config/husky/init.sh — pick what matches your setup
export NVM_DIR="$HOME/.nvm"; [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
export PNPM_HOME="$HOME/Library/pnpm"; export PATH="$PNPM_HOME:$PATH"
```

**Windows.** Hooks run through Git for Windows' `sh`, which GitHub Desktop bundles too.
`.gitattributes` keeps `.husky/` files on LF line endings, because CRLF breaks `sh`.

## Database

The app's data (responses, matches, round settings) lives in Neon Postgres, accessed
server-side through `src/lib/db.ts` (`query`, `queryOne`, `withTransaction`) with
parameterized SQL. Sign-in and profiles stay on the shared club Supabase project.
Participants are keyed by their SSO user id (`form_responses.user_id`), and released
pairs are kept in `previous_matches` by user id so nobody is re-paired in a later round.

Schema changes are [db-migrate](https://db-migrate.readthedocs.io) SQL migrations in
`db/migrations/sqls/`, the same setup as the other UWDSC event apps:

```bash
pnpm migrate:create add-something   # new up/down SQL pair
pnpm migrate                        # apply to DATABASE_URL from .env.local
pnpm migrate:down                   # roll back the last one
```

Pushing migration changes to `main` runs them against production through
`.github/workflows/migrate-db.yml` (Infisical path `/speed-dataing/db`).

### Running a round

Everything is done from the admin page, never by editing the database:
Start Form → Start Matching → Run Matching (re-runnable) → Release Matches → Reset.
Releasing archives the pairs to `previous_matches`. Reset clears current matches,
manual pairs, and everyone who didn't opt in to the next round, in one transaction.
Admins can also delete a single response, or delete all responses for a new season
(match history is kept).

## API routes and error reporting

Every route handler goes through the Raft SDK: `withAuth` from `src/lib/auth/api.ts`
(signed-in or admin routes) or plain `withRaft` (public routes), with responses built by
`RaftResponse`. In production, unhandled errors are written to the shared Raft
quarantine table, which needs `RAFT_APP_NAME` and `RAFT_DATABASE_URL` (both in Infisical).
`src/instrumentation.ts` falls back to `speed-dataing` if `RAFT_APP_NAME` is unset.
Read `.github/context/raft-reference.md` before adding or changing a route.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

# dsc-speed-dataing

## Conversation starters

When an admin runs matching, the server generates two shared conversation starters
per selected pair with Anthropic and stores them in `curr_matches.conversation_starters`
(JSONB). Both participants see the same saved items on `/match`; viewing or refreshing
a match never calls Anthropic. They are not archived in `previous_matches`.

Set these server-side environment variables in the root `.env` and in your deployment:

```dotenv
LLM_API_KEY=<your Anthropic API key>
# Optional model override; the default is claude-haiku-4-5-20251001.
ANTHROPIC_MODEL=claude-haiku-4-5-20251001
```

Do not prefix the LLM key with `NEXT_PUBLIC_` or commit it.

Only relevant survey fields are sent to Anthropic, with multiple-choice answers
decoded to text. Emails, names, social links, pronouns, matching preferences, and
embeddings are excluded. Responses must contain exactly two distinct, nonempty
items of at most 240 characters each. Missing credentials, unavailable profiles,
API failures, and invalid output fall back to two generic questions.

Generation uses at most four concurrent requests, a 12-second request timeout,
one SDK retry, and a shared 30-second deadline for loading profiles and generating
the round's starters. Pairs left when that deadline expires receive fallback
questions. The matching route runs with a 60-second function duration (the Hobby
plan ceiling), which must fit local embedding generation, this deadline, and
database writes. Larger events may need a durable background job.

Manual pairs (`manual_match_pairs`) get conversation starters like any other pair.
Embeddings are generated locally (see `src/lib/matchmaker/embedder.ts`), so neither
matching nor starters need an OpenAI key.

Run `pnpm test` for mocked Anthropic/database checks, including validation,
fallbacks, profile filtering, concurrency, and cached embeddings.
These tests do not use real credentials or call live services.
