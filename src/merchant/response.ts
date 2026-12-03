/**
 * Classify Ds_Response using the live truth table. Payments and preauthorisations use 0000–0099.
 * Confirmations and refunds use 900, and cancellations use 400. These codes can arrive in the
 * table's three-digit form or in the four-character forms (0900 and 0400) shown in signed examples.
 * Type 44 deletion succeeds with 0000. The live table includes types 44, 46 and 48, which REST
 * manual v4.0.1 §10, p.49 omits.
 * https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/
 */
export function isAuthorisedResponse(responseCode: string, transactionType?: string): boolean {
  if (transactionType === "2" || transactionType === "3" || transactionType === "48")
    return responseCode === "900" || responseCode === "0900";
  if (transactionType === "9" || transactionType === "46")
    return responseCode === "400" || responseCode === "0400";
  if (transactionType === "44") return responseCode === "0000";
  return /^00\d\d$/.test(responseCode);
}
