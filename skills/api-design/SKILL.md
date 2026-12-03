---
name: api-design
description: Design or critique a REST/HTTP API — resources, naming, status codes, pagination, idempotency and error shape. Use when the user is defining new endpoints, reviewing an OpenAPI spec, or asking "is this API any good".
version: 1.0.0
license: MIT
tags:
  - api
  - rest
  - design
  - http
allowed-tools: Read Grep
metadata:
  language: en
  scope: http-apis
---

# API design review

An API is a contract with strangers. Optimise for the caller who reads the docs
once and then codes against it for two years — not for the server author who
wants fewer routes.

## Workflow

1. **Model the nouns first.** List the resources and their ownership. If a route
   needs a verb in the path (`/getUserById`), the model is wrong — fix the model,
   not the path.
2. **Assign URLs.** `/{collection}` and `/{collection}/{id}` only. Nest at most one
   level (`/projects/{id}/members`); deeper means the child deserves a top-level
   collection.
3. **Pick status codes** from the table below. Two codes per operation is the
   budget: success, plus the failure the caller must handle.
4. **Design the error body once**, and use it for every failure.
5. **Decide pagination, filtering and idempotency before the first endpoint
   ships.** Retrofitting them is a breaking change.
6. **Write one full example** (request + response + error) per resource, then
   review against `references/rest-checklist.md`.

## Status code budget

| Situation | Code |
| --- | --- |
| Read OK | `200` |
| Created (return the entity + `Location`) | `201` |
| Accepted, async work queued | `202` |
| No content to return | `204` |
| Client sent invalid fields | `400` |
| Missing/invalid credentials | `401` |
| Authenticated but not allowed | `403` |
| Unknown resource | `404` |
| State conflict (duplicate, version mismatch) | `409` |
| Semantic validation failure | `422` |
| Rate limited (include `Retry-After`) | `429` |
| Server fault (never leak a stack trace) | `500` |

## Error shape

```json
{
  "error": {
    "code": "invalid_field",
    "message": "`email` must contain an @.",
    "field": "email",
    "requestId": "req_01H..."
  }
}
```

`code` is stable and machine-readable; `message` is human and may change. Never
make clients parse `message`.

## Non-negotiables

- **Idempotency** for anything that creates or charges: accept
  `Idempotency-Key`, store the response, replay it.
- **Cursor pagination**, not offset, for anything that grows. Return
  `{ "data": [...], "nextCursor": "..." | null }`.
- **Explicit versioning** in the path (`/v1`) once a second client exists.
- **Field naming consistency**: pick one — `snake_case` or `camelCase` — and hold
  it across every payload, including errors.
- **No 200 with `{"success": false}`.** That is what status codes are for.
- **Timestamps in RFC 3339 UTC**, never local time, never epoch seconds *and*
  milliseconds in the same API.

## Output contract

Produce: resource table, endpoint table (method, path, purpose, success code),
error catalogue, one worked example, and a short list of open questions.

## References

- `references/rest-checklist.md` — the review checklist, endpoint by endpoint.
