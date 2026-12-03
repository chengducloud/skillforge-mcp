# Review checklist

Cross-cutting checks first — they catch the expensive bugs. Language specifics
second, only where relevant to the diff.

## Cross-cutting

- [ ] **Error paths**: every `throw`, `reject` and non-2xx response has an owner
      that handles it.
- [ ] **Time**: timeouts on every network call; no `Date.now()` comparisons across
      timezones; DST-safe date math.
- [ ] **Money and floats**: integers in minor units, no `0.1 + 0.2` in a comparison.
- [ ] **Concurrency**: shared mutable state, missing `await`, unawaited promises,
      cache invalidation.
- [ ] **Resources**: file handles, sockets, DB connections, subscriptions closed on
      every path including the error path.
- [ ] **Security**: authentication *and* authorisation on new endpoints; input
      validation at the boundary; no secret in logs; parameterised queries.
- [ ] **Observability**: a failure at 3am produces a log line that identifies the
      request and the cause.
- [ ] **Compatibility**: public API, config keys, DB schema, message formats.

## TypeScript / JavaScript

- [ ] `any` introduced without a comment explaining why.
- [ ] Optional chaining hiding a case that should be an error.
- [ ] `JSON.parse` on untrusted input without validation.
- [ ] Floating promise (`void` or `.catch` missing).

## Python

- [ ] Mutable default arguments.
- [ ] Bare `except:` or `except Exception: pass`.
- [ ] Blocking I/O inside `async def`.

## Go

- [ ] Error ignored via `_` without a comment.
- [ ] Goroutine with no cancellation path.
- [ ] `defer` inside a loop holding resources until function exit.

## Tests

- [ ] New behaviour has at least one test that fails without the change.
- [ ] Mocks do not encode the implementation they are supposed to abstract.
- [ ] No `sleep`-based synchronisation.
