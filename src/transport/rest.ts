import { encodeMerchantParameters } from "../merchant/codec";
import { type PaymentRequestParameters, toWireParameters } from "../merchant/parameters";
import { createSigner, DEFAULT_SIGNATURE_VERSION } from "../signature/signer";
import type {
  MerchantKey,
  MerchantParametersB64,
  SignatureB64,
  SignatureVersion,
} from "../signature/types";

/** Redsys REST production and sandbox endpoints for Ds_* JSON requests, including Bizum RTP initiation and availability checks. Manual §3, pp.11–13; §6.5.1, pp.23–24; §12, pp.44–47; Bizum guide §4.1, pp.11–13; §4.2, pp.14–15. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
export const REDSYS_REST_ENDPOINTS = {
  production: {
    initiate: "https://sis.redsys.es/sis/rest/iniciaPeticionREST",
    process: "https://sis.redsys.es/sis/rest/trataPeticionREST",
    rtp: "https://sis.redsys.es/sis/rest/RTP/trataPeticionREST",
    checkRtp: "https://sis.redsys.es/sis/rest/RTP/checkRtpUsuario",
  },
  test: {
    initiate: "https://sis-t.redsys.es:25443/sis/rest/iniciaPeticionREST",
    process: "https://sis-t.redsys.es:25443/sis/rest/trataPeticionREST",
    rtp: "https://sis-t.redsys.es:25443/sis/rest/RTP/trataPeticionREST",
    checkRtp: "https://sis-t.redsys.es:25443/sis/rest/RTP/checkRtpUsuario",
  },
} as const;

/** The three Ds_* fields sent in a REST JSON body or redirect form. Manual §3, pp.11–13. The manual's HMAC_SHA512_V1 is a typo; emit HMAC_SHA512_V2. Its "Base 64" text is ambiguous; emit unpadded base64url, accept both on input. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export interface SignedMerchantRequest {
  readonly Ds_SignatureVersion: SignatureVersion;
  readonly Ds_MerchantParameters: MerchantParametersB64;
  readonly Ds_Signature: SignatureB64;
}

/** Signed JSON POST request for trataPeticionREST or iniciaPeticionREST. Manual §3, pp.11–13. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export interface PaymentRequest {
  readonly url: string;
  readonly method: "POST";
  readonly headers: { readonly "Content-Type": "application/json" };
  readonly body: SignedMerchantRequest;
}

/** Build and sign Ds_MerchantParameters for a REST request without sending it. Manual §3, pp.11–13. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export async function createPaymentRequest(
  parameters: PaymentRequestParameters,
  options: { merchantKey: MerchantKey; version?: SignatureVersion; endpoint: string },
): Promise<PaymentRequest> {
  const version = options.version ?? DEFAULT_SIGNATURE_VERSION;
  const encoded = encodeMerchantParameters(toWireParameters(parameters));
  const signature = await createSigner(version, options.merchantKey).sign(
    encoded,
    parameters.Ds_Merchant_Order,
  );
  return {
    url: options.endpoint,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: { Ds_SignatureVersion: version, Ds_MerchantParameters: encoded, Ds_Signature: signature },
  };
}
