/** Classify Ds_Response using the live Ds_Response truth table: 0000–0099 for payments and preauthorisations, 900 for confirmations and refunds, 400 for cancellations; the cancellation guide also shows 0400 for type 46. Type 44 deletion succeeds with 0000. Types 44, 46 and 48 are in the live table but absent from REST manual v4.0.1 §10, p.49. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export function isAuthorisedResponse(responseCode: string, transactionType?: string): boolean {
  if (transactionType === "2" || transactionType === "3" || transactionType === "48")
    return responseCode === "900";
  if (transactionType === "9") return responseCode === "400";
  if (transactionType === "46") return responseCode === "400" || responseCode === "0400";
  if (transactionType === "44") return responseCode === "0000";
  return /^00\d\d$/.test(responseCode);
}
