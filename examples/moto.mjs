import { createRedsysClient, parseOrderId, toAmountInCents } from "../dist/esm/index.js";
import { assert, clientOptions, endpoints, fakeTransport } from "./lib/fixture.mjs";

try {
  for (const [label, transactionType, orderText] of [
    ["payment", "0", "1234567901"],
    ["preauthorisation", "1", "1234567902"],
  ]) {
    const client = createRedsysClient(
      clientOptions(
        fakeTransport(
          (request, fields) => {
            assert(request.url === endpoints.process, "Wrong MOTO endpoint");
            assert(fields.Ds_Merchant_DirectPayment === "moto", "Missing MOTO flag");
            assert(
              fields.Ds_Merchant_TransactionType === transactionType,
              "Wrong MOTO transaction type",
            );
          },
          { Ds_TransactionType: transactionType },
        ),
      ),
    );
    const input = {
      order: parseOrderId(orderText),
      amount: toAmountInCents(100),
      card: { pan: "4548814479727229", expiryDate: "2812", cvv2: "123" },
    };
    const result =
      label === "payment"
        ? await client.processMotoPayment(input)
        : await client.preauthorizeMoto(input);
    assert(result.outcome === "authorised", `Unexpected ${label} outcome: ${result.outcome}`);
    console.log(`moto: ${label}=${result.outcome}`);
  }
} catch (error) {
  console.error("moto: failed", error);
  process.exitCode = 1;
}
