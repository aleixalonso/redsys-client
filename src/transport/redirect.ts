import { encodeMerchantParameters } from "../merchant/codec";
import { type MerchantParameters, toWireParameters } from "../merchant/parameters";
import { createSigner, DEFAULT_SIGNATURE_VERSION } from "../signature/signer";
import type {
  MerchantKey,
  MerchantParametersB64,
  SignatureB64,
  SignatureVersion,
} from "../signature/types";

/** Redirect URLs receiving Ds_SignatureVersion, Ds_MerchantParameters, and Ds_Signature. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autorizacion/ */
export const REDSYS_ENDPOINTS = {
  production: "https://sis.redsys.es/sis/realizarPago",
  test: "https://sis-t.redsys.es:25443/sis/realizarPago",
} as const;

/** Merchant key, signature version, and endpoint for a signed redirect request. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autorizacion/ */
export interface RedirectOptions {
  readonly merchantKey: MerchantKey;
  readonly version?: SignatureVersion;
  /** `endpoint` wins when both are given; `environment` defaults to `"production"`, so existing callers keep the production SAI. Manual §3, p.9 (URL per environment); Entorno de pruebas, p.19. https://pagosonline.redsys.es/download/1735 */
  readonly environment?: "test" | "production";
  readonly endpoint?: string;
}

/** POST form carrying Ds_SignatureVersion, Ds_MerchantParameters, and Ds_Signature. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autorizacion/ */
export interface RedirectRequest {
  readonly url: string;
  readonly method: "POST";
  readonly fields: {
    readonly Ds_SignatureVersion: SignatureVersion;
    readonly Ds_MerchantParameters: MerchantParametersB64;
    readonly Ds_Signature: SignatureB64;
  };
}

/** Build the signed redirect form fields Ds_SignatureVersion, Ds_MerchantParameters, and Ds_Signature. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autorizacion/ */
export async function createRedirectRequest(
  params: MerchantParameters,
  options: RedirectOptions,
): Promise<RedirectRequest> {
  const version = options.version ?? DEFAULT_SIGNATURE_VERSION;
  const encoded = encodeMerchantParameters(toWireParameters(params));
  const signature = await createSigner(version, options.merchantKey).sign(
    encoded,
    params.Ds_Merchant_Order,
  );
  return {
    url: options.endpoint ?? REDSYS_ENDPOINTS[options.environment ?? "production"],
    method: "POST",
    fields: {
      Ds_SignatureVersion: version,
      Ds_MerchantParameters: encoded,
      Ds_Signature: signature,
    },
  };
}
