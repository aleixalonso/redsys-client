import type { OrderId } from "../merchant/order";

/** Allowed Ds_SignatureVersion values. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export type SignatureVersion = "HMAC_SHA256_V1" | "HMAC_SHA512_V2";
declare const merchantKeyBrand: unique symbol;
/** Branded merchant key used to produce Ds_Signature. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export type MerchantKey = string & { readonly [merchantKeyBrand]: true };
declare const parametersBrand: unique symbol;
/** Base64url text carried in Ds_MerchantParameters. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export type MerchantParametersB64 = string & { readonly [parametersBrand]: true };
declare const signatureBrand: unique symbol;
/** Base64url text carried in Ds_Signature. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export type SignatureB64 = string & { readonly [signatureBrand]: true };

/** Produces Ds_Signature for Ds_MerchantParameters and Ds_Merchant_Order. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export interface Signer {
  readonly version: SignatureVersion;
  sign(parameters: MerchantParametersB64, order: OrderId): Promise<SignatureB64>;
}
