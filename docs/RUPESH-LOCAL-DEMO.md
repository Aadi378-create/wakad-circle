# Rupesh Traders local chat demo

Separate Meta-independent demo, local only: http://127.0.0.1:8796/. No public ingress, actual WhatsApp, real stock/orders, paid API or cloud credentials. The local browser chat uses installed Ollama qwen3:1.7b at 127.0.0.1:11434 only for unresolved natural-language grocery search interpretation. Its JSON output is bounded and matched to synthetic products by native matching; it has no tools, payment or direct write capability. Native chat confirms exact pack/quantity, prices/stock and explicit CONFIRM before invoking the existing native canonical checkout on a dedicated fresh Firestore demo emulator. Model failure falls back to deterministic matching. MAX 160 chars, filters obvious phone/UTR/email/URL, no real details should be entered; no real payment instructions or UTR. The chat is a single local synthetic kiosk, not a real authenticated multi-user service.

Start from this isolated worktree in PowerShell:

    & .\scripts\start-rupesh-local-demo.ps1

Java, Node and the locally installed Firestore emulator v1.22.0 required. Ports 8187 and 8796 must be free. The launcher owns its local emulator and Node worker, with no import/export; Ctrl+C stops them, or in a second PowerShell from this worktree:

    & .\scripts\start-rupesh-local-demo.ps1 -Stop

The launcher stops only its own processes and removes its stop marker. Ollama is optional and is not started/stopped by this script. Example: please send me two 500ml packs of Amul Taaza milk -> YES -> CART -> CONFIRM -> STATUS. RESET starts a fresh basket (may retain prior synthetic stock/order until the whole emulator restarts). PICKUP/DELIVERY chooses preconfigured synthetic fulfillment only with an empty basket. Test-only display branding, Wakad Kissan storefront remains unchanged.

Offline regression: node --test tests/rupesh-local-demo.test.cjs. Actual local smoke verified real Ollama Qwen interpretation, HTML/status routes, native canonical ₹500 pickup checkout, Pending confirmation/Unpaid and reset. No public or Meta traffic.

## Conversational upgrade

Ask natural questions such as “what is in my basket?”, “what do you have?”, “price of milk”, “kitna hua”, or “where is my order?”. Context-aware YES/NO and Hinglish equivalents apply to pending pack suggestions. Removing a unique basket item or changing its quantity re-checks live synthetic stock and invalidates the old review. CONFIRM before review shows the authoritative bill rather than running a product search or sending an order. A plain YES at the review step asks for explicit confirm order. The installed local Qwen can classify only read-only question intents and interpret grocery search text; neither model output can authorize a mutation or checkout. Matching, item choices, prices, fulfillment and canonical checkout remain deterministic. The upgraded browser HTTP flow was verified with natural grocery phrasing, basket question, Hinglish YES, review, explicit confirmation, status and reset. Local demo remains synthetic-only.

Regression: node --test tests/rupesh-conversation.test.cjs tests/rupesh-local-demo.test.cjs
## Conversation polish and website option

This version adds concise friendly automated-assistant replies, formatted basket/review lines, pending pack clarification, multi-item prompts, recent synthetic order status, modest Hinglish adaptation, contextual suggested replies, message timestamps, genuine processing indicator, responsive chat bubbles and an explicit demo banner. Budget queries such as groceries under Rs 100 filter actual in-stock single-pack prices; delivery is separate. Unavailable products ask for brand/size and show actual available items, never silently substitute. The Shop website link opens the separately existing customer shop https://wakad-circle.web.app/ in a new tab (canonical URL in repository README and customer HTML); it sends no chat/cart data, does not navigate automatically, and is not the synthetic demo checkout. No website order was placed during testing. Repeat-last synthetic order drafting is implemented as described below.

Verified from the actual local HTTP entry point: safe storefront link markup, browser client syntax, budget filter, multi-item milk and atta, Hinglish approval of individual pack, dynamic review suggestion, Rs 560 reviewed pickup, explicit confirmation and synthetic Pending confirmation/Unpaid status; reset afterward.
## Website-first, chat fallback

Welcome prioritizes visiting the canonical existing shop to browse the full catalog, choose packs and check out independently. A prominent "Shop online" header link and in-message CTA use https://wakad-circle.web.app/ with a new-tab/no-referrer link. Selected relevant catalog, price, budget or product replies offer the website at a bounded cadence; an explicit website request always receives the option, but order review, approvals and confirmation do not receive repetitive CTAs. Chat fallback remains complete and helpful. No cart or conversation data is transferred, no auto-navigation, no website orders or external requests were performed during testing.

Verified local browser HTML and client JavaScript CTA, website-first welcome, catalog link, no immediate repetitive link, native synthetic Rs 60 pickup review/confirmation and explicit later website request. Eight regression tests passed.
## Repeat last synthetic order

Within the local browser session, the assistant remembers the last confirmed canonical synthetic order and its explicitly reviewed pack descriptors. "Repeat last order" or the contextual quick reply rechecks the canonical order items and exact current pack identity/stock/price, then creates a fresh editable draft only. Changed prices and unavailable packs are shown; nothing is silently substituted, quantity reduced, paid or submitted. An existing basket or pending pack choice is never overwritten. RESET preserves the last confirmed order in this local process, while restart removes all synthetic state. Review and explicit confirm are required again, and the draft has a new checkout request ID. No real account history, real storage or cross-process persistence.

Nine regression tests passed, including price changes, unavailable items and duplicate confirmations. Actual live local HTTP + dedicated demo Firestore count verified zero orders initially, one after first synthetic checkout, unchanged during copy/review, two after explicit reordered checkout and unchanged on duplicate confirm. Basket reset after test (last synthetic smoke order remains repeatable).