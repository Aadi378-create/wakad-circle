# Wakad Circle / Wakad Kissan — Meta WhatsApp Business adapter

**Status: NOT CONNECTED.** This branch extends the synthetic ordering assistant. Default and production modes return HTTP 503 `NOT_CONNECTED`, even if configuration is supplied. There is deliberately no Firebase Function export, public route, actual Meta account, OAuth, token, phone number, payment or production order.

## What exists

- `functions/whatsapp-meta-adapter.cjs`: raw-buffer GET/POST webhook boundary with fixed route `/webhooks/whatsapp`, exact verification challenge/token, timing-safe HMAC SHA-256 with app secret, payload/message count limits, exact WABA/phone-number-ID validation, strict inbound message fields and timestamps. Body is signed before JSON parsing. Non-text/media and status events are not sent to the ordering assistant. No raw bodies, tokens, or phone data are logged.
- The Graph sender constructs the fixed official HTTPS endpoint `https://graph.facebook.com/{version}/{phoneId}/messages`, sets the bearer credential and text JSON body, rejects redirects and unsafe recipient/body values, uses an abortable timeout, treats timeout/server errors as uncertain, and never blindly re-sends. HTTP client is injected; no default live network client.
- The fixture adapter accepts only synthetic configuration and an independently pre-linked synthetic identity resolver. A signed sender ID alone is not account linking. It wires to the existing menu/quote/explicit-confirmation ordering core, which uses the canonical order handler and existing owner order-channel query with synthetic Firebase transactions. No direct alternative order write or price/auth bypass.
- In-memory replay claims and per-contact sequencing suppress duplicate message IDs/concurrent confirmations; ambiguous responses never create a second order. The bounded fixture store fails closed at capacity and does not survive process restart.
- Customer-service replies only for inbound text less than 24 hours old, checked again when queued work runs and immediately before sending; stale/replayed/media events are not acted on. `STOP` suppresses replies, `START` resumes a linked fixture conversation, `HELP` describes the commands, and `HUMAN` points at the established Wakad storefront for verified store contact rather than inventing a support number. No live staffed handoff, marketing campaigns, restricted-goods listing, unsolicited message, template sender, OTP/card collection or charging is implemented.

## Run isolated tests

Node 22+. No live SDK/network credentials required for dedicated tests:
```
node --test tests/whatsapp-agent.test.cjs tests/whatsapp-meta-adapter.test.cjs
```
Tests use actual Node webhook/signature handlers, in-memory synthetic Firestore/auth, fake outbound Graph HTTP, fixed synthetic account IDs and the real existing order callable/owner query. Check valid GET, wrong token/signature, body tampering, mismatched WABA/phone ID and mixed batch, oversize, duplicate/concurrent confirm, stale event, non-text, unlinked account, STOP/START/HELP/HUMAN and outbound timeout/failure. The simulator CLI remains `npm run demo:whatsapp`.

## Activation blockers before real traffic (not performed)

1. Obtain authorized Meta WhatsApp Business Account and phone-number ID, official Cloud API access, permissions, version, webhook subscription and approved business credentials; keep all secrets in a server managed secret store. The business operator chooses/verifies support contact. No test credential in this branch is real.
2. Implement secure account linking in authenticated existing Wakad flow, binding the signed provider contact to the verified Firebase UID and phone proof with explicit consent. Never trust a chat UID/phone alone, mint fake claims, or bypass the price/stock/order service. Production identity adapter and canonical service integration need independent review and tests.
3. Implement durable atomic replay/queue/session/outbox and post-crash order reconciliation, inbound capacity/backpressure, rate limits, retention/deletion, audit/monitoring, outbound receipt/uncertain delivery reconciliation, and secure server-side credentials. The current fixture uses memory only, so production remains blocked in code. A host must enforce HTTPS/TLS, stream/connection limits, queue admission, and proper acknowledgement before slow work. No route is mounted here.
4. Apply store's current goods restrictions, verified consent/opt-out and customer support process (including human handoff), privacy notice, permitted retention, platform rules and template approval rules; no marketing or restricted goods are enabled. Outside the customer-service window, no sending unless separately reviewed/authorized approved-template integration is built. No such integration exists here.
5. Test Meta's sandbox and Firebase emulator with synthetic identities and canonical role/stock/price/auth checks, and verify physical-device message/owner dashboard delivery. Only after successful security/operational review and explicit deployment decision should a separate production route become possible.

Sources for engineering protocol and policy:
- [Meta Webhooks: getting started](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/)
- [WhatsApp Business Platform overview and official Graph API endpoint](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview)
- [WhatsApp Business Messaging Policy](https://business.whatsapp.com/policy)

No deployment, real external HTTP, real accounts, messages, orders or payments were performed here.
