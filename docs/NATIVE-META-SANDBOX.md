# Rupesh Traders WhatsApp sandbox for Wakad Kissan (separate branch)

**Current status: locked Meta, fixture-only.** The latest staging branch explicitly rejects live Graph launch or EnableTestSends before reading the real vault. The earlier activation steps below are future requirements, not runnable live instructions. Use only the independent fake-vault self-test and dedicated emulator. The native signed path now shares the local conversational engine and durable synthetic replay/session/outbox; see RUPESH-LOCAL-DEMO.md. No real sends or public routes.

Based on native Codex commit 80dc6f43b7fa2187dc9acca6a889aac93b6d6f0b. This branch preserves the natural-language matcher, exact pack/quantity confirmation, native canonical checkout, payment-state rules (delivery Rs 25 through Rs 500 inclusive), and owner dashboard order source.

The assigned test phone +1 555 645 4480, phone ID 1549533331577899, WABA ID 1364834919046339 and app ID 1501175121341493 are routed only by signed webhook. Single enrolled recipient; all others silently ignored. The native emulator path maps that consenting test recipient to one synthetic identity and accepts only fixed synthetic demo data and commands. No real customer identity linking or order. Native AI is disabled for this test. Native payment instructions are replaced by a simulated UPI notice; never submit money or UTR. Stock and orders are isolated on 127.0.0.1:8187, project demo-wakad-meta-sandbox, and a test-only catalogue is seeded. This branch disables native public WhatsApp activation outside its original audit emulator. The separate sandbox runner binds 127.0.0.1:8795, path /webhooks/whatsapp. No public HTTPS proxy, webhook subscription or provider send performed. Other previous isolated Dot branches remain separate.

## Offline tests (Node 22+ and isolated Firestore emulator)

Install dependencies in this worktree (npm ci, npm --prefix functions ci), or use NODE_PATH pointing to the existing local checkout dependencies. Start a fresh dedicated local Firestore emulator on 127.0.0.1:8187 with project demo-wakad-meta-sandbox, single-project mode and no import/export. Set FIRESTORE_EMULATOR_HOST=127.0.0.1:8187, GCLOUD_PROJECT=demo-wakad-meta-sandbox, GOOGLE_CLOUD_PROJECT=demo-wakad-meta-sandbox, WHATSAPP_ENABLED=false. Do not supply any cloud application credentials. Run:

node --test tests/native-meta-sandbox.test.cjs tests/whatsapp.test.cjs

The test uses a fake transport and a synthetic recipient only, no Meta requests. Use a fresh emulator per run to avoid intentional test data persisting.

## Separately authorized live sandbox test (not performed)

Run node scripts/native-meta-sandbox.cjs only after the same dedicated emulator is confirmed. Default disabled. Explicit WAKAD_META_TEST_ENABLED=1 and WAKAD_META_TEST_SEND=1 required to enable actual test transport. Supply nonsecret WAKAD_META_APP_ID, WAKAD_META_PHONE_ID, WAKAD_META_WABA_ID matching the assigned IDs; WAKAD_META_GRAPH_VERSION verified in the console; WAKAD_META_TEST_RECIPIENT single Meta-enrolled consenting test number (digits only); WAKAD_META_VERIFY_TOKEN, WAKAD_META_APP_SECRET, WAKAD_META_ACCESS_TOKEN securely injected via approved secret manager or secure process input. Never log, commit, paste or expose secrets. Obtain approved HTTPS ingress only for this path and host with request/rate limits, then subscribe to messages and verify the Meta callback. No activation until approval and necessary credentials/ingress.

Guided synthetic conversation: HI -> Demo Customer -> 9888888888 (synthetic, not recipient's real phone) -> PICKUP -> 30 -> 2 amul taza doodh -> YES -> CART -> CONFIRM -> STATUS. For delivery use Synthetic Demo Address Wakad 411057 and DELIVERY; the reply says SIMULATED UPI ONLY. Never enter real details. The synthetic order can be inspected in the dedicated emulator's orders collection.

The original native checkout relies on synthetic WhatsApp auth claims; this is not a verified production identity link. Do not deploy this test adapter or production native WhatsApp endpoint, and do not connect it to live stock/accounts/orders. Production requires secure authenticated linking, durable replay/outbox incl. opt-out, retention, provider verification and approved checkout/security review. The stage-only STOP and event cap are in process memory; native emulator state remains until discarded.

## Secure Windows launcher

From the isolated kirana-meta-sandbox worktree, after explicitly approved Meta test sends, run:

    powershell -NoProfile -File .\scripts\start-native-meta-sandbox.ps1 -EnableTestSends -NoPrompt

The default vault is %LOCALAPPDATA%\WakadMetaTest\config.dpapi.clixml. It must be a DPAPI Export-Clixml dictionary or object containing SecureString entries WAKAD_META_ACCESS_TOKEN, WAKAD_META_GRAPH_VERSION, WAKAD_META_APP_SECRET, WAKAD_META_VERIFY_TOKEN and WAKAD_META_TEST_RECIPIENT. The launcher reads only these five fields, never prints or rewrites the vault, and passes them to the Node child process only; it restores process environment on exit. Without -NoPrompt, missing app secret, verify token and recipient can be entered with masked interactive prompts. Missing token/version fails closed. Do not pass plaintext credentials as arguments.

Java, Node and the verified Firestore emulator jar v1.22.0 must be installed. Ports 8187 and 8795 must be free. This script starts and owns a fresh single-project in-memory emulator, does not import remote data, and stops its owned processes on exit. The webhook only binds loopback 127.0.0.1:8795/webhooks/whatsapp. Do not expose any other local port, filesystem or path. Public HTTPS ingress and Meta subscription are separate, not installed by the launcher. Proxy must preserve raw POST bytes and X-Hub-Signature-256, strip unauthenticated access to every other path, limit requests, and avoid logging query/body/headers; verify token is in GET query.

For offline verification, create a distinct fixture DPAPI vault (never real vault), each field a fake SecureString, and run the launcher with -VaultPath <fixture-path> -FixtureSelfTest -NoPrompt. This uses fake outbound HTTP, starts real loopback ingress, checks verification challenge, wrong token, exact path, raw signed POST, wrong signature and oversize rejection, then removes its processes. The launcher does not delete the vault. Do not combine fixture mode with -EnableTestSends.