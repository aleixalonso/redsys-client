# Runnable examples

Build first with `npm run build`, then run each file:

```sh
node examples/payment.mjs
node examples/three-ds.mjs
node examples/notification.mjs
node examples/refund.mjs
node examples/insite.mjs
node examples/moto.mjs
node examples/bizum.mjs
node examples/bizum-rtp.mjs
node examples/wallets.mjs
node examples/tokenisation.mjs
node examples/cancellations-and-auth-confirmation.mjs
```

Each script imports the built ESM entry, prints a labelled result, and exits non-zero on failure.

These examples never send anything to Redsys.

`npm run typecheck:examples` checks every example against the built declarations. CI runs every example after build.
