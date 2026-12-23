# Rupesh Traders local chat demo

Separate Meta-independent demo, local only: http://127.0.0.1:8796/. No public ingress, actual WhatsApp, real stock/orders, paid API or cloud credentials. The local browser chat uses installed Ollama qwen3:1.7b at 127.0.0.1:11434 only for unresolved natural-language grocery search interpretation. Its JSON output is bounded and matched to synthetic products by native matching; it has no tools, payment or direct write capability. Native chat confirms exact pack/quantity, prices/stock and explicit CONFIRM before invoking the existing native canonical checkout on a dedicated fresh Firestore demo emulator. Model failure falls back to deterministic matching. MAX 160 chars, filters obvious phone/UTR/email/URL, no real details should be entered; no real payment instructions or UTR. The chat is a single local synthetic kiosk, not a real authenticated multi-user service.

Start from this isolated worktree in PowerShell:

    & .\scripts\start-rupesh-local-demo.ps1

Java, Node and the locally installed Firestore emulator v1.22.0 required. Ports 8187 and 8796 must be free. The launcher owns its local emulator and Node worker, with no import/export; Ctrl+C stops them, or in a second PowerShell from this worktree:

    & .\scripts\start-rupesh-local-demo.ps1 -Stop

The launcher stops only its own processes and removes its stop marker. Ollama is optional and is not started/stopped by this script. Example: please send me two 500ml packs of Amul Taaza milk -> YES -> CART -> CONFIRM -> STATUS. RESET starts a fresh basket (may retain prior synthetic stock/order until the whole emulator restarts). PICKUP/DELIVERY chooses preconfigured synthetic fulfillment only with an empty basket. Test-only display branding, Wakad Kissan storefront remains unchanged.

Offline regression: node --test tests/rupesh-local-demo.test.cjs. Actual local smoke verified real Ollama Qwen interpretation, HTML/status routes, native canonical ₹500 pickup checkout, Pending confirmation/Unpaid and reset. No public or Meta traffic.
