import type { OrderId } from "../merchant/order";

/** SignatureVersion for Redsys Ds_* wire fields. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export type SignatureVersion = "HMAC_SHA256_V1" | "HMAC_SHA512_V2";
declare const merchantKeyBrand: unique symbol;
/** MerchantKey for Redsys Ds_* wire fields. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export type MerchantKey = string & { readonly [merchantKeyBrand]: true };
declare const parametersBrand: unique symbol;
/** MerchantParametersB64 for Redsys Ds_* wire fields. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export type MerchantParametersB64 = string & { readonly [parametersBrand]: true };
declare const signatureBrand: unique symbol;
/** SignatureB64 for Redsys Ds_* wire fields. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export type SignatureB64 = string & { readonly [signatureBrand]: true };

/** Signer for Redsys Ds_* wire fields. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export interface Signer {
  readonly version: SignatureVersion;
  sign(parameters: MerchantParametersB64, order: OrderId): Promise<SignatureB64>;
}
