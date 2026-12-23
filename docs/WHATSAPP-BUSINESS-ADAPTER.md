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
3. Implement durable atomic replay/queue/session/outbox and post-crash order reconciliation, inbound capacity/backpressure, rate limits, retention/deletion, audit/monitoring, outbound receipt/uncertain delivery reconciliation, and secure server-side credentials. The original fixture uses memory only; an optional Firestore-compatible transaction store now exists and has synthetic-driver coverage (see durable follow-on below). Production remains blocked in code until real emulator/provider/account/UI integration and deployment review. A host must enforce HTTPS/TLS, stream/connection limits, queue admission, and proper acknowledgement before slow work. No route is mounted here.
4. Apply store's current goods restrictions, verified consent/opt-out and customer support process (including human handoff), privacy notice, permitted retention, platform rules and template approval rules; no marketing or restricted goods are enabled. Outside the customer-service window, no sending unless separately reviewed/authorized approved-template integration is built. No such integration exists here.
5. Test Meta's sandbox and Firebase emulator with synthetic identities and canonical role/stock/price/auth checks, and verify physical-device message/owner dashboard delivery. Only after successful security/operational review and explicit deployment decision should a separate production route become possible.

Sources for engineering protocol and policy:
- [Meta Webhooks: getting started](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/)
- [WhatsApp Business Platform overview and official Graph API endpoint](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview)
- [WhatsApp Business Messaging Policy](https://business.whatsapp.com/policy)

No deployment, real external HTTP, real accounts, messages, orders or payments were performed here.

## Durable follow-on (still fixture-only)

`functions/whatsapp-state.cjs` now provides a Firestore-compatible server transaction interface:

- `requestLink(auth)` takes the trusted Firebase callable auth context, requires a recent verified phone sign-in (10 minutes), derives the intended sender solely from the verified phone claim and issues a 192-bit random one-use challenge expiring in five minutes. Never expose this function to unverified caller data. `consumeLink(sender, challenge)` is invoked for the signed webhook's `LINK <code>` command. It checks exact sender, tenant, unused challenge, expiry, matching account generation and existing link ownership atomically. Re-link after opt-out requires a fresh authenticated challenge. `unlink(auth)` revokes association and outstanding challenges. User must still be actively verified and eligible in production; periodic Firebase account revocation/phone-change checks and the actual authenticated account UI/callable wiring remain unimplemented.
- Optional durable state is now wired into the ordering core and Meta fixture: per-UID lease and revision, provider event replay record, persisted basket/quote/confirmation request ID, checkpoint before the canonical order submission, atomic session completion plus reply outbox, atomic send claim, and terminal accepted/rejected/rate-limited/uncertain acknowledgement. The fixture never retries an uncertain outbound send. An abandoned processing lease expires; a new user confirmation can retry the original frozen checkout request safely. Exact duplicate inbound events do not create a new order or re-send a finalized outbox. There is no automatic recovery of an event stuck mid-processing; operational reconciliation is still required before production.
- Opt-out/unlink revokes leases and clears ordinary drafts. An uncertain attempted checkout is retained to reconcile an order already potentially accepted (unlink cannot undo an already submitted or concurrently in-flight order); a new quote cannot silently replace an unresolved attempt. Pending reply claims re-check active link at claim time. In-flight sends cannot be recalled and a production sender must re-check opt-out immediately before dispatch. Link records use hashed sender identifiers, never a raw phone number; session may temporarily contain existing saved delivery details needed to preserve exact checkout retries. Complete success clears those details. Implement explicit retention/deletion/TTL, encryption & access review, worker reconciliation, capacity/rate limits, durable outbox delivery operations, and audit policy before allowing real data.
- Integration tests use the real existing canonical checkout and owner dashboard query through synthetic transaction/Firebase SDK fixtures. The durable adapter is not yet a deployed Firestore integration and has not been run against the actual Firestore emulator. Existing Firestore rules default-deny the new `wa_*` collections; keep them server-private. No production route or callable is mounted, and real activation remains blocked. LINK/STOP management acknowledgement uses the test transport; persistent delivery/replay of those management responses remains to be implemented before live traffic.

Test all three dedicated suites:
```
node --test tests/whatsapp-agent.test.cjs tests/whatsapp-meta-adapter.test.cjs tests/whatsapp-state.test.cjs
```
