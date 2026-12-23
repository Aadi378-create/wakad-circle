# Wakad Circle WhatsApp order assistant prototype

**Status: SIMULATION ONLY. WhatsApp Business is not connected.** There is no webhook, live messaging, Firebase connection, payment connection, Meta account credential, or deployment in this branch's simulator.

The deterministic assistant supports menu browsing/product-name search, cart quantities, saved delivery address or pickup selection, cash or UPI-after-acceptance preference, an itemised canonical-price quote and an explicit one-time `CONFIRM <code>` step. No bank/card/OTP or new address details are requested. Only an already linked, verified synthetic identity can place a prototype order; the resolver ignores user-authored identity text.

## Run it locally

Requires Node 22 or later. The simulator and its dedicated tests need no external Firebase dependencies, credentials or network. The CLI uses a synthetic shop and account:
```sh
npm run demo:whatsapp
# Send individual lines, e.g.
MENU
FIND rice
ADD 1 2
PICKUP 30
PAYMENT CASH
CHECKOUT
# Copy the actual confirmation code displayed by the simulator.
CONFIRM <actual code>
EXIT
```
A `[SIMULATED SHOPKEEPER]` line shows the order delivered to the existing shopkeeper order-channel callback. It is not the production dashboard.

```sh
node --test tests/whatsapp-agent.test.cjs
```

The fixture routes through the actual `placeOrder` callable handler with a synthetic verified phone claim and a synthetic transactional Firestore SDK. That handler performs server quoting, stock reservation, order-limit checks, payment-method validation, and canonical order document writes. Its order record is delivered to the existing `orderChannel` owner query through a simulated SDK. No real bank transaction, WhatsApp message, customer account or production order is created. `STATUS` reports the status at submission only; live status remains available in Wakad after actual integration.

## Fail-safe behavior

- Account identity comes from the trusted injected resolver, not message content. The entry point accepts only the simulation provider.
- The final quote displays items, subtotal, delivery fee, total, pickup/selected saved-address label, and payment preference. An explicit matching confirmation code is mandatory. Basket/fulfilment edits invalidate unsubmitted quotes.
- Request ID is frozen with that quote; a network failure retains the same request and blocks edits. Retrying that confirmation uses the existing callable's idempotency protection. A definite rejection requires a new quote. Replayed message IDs are deduplicated, and per-account concurrent messages serialize.
- In-memory simulator state and response caches are bounded and disposable. They're **not** a production durability solution: a process restart loses drafts and retry state, and replay protection has no cross-worker persistence.
- The app does not collect money; UPI remains payable after store acceptance via the existing manually verified order workflow.

## Activation checklist (not performed)

1. Set up and verify the store's official WhatsApp Business account/number with Meta or an approved provider; obtain business approval for actual message traffic and data handling. Store tokens and signing secrets outside git in a managed secret store.
2. Build a provider-specific incoming event adapter; verify the signed webhook and request origin using the provider's current documentation, use server-generated contact/event identifiers, reject malformed/unverified events, and protect against replay. Do not start an outbound campaign.
3. Implement secure account linking in the signed-in Wakad flow. Require proof that the WhatsApp identity is associated with the actual verified Firebase customer UID; enforce existing authorization, rate limiting, store settings, and account isolation. Do not fabricate phone claims, accept a user-supplied UID, or bypass callable authorization. Replace the synthetic actor adapter with an authenticated server-side canonical checkout service only after review.
4. Provide a reviewed durable session + idempotency store with atomic per-account transitions across workers, expiry/retention/deletion, retry reconciliation after restart, safe audit logs without raw addresses, OTPs or payment details, and owner-visible operational failure alerts.
5. Verify current platform terms and messaging consent/opt-out requirements, transactional replies, approved templates where required, retention, customer support, and a privacy notice before real recipients. No marketing content is part of this prototype.
6. Test a provider test sandbox and independent Firebase emulator with synthetic identities first; verify account isolation, message retries, quote expiry/stock/price changes, receipt and actual admin query delivery, then deliberately enable production only following an authorized physical pilot. The current test is a transaction/SDK fixture, not a physical-phone or live provider end-to-end test.
