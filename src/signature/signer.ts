import { PaymentError } from "../errors";
import { createSha256V1Signer } from "./sha256-v1";
import { createSha512V2Signer } from "./sha512-v2";
import type { MerchantKey, SignatureVersion, Signer } from "./types";

/** DEFAULT_SIGNATURE_VERSION for Redsys Ds_* wire fields. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export const DEFAULT_SIGNATURE_VERSION: SignatureVersion = "HMAC_SHA512_V2";

/** isSignatureVersion for Redsys Ds_* wire fields. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export function isSignatureVersion(value: string): value is SignatureVersion {
  return value === "HMAC_SHA256_V1" || value === "HMAC_SHA512_V2";
}

/** createSigner for Redsys Ds_* wire fields. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export function createSigner(version: SignatureVersion, merchantKey: MerchantKey): Signer {
  switch (version) {
    case "HMAC_SHA256_V1":
      return createSha256V1Signer(merchantKey);
    case "HMAC_SHA512_V2":
      return createSha512V2Signer(merchantKey);
    default:
      throw new PaymentError("unsupported-signature-version", "Unsupported signature version");
  }
}
