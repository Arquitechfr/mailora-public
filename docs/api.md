# REST API

Address: `https://api.mailora.me/v1`. Description: [OpenAPI 3.1](../sdk/openapi.json), also at [api.mailora.me/v1/openapi.json](https://api.mailora.me/v1/openapi.json). Every operation, with a form to try it: [API reference](https://mailora.me/developers/api).

```bash
curl https://api.mailora.me/v1/accounts -H "Authorization: Bearer $MAILORA_API_KEY"
```

If your key opens Pass and Drive, send only what comes before the dot: the rest decrypts, and must stay with you.

## Authentication

- **API key**, for your own account: `mlr_live_…`, created in **Settings → Developers**.
- **OAuth 2.1**, for an app used by others: authorization code with PKCE. OAuth never opens Pass or Drive.

A write permission includes reading. Sending mail is a permission of its own.

## Lists

A list answers `{ "data": […], "hasMore": true }`. Ask for the next `page` while `hasMore` is true. Both SDKs do it for you with `paginate`.

## Limits

Requests are counted per minute and per day, for your whole account. The numbers depend on your plan: [current limits](https://mailora.me/developers#limits). Each answer tells what is left:

| Header | |
| --- | --- |
| `RateLimit`, `RateLimit-Policy` | The current minute |
| `X-RateLimit-Daily-Limit`, `X-RateLimit-Daily-Remaining` | The day |
| `Retry-After` | Seconds to wait, with a 429 |

## Errors

```json
{ "error": { "code": "errors.api.insufficientScope", "message": "…" } }
```

Rely on `code`, which never changes. `message` is for people, in the language of `Accept-Language`.

| Status | |
| --- | --- |
| 400 | A parameter is wrong, `details` says which |
| 401 | The key is wrong, expired or revoked |
| 403 | The key does not have the permission |
| 404 | Not found, or not yours |
| 429 | Too many requests: wait for `Retry-After` |
| 5xx | On our side: try again a little later |

## Never twice

Add an `Idempotency-Key` header to what sends or creates. The same key gives the same answer for 24 hours, without acting again, so a request can be repeated after a cut.
