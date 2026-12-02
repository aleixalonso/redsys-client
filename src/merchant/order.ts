import { PaymentError } from "../errors";

declare const orderIdBrand: unique symbol;
export type OrderId = string & { readonly [orderIdBrand]: true };

export interface Clock {
  now(): number;
}
export interface RandomSource {
  nextUint32(): number;
}

export function parseOrderId(value: string): OrderId {
  if (!/^\d{4}[0-9A-Za-z]{0,8}$/.test(value)) {
    throw new PaymentError(
      "invalid-order",
      "Order ID must have 4 to 12 ASCII characters and start with four digits",
    );
  }
  return value as OrderId;
}

export function newOrderId(clock: Clock, random: RandomSource): OrderId {
  // Four decimal digits from whole epoch seconds modulo 10,000 and eight uppercase base36 digits from one uint32 draw.
  const prefix = (Math.floor(clock.now() / 1000) % 10_000).toString().padStart(4, "0");
  const suffix = random.nextUint32().toString(36).toUpperCase().padStart(8, "0");
  return parseOrderId(prefix + suffix);
}
