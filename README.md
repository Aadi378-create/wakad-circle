# Wakad Kissan

A responsive kirana commerce prototype with category/search filters, price sorting, cart, address validation, cash-on-delivery demo checkout, stock deduction, product creation, price and inventory editing, and order status management.

Run `node server.cjs` and visit http://localhost:4173.

Double-click `Start Demo.cmd` on this PC to open the presentation. Click **Start shopkeeper demo** for a five-step guided walkthrough. Presentation data is browser-local, requires no SMS, and sends no real orders. Free delivery begins at ₹200; below that the fee is ₹25.

## Firebase mode

The registered Firebase project is `wakad-kissan`. Its public web configuration is in `dist/firebase-config.js`. Use the **Firebase mode** button or `?mode=live` to load Firebase Authentication and Firestore. Presentation mode stays separate from cloud records.

The code includes Phone OTP with reCAPTCHA, resend cooldown, error handling and sign-out; realtime Firestore reads; and callable backend functions for price changes, product creation, stock deduction and order management. Firebase rules prohibit direct client writes. Orders use server catalog prices and an atomic stock transaction; a request ID prevents duplicate checkout submissions.

To finish deployment after billing and Firebase CLI sign-in:

1. Enable the Blaze plan for SMS and Cloud Functions. Enable Phone authentication, authorize the deployed storefront domain, and allow India in the SMS region policy.
2. Run `npx firebase-tools login`, then `npm --prefix functions install`.
3. Run `npx firebase-tools deploy --only firestore:rules,functions --project wakad-kissan`.
4. Sign in to the app with the shopkeeper's phone number. An authorized Admin environment must apply the `shopkeeper: true` custom claim, using `scripts/set-shopkeeper.cjs` or the Firebase Admin SDK. A public user cannot self-assign this role.
5. Sign out and back in, then seed the empty catalog from the shopkeeper workspace.

Do not store service-account files or CLI authorization codes in this repository. No payment gateway is included; checkout uses cash on delivery. Firebase setup and end-to-end SMS must be verified before real orders are accepted.
