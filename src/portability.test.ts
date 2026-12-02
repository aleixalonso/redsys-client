import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createRedsysClient } from "./client";
import { encodeMerchantParameters } from "./merchant/codec";
import { parseOrderId } from "./merchant/order";
import { toAmountInCents } from "./merchant/parameters";
import { verifyNotification } from "./notification/verify";
import { parseMerchantKey } from "./signature/key";
import { createSigner } from "./signature/signer";
import type { MerchantParametersB64 } from "./signature/types";

// The search terms are assembled so this test does not flag itself.
test("source stays portable and signing works without Node globals", async () => {
  const files = (directory: string): string[] =>
    readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const path = join(directory, entry.name);
      return entry.isDirectory()
        ? files(path)
        : path.endsWith(".ts") && !path.endsWith("portability.test.ts")
          ? [path]
          : [];
    });
  const forbidden = [
    "node:" + "crypto",
    "node:" + "buffer",
    "Buf" + "fer",
    "pro" + "cess.",
    "req" + "uire(",
  ];
  for (const file of files("src"))
    for (const term of forbidden)
      expect(readFileSync(file, "utf8"), `${file}: ${term}`).not.toContain(term);
  const globals = globalThis as Record<string, unknown>;
  const saved = globals["Buf" + "fer"];
  try {
    delete globals["Buf" + "fer"];
    const key = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
    const params =
      "eyJEU19NRVJDSEFOVF9BTU9VTlQiOiI5OTkiLCJEU19NRVJDSEFOVF9PUkRFUiI6IjEyMzQ1Njc4OTAiLCJEU19NRVJDSEFOVF9NRVJDSEFOVENPREUiOiI5OTkwMDg4ODEiLCJEU19NRVJDSEFOVF9DVVJSRU5DWSI6Ijk3OCIsIkRTX01FUkNIQU5UX1RSQU5TQUNUSU9OVFlQRSI6IjAiLCJEU19NRVJDSEFOVF9URVJNSU5BTCI6IjEiLCJEU19NRVJDSEFOVF9NRVJDSEFOVFVSTCI6Imh0dHA6XC9cL3d3dy5wcnVlYmEuY29tXC91cmxOb3RpZmljYWNpb24ucGhwIiwiRFNfTUVSQ0hBTlRfVVJMT0siOiJodHRwOlwvXC93d3cucHJ1ZWJhLmNvbVwvdXJsT0sucGhwIiwiRFNfTUVSQ0hBTlRfVVJMS08iOiJodHRwOlwvXC93d3cucHJ1ZWJhLmNvbVwvdXJsS08ucGhwIn0" as MerchantParametersB64;
    expect(await createSigner("HMAC_SHA512_V2", key).sign(params, parseOrderId("1234567890"))).toBe(
      "Vjo02eSWq249IeZZp3R-ArFnGLhKY0OuzDDlx1BuVtZDC2yhczA7_11uZhsYzLZBCMFAz8u8uzGDX3AErHKmmw",
    );
    expect(await createSigner("HMAC_SHA256_V1", key).sign(params, parseOrderId("1234567890"))).toBe(
      "Yx3zR6dIlm1GdJjKSBP9vX6qV-iedPxPSMnZGpUhfPI",
    );
    const order = parseOrderId("1234567890");
    const response = {
      Ds_Order: order,
      Ds_Amount: "100",
      Ds_Response: "0000",
      Ds_Currency: "978",
      Ds_MerchantCode: "999008881",
      Ds_TransactionType: "0",
    };
    const encoded = encodeMerchantParameters(response);
    const signature = await createSigner("HMAC_SHA512_V2", key).sign(encoded, order);
    const api = createRedsysClient({
      merchantKey: key,
      merchantCode: "999008881",
      terminal: "001",
      transport: {
        send: async () => ({
          status: 200,
          headers: {},
          body: JSON.stringify({
            Ds_SignatureVersion: "HMAC_SHA512_V2",
            Ds_MerchantParameters: encoded,
            Ds_Signature: signature,
          }),
        }),
      },
    });
    expect((await api.processPayment({ order, amount: toAmountInCents(100) })).outcome).toBe(
      "authorised",
    );
    expect(
      (
        await verifyNotification(
          { signatureVersion: "HMAC_SHA512_V2", merchantParameters: encoded, signature },
          key,
        )
      ).ok,
    ).toBe(true);
  } finally {
    globals["Buf" + "fer"] = saved;
  }
  if (existsSync("dist/esm/index.js"))
    expect(readFileSync("dist/esm/index.js", "utf8")).not.toContain("node:" + "crypto");
});
