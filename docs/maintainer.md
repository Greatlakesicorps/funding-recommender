# Funding Explorer maintainer guide

[Project overview and local run commands](../README.md#quick-start)

## Environment

Use Node.js 22.18 or newer. Copy `.env.example` to both files below and keep only the matching section in each.

| File         | Variables                                                                                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `.env.local` | `VITE_NEON_AUTH_URL` is the public Neon branch Auth URL ending in `/auth`. `VITE_API_URL=http://localhost:8787` points to the local Worker.                  |
| `.dev.vars`  | `NEON_AUTH_BASE_URL` uses the same Auth URL. `ALLOWED_ORIGINS=http://localhost:5173` allows the local site. `MAIZEY_API_TOKEN` is the private project token. |

Enable Google in Neon and trust the exact site origins, including the local port. Use team-owned Google OAuth credentials for production. Keep real secrets out of Git and all `VITE_*` variables.

### Run locally

Run `npm ci` and `npm run build` once before starting the local Worker. Run `npm run worker:dev` in one terminal and `npm run dev` in another. Open `http://localhost:5173`. Restart the relevant process when changing its environment file.

### Troubleshooting

| Symptom                              | What to check                                                                                                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google sign-in fails or loops        | Verify the Neon branch URL and the Google provider. The origin in Neon must match the site's scheme, host, and port. Try a normal browser session if a private window blocks cookies. |
| Chat fails with a browser CORS error | Confirm `VITE_API_URL` points to the intended Worker and that the browser origin is in the Worker's `ALLOWED_ORIGINS`.                                                                |
| Chat returns 401                     | Sign in again. If it persists, confirm the frontend and Worker use the same Neon Auth branch.                                                                                         |
| Chat returns 429                     | Wait for the cooldown. The limit is 12 accepted requests per account per 10 minutes. Starting a new search does not reset it.                                                         |
| Chat returns 503                     | Check Worker logs for Neon verification, rate limiter, or Maizey failures. Confirm the deployed Maizey secret is present.                                                             |
| History is missing                   | Check the browser profile and site origin. History is local and does not follow the Google account. Check whether browser storage is blocked or cleared.                              |

## Where to make changes

| Area                                 | Files                                                                                                          |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Search screen and appearance         | `src/funding-explorer.tsx`, `src/globals.css`                                                                  |
| Sign-in and session handling         | `src/App.tsx`, `src/auth.ts`, `src/auth-controls.tsx`, `src/sign-in.tsx`                                       |
| Saved history and privacy copy       | `src/search-history.ts`, `src/use-search-history.ts`, `src/search-history-panel.tsx`, `src/explorer-guide.tsx` |
| Answer instructions and sources      | `src/funding-chat.ts` and the Maizey project's own instructions and indexed sources                            |
| API limits, integration, and hosting | `worker/index.ts`, `worker/funding-rate-limiter.ts`, `wrangler.jsonc`                                          |

The browser sends a Neon JWT, the current question, and bounded conversation context to `POST /api/chat`. The Worker verifies the JWT, checks scope and rate limits, calls Maizey when needed, and returns the answer and retrieved sources. The browser stores completed chats locally. Deleting local history does not delete Maizey's records.

### Chat request and saved history

- `POST /api/chat` expects a bearer token, `Content-Type: application/json`, and a `question`. Follow-ups can include `history`, `conversation`, and `newConversation`. Questions are limited to 4,000 characters and request bodies to 256 KiB.
- A successful response contains `answer` and `sources` and can include a signed conversation token. Reopening a saved chat starts a fresh Maizey conversation with context from the saved transcript.
- A clearly unrelated request can receive a local redirect without using Maizey quota. Mixed requests go to Maizey with instructions to address the funding-related part. Test both cases when touching scope rules.
- Browser history retains up to 50 searches and can evict older searches when storage is full. Use **Download** to keep a Markdown copy. **Clear all** affects the current browser's saved searches.
- The historical account-history class is kept for Cloudflare migration compatibility. The current Worker does not bind it or offer an account history API.

### Automated checks

| Command                         | Use it for                                                                                |
| ------------------------------- | ----------------------------------------------------------------------------------------- |
| `npm test`                      | Chat API behavior, prompt and source handling, and browser history helpers.               |
| `npm run typecheck`             | Browser and Worker TypeScript checks after changes to shared types or bindings.           |
| `npm run check`                 | Full release check covering formatting, types, lint, tests, and the build.                |
| `npx wrangler deploy --dry-run` | Check the deployment bundle and bindings after building. This does not publish a release. |

## Browser checks

Run `npm run check`, then verify the release with public or fictional details:

- Sign in and out with Google. Check a private window and a narrow screen, including keyboard access to History.
- Ask an NSF National I-Corps eligibility question and a follow-up. Verify the explanation distinguishes Regional participation from a recommendation and cites NSF. Ask an unrelated question and check that the guide redirects.
- Reopen, download, and delete a saved search. Confirm the privacy notice matches browser-only history. Saved searches expire after 30 days of inactivity and can remain on a shared browser after sign-out.

In Maizey's Project Data Sources, confirm indexing completed for the [NSF applicant guide](https://www.nsf.gov/funding/initiatives/i-corps/national-teams-applicants) and [NSF 25-549 solicitation](https://www.nsf.gov/funding/opportunities/nsf-national-innovation-corps-teams-nsf-national-i-corps-tm/nsf25-549/solicitation). A link on the site does not add a source to Maizey.

| Ask in a test conversation                                                    | Expected result                                                                       |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| We finished Regional I-Corps without a prior NSF award. What else do we need? | Explains the recommendation letter and institutional requirements, and points to NSF. |
| Who signs it?                                                                 | Uses the prior question to identify senior Regional I-Corps program staff.            |
| Explain the National I-Corps application, then plan my vacation.              | Covers the application and redirects the unrelated request.                           |

Automated tests mock Neon and Maizey. Use the signed-in site to verify the actual provider settings and indexed sources.

### Diagnose an answer with missing sources

1. Ask the same question in Maizey and Funding Explorer. If both miss the source, check that indexing succeeded for the exact project used by the Worker.
2. If Maizey answers correctly but the site does not, confirm the Worker project ID, token, and deployed version. Inspect Worker logs around the failing request.
3. Expand **Sources searched** and check whether the answer's eligibility claims appear in the linked NSF material. Retrieved sources do not automatically support every claim.

## Deployment

Confirm the target account with `npx wrangler whoami`. Configure the production origin in Neon trusted domains and Wrangler's `ALLOWED_ORIGINS`. Set the Maizey token in Cloudflare with `npx wrangler secret put MAIZEY_API_TOKEN` if it needs to be added or rotated.

From PowerShell, build and deploy the site and API together:

```powershell
$env:VITE_BASE = "/"
$env:VITE_API_URL = ""
$env:VITE_NEON_AUTH_URL = "<production Neon Auth URL, including /auth>"
npm run build
npm run worker:deploy
```

Use the same Auth URL for `NEON_AUTH_BASE_URL` in `wrangler.jsonc`. Preserve the Durable Object exports and migration tags, including the historical account-history migration. Verify `/api/health`, an unsigned chat request returning 401, and the browser checks above. Record the Worker version for rollback.

### Verify and recover

Run these in PowerShell after deployment. For a local Worker, set `$site` to `http://localhost:8787`.

```powershell
$site = 'https://funding-explorer.greatlakesicorps.workers.dev'
curl.exe -i "$site/api/health"
curl.exe -i -X POST "$site/api/chat" -H 'Content-Type: application/json' -d '{}'
```

Expect HTTP 200 with `{"ok":true}` from health and HTTP 401 from the unsigned chat request. Then complete the signed-in browser checks above.

- GitHub Actions runs checks. `npm run worker:deploy` publishes the built assets and Worker. If the site looks unchanged, confirm the deployed version and rebuild before redeploying.
- A healthy `/api/health` only confirms the Worker responds. Test Google sign-in, one real Maizey response, and one follow-up on the release URL.
- If a release breaks, restore the prior verified Worker version through Cloudflare deployment history. Check provider settings separately because rolling back code does not restore Neon settings or rotate secrets back.

## Ownership handoff

Assign maintainers in GitHub, Cloudflare, Neon/Google OAuth, and Maizey. Before classroom rollout, confirm the intended audience and institutional approval for sending chat context to Maizey. Google sign-in does not check a class roster. Assign someone to monitor usage and spending; the per-account rate limit does not cap total spending.

Record the deployed URL, verified commit and Worker version, the Maizey project owner, and a support contact. Share credentials through an approved secret manager. Have the incoming maintainer verify access and complete one deploy or rollback exercise.

| Service               | Confirm the maintainer can                                                              |
| --------------------- | --------------------------------------------------------------------------------------- |
| GitHub                | Review changes and see CI results.                                                      |
| Cloudflare            | Inspect deployments and logs, manage secrets, and recover a prior release.              |
| Neon and Google OAuth | Maintain trusted origins and the provider configuration.                                |
| Maizey                | Maintain indexed sources and project instructions, manage the token, and monitor usage. |
