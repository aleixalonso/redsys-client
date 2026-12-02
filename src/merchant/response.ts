import type { TransactionType } from "./parameters";

/** Classify Ds_Response using Ds_TransactionType: 0000–0099 for payments, 900 for confirmations and refunds, 400 for cancellations. Manual §3, pp.15–16. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autorizacion/ */
export function isAuthorisedResponse(
  responseCode: string,
  transactionType?: TransactionType,
): boolean {
  if (transactionType === "2" || transactionType === "3") return responseCode === "900";
  if (transactionType === "9") return responseCode === "400";
  return /^00\d\d$/.test(responseCode);
}
