import { PaymentError } from "../errors";

declare const cardTokenBrand: unique symbol;
/** Redsys-issued Ds_Merchant_Identifier card reference. Valid only within the TPV system. Never log it or include it in error messages. Manual "Petición de Tokenización (Pago por Referencia-Pago 1-Clic)", pp.49–50. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/tokenizacion-cit/ */
export type CardToken = string & { readonly [cardTokenBrand]: true };

/** Validate a 1–40 character ASCII alphanumeric card reference (SIS0541). The error never contains the value. Manual "Petición de pago con Tokenización", p.50; Parámetros xlsx, hoja Errores SIS. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/ */
export function parseCardToken(value: string): CardToken {
  if (typeof value !== "string" || !/^[0-9A-Za-z]{1,40}$/.test(value)) {
    throw new PaymentError(
      "malformed-parameters",
      "Card reference must have 1 to 40 ASCII letters or digits",
    );
  }
  return value as CardToken;
}
