import { createCipheriv, createHmac } from "node:crypto";
import type { OrderId } from "../merchant/order";
import type { MerchantKey, MerchantParametersB64, SignatureB64, Signer } from "./types";

export function createSha256V1Signer(merchantKey: MerchantKey): Signer {
  const key = Buffer.from(merchantKey, "base64");

  return {
    version: "HMAC_SHA256_V1",
    sign(parameters: MerchantParametersB64, order: OrderId): SignatureB64 {
      const orderBytes = Buffer.from(order, "utf8");
      // V1 pads the order with zero bytes only to the next 8-byte boundary.
      const padded = Buffer.concat([orderBytes, Buffer.alloc((8 - (orderBytes.length % 8)) % 8)]);
      const cipher = createCipheriv("des-ede3-cbc", key, Buffer.alloc(8));
      cipher.setAutoPadding(false);
      const encryptedOrder = Buffer.concat([cipher.update(padded), cipher.final()]).toString(
        "base64",
      );
      const digest = createHmac("sha256", Buffer.from(encryptedOrder, "base64"))
        .update(parameters, "utf8")
        .digest("base64url");
      return digest as SignatureB64;
    },
  };
}
