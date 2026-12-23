# Rupesh Traders WhatsApp ordering for Wakad Circle

Staged, disabled by default. No customer messages are sent during tests.

## Activation

1. Use the shop's Meta WhatsApp Business account and registered Cloud API number. Record its business account ID and phone number ID, not the display number. Set WHATSAPP_ENABLED=true, WA_BUSINESS_ID, WA_PHONE_ID and WA_VERSION (a supported Graph version including v) in functions/.env.wakad-kissan. Keep this configuration on subsequent deployments.
2. Run firebase functions:secrets:set NAME --project wakad-kissan separately for WA_SECRET (Meta app secret), WA_TOKEN (messaging access token) and WA_VERIFY (a fresh random webhook verification token). Enter values at the prompts only. Never put them in chat or source.
3. Optional AI fallback requires GEMINI_MODEL in that environment and GEMINI_API_KEY via the same secret command. Review data processing and pricing before enabling. Unmatched item text may be sent to Gemini, including personal information typed into item requests. The separate name, phone, address and UTR steps bypass AI. Without a model the local matcher still handles aliases, spelling and quantities.
4. From the repo root deploy the updated functions and shopkeeper hosting together with firebase deploy --only functions,hosting --project wakad-kissan after reviewing the deployment targets. Use the printed whatsappOrders HTTPS URL in Meta Webhooks, enter WA_VERIFY and subscribe to messages for the configured business account. Configure Firestore expiry policies for waSessions and waMessages on expiresAt or arrange equivalent cleanup. Logical session expiry after 24 hours alone does not delete data. Review service charges before enabling.
5. Test with a controlled number and test stock before sharing. Try Hi → name → WhatsApp mobile → PICKUP → 30 → 2 amul taza doodh → YES → CART → CONFIRM. Verify the WhatsApp label and stock in the owner portal. Test delivery with a full local address, check the displayed UPI recipient and amount against the bank, then manually verify the receipt before accepting. Never treat a UTR alone as proof. Reject abandoned reservations to release stock. Check refund obligations before rejecting paid orders.

## Scope

Text messages from Indian numbers. One active conversation and latest order per sender, separate from web account history. STATUS retrieves progress. RESET starts a new conversation without cancelling an order. The first message should be a greeting or a grocery list with quantities. Up to ten comma-separated requests per turn and 15 distinct cart lines. Up to five in-stock choices per request. A number selects a suggestion, YES adds it. CLEAR empties a basket. WhatsApp delivery costs ₹25 through ₹500 inclusive and is free above it. Website pricing is unchanged.

This low-volume endpoint processes replies synchronously with a single instance. Message IDs deduplicate completed turns and checkout IDs protect stock on retries. Network failures can repeat an outbound reply. No outbound marketing, automatic payment verification or unattended stock expiry. For higher traffic add a durable ordered queue and monitor latency, failed sends and abandoned orders.

[Meta webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started) · [WhatsApp Cloud API](https://www.postman.com/meta/whatsapp-business-platform/documentation/wlk6lh4/whatsapp-cloud-api) · [Gemini structured output](https://ai.google.dev/gemini-api/docs/structured-output)

