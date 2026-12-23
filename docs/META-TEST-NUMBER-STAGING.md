# Assigned Meta test number: Wakad Kissan/Circle

Status: staged configuration and synthetic integration tested; **not connected or deployed**. This is the separate Meta developer sandbox test number +1 555 645 4480 (not a production number). The assigned non-secret IDs are purposefully fixed to this staging adapter:
- Phone ID: 1549533331577899
- WABA ID: 1364834919046339
- App ID: 1501175121341493

The standalone Node script uses the existing canonical order handler through the synthetic backend only, never loads live Firebase SDK/config or writes cloud data. It mounts /webhooks/whatsapp locally on 127.0.0.1:8788 (port override available). Every outbound message is visibly marked test-only, no real order. The one explicitly consented and Meta-enrolled test recipient is the only permitted sender and reply destination. The synthetic identity is not a real Firebase account; no real address, OTP, payment, data or actual customer is used. Unlisted authenticated events are silently blocked. Signed raw webhook, assigned exact WABA/phone routing, fresh timestamp, bounded input, duplicate suppression, human help, STOP, and 24h window remain enforced. This sandbox uses bounded in-memory order/session/replay state; restart resets the entirely synthetic account and orders. Do not operate as a production route.

## Test without secrets or network

```
node --test tests/whatsapp-meta-sandbox.test.cjs tests/whatsapp-meta-adapter.test.cjs
```

This runs the real standalone sandbox setup and HTTP body handler, synthetic backend/owner query, fake Graph HTTP, no network. No external message has been sent. The default launch is disabled (503 NOT_CONNECTED).

## Separate authorized sandbox activation, not performed

Provide environment values via an approved runtime secret manager or secure interactive process injection. Do not commit them, paste into chat, print them, put in command history or log request headers/body.
- WAKAD_META_TEST_ENABLED=1 and WAKAD_META_TEST_SEND=1 (both required by launcher; default is disabled)
- WAKAD_META_WABA_ID=1364834919046339
- WAKAD_META_PHONE_ID=1549533331577899
- WAKAD_META_APP_ID=1501175121341493
- WAKAD_META_GRAPH_VERSION: a supported version verified in Meta's developer console; no guessed default
- WAKAD_META_TEST_RECIPIENT: single explicitly enrolled/consenting test recipient, country code and number digits only, no plus sign, no comma
- WAKAD_META_VERIFY_TOKEN: independently generated strong random webhook token (secret)
- WAKAD_META_APP_SECRET: corresponding Meta app secret (secret)
- WAKAD_META_ACCESS_TOKEN: Meta test Cloud API credential (secret; not yet generated/injected)
- WAKAD_META_TEST_PORT: optional local port, defaults to 8788

Run `npm run sandbox:whatsapp` only with explicit approval of test sends. Meta requires publicly reachable HTTPS for webhook verification, which has not been provisioned. Before any real test, use an approved, access-controlled sandbox ingress proxy to the loopback route, bounded requests/TLS, register callback /webhooks/whatsapp in the Meta test app, subscribe to messages and complete test recipient enrolment with consent. Do not forward a production Firebase endpoint or publicly expose this process without review. Actual Meta delivery, credentials, TLS/ingress, recipient enrolment and production identity linking/replay/storage are unverified or unperformed. Production remains NOT_CONNECTED; see WHATSAPP-BUSINESS-ADAPTER.md for the separate real-account release gates.
