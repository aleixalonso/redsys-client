import { createRedsysClient, parseOrderId, toAmountInCents } from "../dist/esm/index.js";
import { assert, clientOptions, endpoints, fakeTransport } from "./lib/fixture.mjs";

try {
  for (const [label, type, response, orderText] of [
    ["payment cancellation", "45", "0400", "1234567910"],
    ["authentication-confirmation cancellation", "47", "0400", "1234567911"],
    ["authentication confirmation", "8", "0900", "1234567912"],
  ]) {
    const client = createRedsysClient(
      clientOptions(
        fakeTransport(
          (request, fields) => {
            assert(request.url === endpoints.process, "Wrong transaction endpoint");
            assert(fields.Ds_Merchant_TransactionType === type, `Wrong ${label} transaction type`);
          },
          { Ds_Response: response, Ds_TransactionType: type },
        ),
      ),
    );
    const input = { order: parseOrderId(orderText), amount: toAmountInCents(100) };
    const result =
      type === "45"
        ? await client.cancelPayment(input)
        : type === "47"
          ? await client.cancelAuthenticationConfirmation(input)
          : await client.confirmAuthentication(input);
    assert(result.outcome === "authorised", `Unexpected ${label} outcome: ${result.outcome}`);
    console.log(`cancellations-and-auth-confirmation: ${label}=${result.outcome}`);
  }
} catch (error) {
  console.error("cancellations-and-auth-confirmation: failed", error);
  process.exitCode = 1;
}
