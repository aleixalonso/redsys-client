import { PaymentError } from "../errors";
import type { MerchantKey } from "./types";

export function parseMerchantKey(input: string): MerchantKey {
  if (
    input.length === 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(input) ||
    input.length % 4 === 1 ||
    Buffer.from(input, "base64").length !== 24
  ) {
    throw new PaymentError("invalid-key", "Merchant key must be base64 text encoding 24 bytes");
  }
  return input as MerchantKey;
}
