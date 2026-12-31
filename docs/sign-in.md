# Sign in with Mailora

A button on your site, and people sign in with their Mailora account. It is standard OpenID Connect, so any library works, and a ready-made button does everything on a page without a server.

This is about knowing **who** the person is. It never opens their mail, calendar, Pass or Drive. To read or write with their account, use the [REST API](api.md#sign-in-with-an-account) instead.

## Register your site

In Mailora, **Settings → Developers → Sign in with Mailora**: a name, the address of your site and one return address. The button works at once in test mode, for you and a few accounts. To open it to everyone, prove your domain with a DNS record or a file, then publish.

## Without a server

```html
<script src="https://mailora.me/connect/v1.js" async></script>

<mailora-login client-id="mlrapp_…" redirect-uri="https://example.com/login"></mailora-login>

<script>
  document.addEventListener('mailora:success', ({ detail }) => {
    console.log(detail.profile.sub, detail.profile.email);
  });
</script>
```

The return address must be a page that holds the button. A full example: [`browser/sign-in.html`](../examples/browser/sign-in.html).

| Attribute | |
| --- | --- |
| `data-theme` | `marine`, `clair`, `contour`, `corail` |
| `data-shape` | `ronde`, `douce`, `carree` |
| `data-size` | `s`, `m`, `l` |
| `data-text` | `signin`, `continue`, `signup` |
| `data-icon-only` | The logo alone |
| `data-mode` | `popup` or `redirect`. By default, a window on a computer and the full page on a phone |
| `lang` | `fr`, `en`, `es`, `de`, `pt`, `it`. By default, the language of your page |
| `scope` | `openid profile email` by default. `openid` alone is enough if you only need the identifier |
| `login-uri` | An address of your server, on the same origin, that receives the signed token |

With `login-uri`, the button posts a form with `credential`, the signed token, and `mailora_csrf`, to compare with the cookie of the same name. Check the signature with the keys at `https://api.mailora.me/oauth/jwks`, the issuer `https://api.mailora.me/oauth` and your client ID as audience.

When the person declines, or if something fails, the button sends `mailora:error`, and `detail.error` says why.

## With a server

Give your library these three values:

| | |
| --- | --- |
| Issuer | `https://api.mailora.me/oauth` ([description](https://api.mailora.me/oauth/.well-known/openid-configuration)) |
| Client ID | `mlrapp_…` |
| Client secret | `mlrsec_…`, shown once. Keep it on your server |

Then point the button at your own sign-in route: `<mailora-login href="/login/mailora"></mailora-login>`. A full example: [`node/sign-in-server.mjs`](../examples/node/sign-in-server.mjs).

## What you receive

| | |
| --- | --- |
| `sub` | A stable identifier of the person, unique to your site. Link accounts with it |
| `email`, `email_verified` | The address. It can be masked: your messages still arrive, until the person turns it off |
| `name`, `given_name`, `family_name` | Only if the person shares it |

## Content security policy

If your site has one, add `script-src https://mailora.me` and `connect-src https://api.mailora.me`.
