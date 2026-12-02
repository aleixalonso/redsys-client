import { PaymentError } from "../errors";

declare const orderIdBrand: unique symbol;
/** OrderId for Redsys Ds_* wire fields. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export type OrderId = string & { readonly [orderIdBrand]: true };

/** Clock for Redsys Ds_* wire fields. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export interface Clock {
  now(): number;
}
/** RandomSource for Redsys Ds_* wire fields. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export interface RandomSource {
  nextUint32(): number;
}

/** parseOrderId for Redsys Ds_* wire fields. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export function parseOrderId(value: string): OrderId {
  if (!/^\d{4}[0-9A-Za-z]{0,8}$/.test(value)) {
    throw new PaymentError(
      "invalid-order",
      "Order ID must have 4 to 12 ASCII characters and start with four digits",
    );
  }
  return value as OrderId;
}

/** newOrderId for Redsys Ds_* wire fields. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export function newOrderId(clock: Clock, random: RandomSource): OrderId {
  // UTC month and day followed by eight uppercase base36 digits from one uint32 draw.
  const date = new Date(clock.now());
  const month = (date.getUTCMonth() + 1).toString().padStart(2, "0");
  const day = date.getUTCDate().toString().padStart(2, "0");
  const suffix = random.nextUint32().toString(36).toUpperCase().padStart(8, "0");
  return parseOrderId(month + day + suffix);
}
