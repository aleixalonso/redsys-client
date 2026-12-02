import { PaymentError } from "../errors";
import { base64ToBytes } from "../merchant/codec";
import type { MerchantKey } from "./types";

/** Validate a portal merchant key for Ds_Signature derivation. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export function parseMerchantKey(input: string): MerchantKey {
  try {
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(input) || base64ToBytes(input).length !== 24)
      throw new Error("Invalid key");
    return input as MerchantKey;
  } catch {
    throw new PaymentError("invalid-key", "Merchant key must be base64 text encoding 24 bytes");
  }
}
