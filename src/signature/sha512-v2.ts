import { bytesToBase64, fromBase64 } from "../merchant/codec";
import type { OrderId } from "../merchant/order";
import type { MerchantKey, MerchantParametersB64, SignatureB64, Signer } from "./types";

/** Create a HMAC_SHA512_V2 Ds_Signature signer. The manual's HMAC_SHA512_V1 in §3 p.11 is a typo; the developer site specifies V2. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export function createSha512V2Signer(merchantKey: MerchantKey): Signer {
  const key = new TextEncoder().encode(merchantKey.slice(0, 16));
  return {
    version: "HMAC_SHA512_V2",
    async sign(parameters: MerchantParametersB64, order: OrderId): Promise<SignatureB64> {
      const aesKey = await crypto.subtle.importKey("raw", key, { name: "AES-CBC" }, false, [
        "encrypt",
      ]);
      const encrypted = new Uint8Array(
        await crypto.subtle.encrypt(
          { name: "AES-CBC", iv: new Uint8Array(16) },
          aesKey,
          new TextEncoder().encode(order),
        ),
      );
      // V2 HMAC key is UTF-8 of the base64 ciphertext text. Manual §3, pp.12–13.
      const derivedText = bytesToBase64(encrypted);
      const hmacKey = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(derivedText),
        { name: "HMAC", hash: "SHA-512" },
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
