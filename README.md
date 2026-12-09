# Funding Explorer

Funding Explorer is a Great Lakes I-Corps Hub prototype that helps research teams explore funding and commercialization support. Users sign in with Google, describe their team, and ask follow-up questions. U-M Maizey generates answers from its configured sources, and the site shows which sources were searched.

[Quick start](#quick-start) · [Code map](#code-map) · [Worker](#worker) · [How a chat works](#how-a-chat-works) · [History and access](#history-and-access) · [Tests](#tests) · [Deployment](#checks-and-deployment)

[Source repository](https://github.com/Greatlakesicorps/funding-recommender) · [Hosted site](https://funding-explorer.greatlakesicorps.workers.dev/) · [Maintainer guide](docs/maintainer.md)

## Quick start

1. Install Node.js **22.18 or newer**. The repo pins its tested version in [`.nvmrc`](.nvmrc). Run `npm ci` from the repo root.
2. Copy [`.env.example`](.env.example) to `.env.local` for Vite and `.dev.vars` for the Worker. Keep only the matching settings in each copy. The site and Worker use the same Neon Auth branch. The private Maizey token belongs in `.dev.vars`. [Environment setup](docs/maintainer.md#environment)
3. Build the site assets and start the local Worker:

   ```sh
   npm run build
   npm run worker:dev
   ```

4. In a second terminal, run `npm run dev` and open **http://localhost:5173**. Vite serves the frontend and sends chat requests to the Worker on **http://localhost:8787** when configured as shown in the template.

If Google sign-in or chat fails, start with the [troubleshooting table](docs/maintainer.md#troubleshooting).

## Code map

Start with [`src/main.tsx`](src/main.tsx) to see how React starts. [`src/App.tsx`](src/App.tsx) checks the session and opens either sign-in or the explorer.

| To find or change…                                                           | Start here                                                                                                                                                                 |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Search screen, composer, sample questions, and NSF resource panel            | [`src/funding-explorer.tsx`](src/funding-explorer.tsx)                                                                                                                     |
| Layout, colors, and responsive behavior                                      | [`src/globals.css`](src/globals.css)                                                                                                                                       |
| Google sign-in, session tokens, and sign-out                                 | [`src/auth.ts`](src/auth.ts), [`src/sign-in.tsx`](src/sign-in.tsx), [`src/auth-controls.tsx`](src/auth-controls.tsx)                                                       |
| Answer formatting and source links                                           | [`src/funding-answer.tsx`](src/funding-answer.tsx)                                                                                                                         |
| Usage guide and privacy notice                                               | [`src/explorer-guide.tsx`](src/explorer-guide.tsx)                                                                                                                         |
| Saved-search drawer, browser state, and Markdown export                      | [`src/search-history-panel.tsx`](src/search-history-panel.tsx), [`src/use-search-history.ts`](src/use-search-history.ts), [`src/search-history.ts`](src/search-history.ts) |
| Conversation context, answer guidance, scope rules, and source normalization | [`src/funding-chat.ts`](src/funding-chat.ts)                                                                                                                               |
| API routes, token verification, and calls to Maizey                          | [`worker/index.ts`](worker/index.ts)                                                                                                                                       |
| Per-account request limits                                                   | [`worker/funding-rate-limiter.ts`](worker/funding-rate-limiter.ts)                                                                                                         |
| Build commands, hosting, and CI                                              | [`package.json`](package.json), [`vite.config.ts`](vite.config.ts), [`wrangler.jsonc`](wrangler.jsonc), [GitHub Actions workflow](.github/workflows/ci.yml)                |

The frontend uses React and Vite. [`public/`](public/) holds static assets copied into the build. Cloudflare serves the compiled frontend and the API from the same Worker in production. [`tests/`](tests/) covers the chat rules, saved history, and Worker behavior.

## Worker

The Cloudflare Worker is the server for Funding Explorer. In production it serves the built frontend from `dist/` and handles API requests on the same domain. Locally, Vite serves the frontend while Wrangler runs the API on port 8787. [Hosting configuration](wrangler.jsonc)

| File                                                               | What it owns                                                                                                                                                                                                            |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`worker/index.ts`](worker/index.ts)                               | `GET /api/health` reports that the Worker is responding. `POST /api/chat` verifies the Neon token, checks allowed browser origins and input, applies scope and quota rules, and calls Maizey with a server-only secret. |
| [`worker/funding-rate-limiter.ts`](worker/funding-rate-limiter.ts) | A SQLite-backed Durable Object that counts requests for each verified account. Counts survive Worker restarts. When an account hits the limit, the Worker returns a cooldown.                                           |
| [`worker/account-history.ts`](worker/account-history.ts)           | Historical storage class retained for Cloudflare migration compatibility. Saved chats currently use browser storage.                                                                                                    |

For a failed chat, start in `worker/index.ts`. For cooldown behavior, start in the limiter. The health endpoint checks Worker availability. Verify Neon and Maizey with a signed-in chat.

## How a chat works

1. **Sign in.** The app uses Neon Auth for Google sign-in and obtains a session token.
2. **Send a question.** The explorer sends the question, a bounded portion of earlier messages, and any conversation token to `POST /api/chat`.
3. **Check the request.** The Worker verifies the session token and request. It can redirect clearly unrelated questions locally. Requests sent to Maizey count against the per-account limit.
4. **Generate and display the answer.** The Worker calls Maizey with its server-only project token. It returns the answer, source details, and a signed conversation token when it creates a new conversation.
5. **Save or reopen.** The browser saves completed searches locally. Reopening a search starts a fresh Maizey conversation and sends the saved context with the next question.

The NSF links in the site are for readers. Maizey's indexed sources and project instructions are managed separately. [Maizey source verification](docs/maintainer.md#browser-checks)

## History and access

- Searches stay in the current browser profile and expire after **30 days of inactivity**. They do not sync across devices or follow a Google account. Sign-out can leave searches on that browser. Users can download a Markdown copy or clear local history.
- Google sign-in verifies identity without checking class enrollment or institutional membership. The Worker allows **12 accepted chat requests per account per 10 minutes**. That limit applies per account; total Maizey spending is tracked separately.
- Use fictional or public information during prototype testing. The app sends questions and some earlier messages to Maizey. Clearing browser history does not delete Maizey records.
- The historical [account-history class](worker/account-history.ts) remains in the Worker for migration compatibility. The current app has no account-history binding or endpoint.

## Tests

Run `npm test` for the automated suite. To run just the Worker API tests, use `node --test tests/chat-api.test.mjs` from the repo root.

| File                                                       | What it verifies                                                                                                                                                         |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`funding-chat.test.mjs`](tests/funding-chat.test.mjs)     | How earlier messages become context, how the app handles unrelated questions, and how it normalizes source links.                                                        |
| [`search-history.test.mjs`](tests/search-history.test.mjs) | Saving, reopening, expiry, deletion, storage limits, and Markdown export.                                                                                                |
| [`chat-api.test.mjs`](tests/chat-api.test.mjs)             | Runs the real Worker in Miniflare to check token rejection, allowed origins, body limits, concurrent requests and cooldowns, conversation handling, and upstream errors. |
| [`fixtures/chat-worker.ts`](tests/fixtures/chat-worker.ts) | Test wrapper that exposes rate-limit state and simulates storage failures for the API tests.                                                                             |

The Worker tests use temporary storage and mock Neon's signing-key endpoint and Maizey's API. They need no production credentials and use no live Maizey quota. Use the [browser checks](docs/maintainer.md#browser-checks) to verify Google sign-in, live Maizey answers, and the rendered UI.

## Checks and deployment

Run `npm run check` before opening a PR or preparing a release. It checks formatting, TypeScript, lint, automated tests, and the production build. GitHub Actions runs the same check on pushes to `main` and when started manually. See the [deployment steps](docs/maintainer.md#deployment) to publish or roll back the Worker and [ownership handoff](docs/maintainer.md#ownership-handoff) for account access and support.
