import { createCipheriv, createHmac } from "node:crypto";
import type { OrderId } from "../merchant/order";
import type { MerchantKey, MerchantParametersB64, SignatureB64, Signer } from "./types";

export function createSha512V2Signer(merchantKey: MerchantKey): Signer {
  // V2 uses the first 16 characters of the base64 key text as AES key bytes.
  const key = Buffer.alloc(16);
  Buffer.from(merchantKey.slice(0, 16), "utf8").copy(key);

  return {
    version: "HMAC_SHA512_V2",
    sign(parameters: MerchantParametersB64, order: OrderId): SignatureB64 {
      const cipher = createCipheriv("aes-128-cbc", key, Buffer.alloc(16));
      const derivedKey = Buffer.concat([cipher.update(order, "utf8"), cipher.final()]).toString(
        "base64",
      );
      // V2 authenticates with the base64 text, not the decoded ciphertext bytes.
      const digest = createHmac("sha512", Buffer.from(derivedKey, "utf8"))
        .update(parameters, "utf8")
        .digest("base64url");
      return digest as SignatureB64;
    },
  };
}
