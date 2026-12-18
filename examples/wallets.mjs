import { createRedsysClient, parseOrderId, toAmountInCents } from "../dist/esm/index.js";
import { assert, clientOptions, endpoints, fakeTransport } from "./lib/fixture.mjs";

// Wallet tokens come from the Apple or Google SDK. This example never talks to Redsys.
try {
  for (const [
    label,
    origin,
    data,
    orderText,
  ] of /** @type {Array<[string, "Apple" | "Android", string, string]>} */ ([
    ["Apple", "Apple", "A1B2C3D4", "1234567905"],
    ["Google", "Android", "YWJjZA==", "1234567906"],
  ])) {
    const client = createRedsysClient(
      clientOptions(
        fakeTransport((request, fields) => {
          assert(request.url === endpoints.process, "Wrong wallet endpoint");
          assert(
            fields.DS_XPAYTYPE === label && fields.DS_XPAYORIGEN === "WEB",
            "Wrong wallet fields",
          );
          assert(fields.DS_XPAYDATA === data, "Wallet payload changed");
        }),
      ),
    );
    const result = await client.processPayment({
      order: parseOrderId(orderText),
      amount: toAmountInCents(100),
      xpay: { origin, type: "WEB", data },
    });
    assert(result.outcome === "authorised", `Unexpected ${label} outcome: ${result.outcome}`);
    console.log(`wallets: ${label}=${result.outcome}`);
  }
} catch (error) {
  console.error("wallets: failed", error);
  process.exitCode = 1;
}
