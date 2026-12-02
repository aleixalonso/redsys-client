import { base64ToBytes, bytesToBase64, fromBase64 } from "../merchant/codec";
import type { OrderId } from "../merchant/order";
import { deriveV1Key } from "./des";
import type { MerchantKey, MerchantParametersB64, SignatureB64, Signer } from "./types";

/** Create a HMAC_SHA256_V1 Ds_Signature signer. Manual Anexo 2, pp.62–63. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export function createSha256V1Signer(merchantKey: MerchantKey): Signer {
  const key = base64ToBytes(merchantKey);
  return {
    version: "HMAC_SHA256_V1",
    async sign(parameters: MerchantParametersB64, order: OrderId): Promise<SignatureB64> {
      // V1 HMAC uses decoded ciphertext bytes, not its base64 text. Manual Anexo 2, pp.62–63.
      const derived = deriveV1Key(key, new TextEncoder().encode(order));
      const hmacKey = await crypto.subtle.importKey(
        "raw",
        new Uint8Array(derived),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      );
      const digest = new Uint8Array(
        await crypto.subtle.sign("HMAC", hmacKey, new TextEncoder().encode(parameters)),
      );
      return fromBase64(bytesToBase64(digest)) as SignatureB64;
    },
  };
}
