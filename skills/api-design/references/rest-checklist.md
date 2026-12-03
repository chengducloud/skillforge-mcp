# REST review checklist

## Resources and URLs

- [ ] Paths are nouns, plural, kebab-case: `/api-keys`, not `/getApiKey`.
- [ ] No verbs in paths; actions are `POST /{resource}/{id}/{action}` only when a
      state machine genuinely has no noun form (e.g. `/orders/{id}/refund`).
- [ ] Nesting depth <= 2.
- [ ] Identifiers are opaque and stable; never expose auto-increment PKs if the
      count is sensitive.
- [ ] Trailing slashes behave consistently (pick one, redirect the other).

## Methods

- [ ] `GET` is safe and cacheable; no side effects, no body.
- [ ] `PUT` replaces, `PATCH` merges — and the docs say which.
- [ ] `DELETE` is idempotent: second call returns `204` or `404`, never `500`.
- [ ] `HEAD` works anywhere `GET` does.

## Payloads

- [ ] Envelope or bare object — one convention across the API.
- [ ] No field is both optional and required-looking; document defaults.
- [ ] Enums are strings, not integers, and unknown values are handled.
- [ ] Nullable vs missing vs empty-list are three different things and documented.
- [ ] Created resources return the full entity, not just an id.

## Lists

- [ ] `limit` has a default and a hard maximum.
- [ ] Pagination is cursor-based where the collection grows.
- [ ] Sorting is explicit (`?sort=-createdAt`) with a documented whitelist.
- [ ] Filters are `?status=active&status=paused` (repeatable), not comma-joined.

## Failures

- [ ] One error shape everywhere, including 401 and 500.
- [ ] Validation errors name the offending field.
- [ ] `429` includes `Retry-After`; `503` includes `Retry-After` too.
- [ ] No internal identifiers, SQL, stack traces or file paths in responses.
- [ ] `requestId` is echoed in the response header so support can correlate logs.

## Cross-cutting

- [ ] Auth scheme documented; scope required per endpoint.
- [ ] Rate limits documented per plan, with headers (`X-RateLimit-*`).
- [ ] Deprecation policy: `Deprecation` + `Sunset` headers, minimum 6 months.
- [ ] OpenAPI spec is generated from, or validated against, the implementation.
- [ ] Every write endpoint has an idempotency story.
