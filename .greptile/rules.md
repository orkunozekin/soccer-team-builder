# Greptile review rules (Soccerville)

Companion to [`docs/AGENT_CONTEXT.md`](../docs/AGENT_CONTEXT.md), root [`AGENTS.md`](../AGENTS.md), and the lessons log [`docs/AGENT_LESSONS.md`](../docs/AGENT_LESSONS.md). Prefer those docs when this summary conflicts with newer detail.

## Priority

1. AuthZ / club tenancy gaps
2. Secret leakage and unsafe logging
3. Unsanitized client errors
4. Cron / seed endpoints without gates
5. Accidental production Firebase coupling in local/dev paths
6. Logic bugs (RSVP, teams, check-in windows)
7. Style only if it hides a bug (Prettier/ESLint already format)

## Must flag

- Missing or weakened `verify*` usage on mutating API routes
- Cross-club data access without super-user gate
- Raw Firebase/internal errors returned to clients
- New secrets, service accounts, or `.env` files in the diff
- Unauthenticated cron or publicly callable seed/destructive routes
- Broadening Firestore client write rules that should stay Admin SDK / API-only
- `setUserData({ ...userData, ... })` after an `await` using a pre-await snapshot instead of `mergeUserData(uid, patch)`
- Async results written to shared state (Zustand stores, auth profile) without a generation check after each `await` or invalidation on effect cleanup, or with the guard held in component state when the request can outlive the component or the control renders in several places
- Overlapping saves of the same server document sent in parallel (a client generation guard orders local state, not server writes), or a queued request sent after the signed-in uid changed (it carries the next account's token)
- `runTransaction` callbacks that set outer variables instead of returning the outcome, or denormalized counters updated outside the transaction that changes the source doc
- Admin redirects gated on auth `loading` instead of `rolePending` / `profileReady`
- Per-user state (profile, feature flags, a "ready" signal) that survives an account switch: the previous user's value exposed or marked ready for the next user, especially on error/timeout fallbacks
- New or changed Firestore compound queries (`where` + `orderBy`, multi-field filters) without a matching entry in `firestore.indexes.json`, or without an explicit note that production indexes must be deployed/`Enabled` before traffic uses that query (emulators often skip this check)
- Form or draft state reset from an effect keyed on a whole shared object (profile, match) rather than the fields it shows, so an unrelated write or a background refetch wipes unsaved edits
- Regression tests that mock away the hook, cache, provider, overlay, or other state boundary whose recovery behavior the test claims to cover

## Do not nitpick

- Import sort / quote / semicolon style already enforced by tooling
- Prefer existing patterns over introducing new abstractions
- Large unrelated refactors disguised as the PR’s purpose
