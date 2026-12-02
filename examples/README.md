# Runnable examples

Build first with `npm run build`, then run each file:

```sh
node examples/payment.mjs
node examples/three-ds.mjs
node examples/notification.mjs
node examples/refund.mjs
```

Each script imports the built ESM entry, prints a labelled result, and exits non-zero on failure.

These examples never send anything to Redsys.
