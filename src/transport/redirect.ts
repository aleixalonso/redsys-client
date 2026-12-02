import { encodeMerchantParameters } from "../merchant/codec";
import { type MerchantParameters, toWireParameters } from "../merchant/parameters";
import { createSigner, DEFAULT_SIGNATURE_VERSION } from "../signature/signer";
import type {
  MerchantKey,
  MerchantParametersB64,
  SignatureB64,
  SignatureVersion,
} from "../signature/types";

export const REDSYS_ENDPOINTS = {
  production: "https://sis.redsys.es/sis/realizarPago",
  test: "https://sis-t.redsys.es:25443/sis/realizarPago",
} as const;

export interface RedirectOptions {
  readonly merchantKey: MerchantKey;
  readonly version?: SignatureVersion;
  readonly endpoint?: string;
}

export interface RedirectRequest {
  readonly url: string;
  readonly method: "POST";
  readonly fields: {
    readonly Ds_SignatureVersion: SignatureVersion;
    readonly Ds_MerchantParameters: MerchantParametersB64;
    readonly Ds_Signature: SignatureB64;
  };
}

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
    url: options.endpoint ?? REDSYS_ENDPOINTS.production,
    method: "POST",
    fields: {
      Ds_SignatureVersion: version,
      Ds_MerchantParameters: encoded,
      Ds_Signature: signature,
    },
  };
}
