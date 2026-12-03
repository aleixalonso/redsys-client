import type { PaymentInput, RedsysClientOptions } from "../client";
import type { MerchantParameters } from "../merchant/parameters";
import { DEFAULT_SIGNATURE_VERSION } from "../signature/signer";
import { createPaymentRequest, type PaymentRequest, REDSYS_REST_ENDPOINTS } from "./rest";

/**
 * Payment input using the inSite operation id from Redsys-hosted iframes. The card number,
 * expiry and CVV never pass through the library. The id is valid for 30 minutes.
 * No request is sent, so options.transport and options.timeoutMs are unused.
 * For the §10.1.1 card-data step, use endpoint: REDSYS_REST_ENDPOINTS[environment].initiate
 * with emv3ds: { threeDSInfo: "CardData" }.
 * Manual Integración inSite §8.1, pp.21–22; §10.1.1, p.24. https://pagosonline.redsys.es/download/1751
 * https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-insite/
 */
export type InSitePaymentInput = Omit<PaymentInput, "card"> & { readonly idOper: string };

/**
 * Build a signed REST payment request with Ds_Merchant_IdOper instead of card fields; inSite
 * has no separate wire format. The card number, expiry and CVV never pass through the library.
 * No request is sent, so options.transport and options.timeoutMs are unused. The id is valid
 * for 30 minutes. For the §10.1.1 card-data step, set
 * endpoint: REDSYS_REST_ENDPOINTS[environment].initiate and
 * emv3ds: { threeDSInfo: "CardData" }.
 * `endpoint` (or `initiateEndpoint`) wins over `environment`; `environment` defaults to `"production"`.
 * Manual Integración inSite §8.1, pp.21–22; §10.1.1, p.24. https://pagosonline.redsys.es/download/1751
 * https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-insite/
 */
export async function createInSiteRequest(
  input: InSitePaymentInput,
  options: RedsysClientOptions,
): Promise<PaymentRequest> {
  const parameters: MerchantParameters = {
    Ds_Merchant_MerchantCode: options.merchantCode,
    Ds_Merchant_Terminal: options.terminal,
    Ds_Merchant_Order: input.order,
    Ds_Merchant_Amount: input.amount,
    Ds_Merchant_Currency: input.currency ?? options.currency ?? "978",
    Ds_Merchant_TransactionType: "0",
    Ds_Merchant_IdOper: input.idOper,
    ...(input.merchantUrl || options.merchantUrl
      ? { Ds_Merchant_MerchantURL: input.merchantUrl || options.merchantUrl }
      : {}),
    Ds_Merchant_ProductDescription: input.description,
    Ds_Merchant_MerchantData: input.merchantData,
    Ds_Merchant_UrlOK: input.urlOk,
    Ds_Merchant_UrlKO: input.urlKo,
    Ds_Merchant_Titular: input.titular,
    Ds_Merchant_ConsumerLanguage: input.consumerLanguage,
    Ds_Merchant_EMV3DS: input.emv3ds,
    Ds_Merchant_Excep_SCA: input.excepSca,
    Ds_Merchant_PayMethods: input.payMethods,
    Ds_Merchant_Cof_Ini: input.cof?.ini,
    Ds_Merchant_Cof_Txnid: input.cof?.txnid,
    Ds_Merchant_Cof_Type: input.cof?.type,
  };
  const endpoint =
    options.endpoint ?? REDSYS_REST_ENDPOINTS[options.environment ?? "production"].process;
  const version = options.signatureVersion ?? DEFAULT_SIGNATURE_VERSION;
  return createPaymentRequest(parameters, { merchantKey: options.merchantKey, version, endpoint });
}
