import { PaymentError } from "../errors";
import { base64ToBytes, bytesToBase64, normalizeBase64 } from "../merchant/codec";
import { parseOrderId } from "../merchant/order";
import { isAuthorisedResponse } from "../merchant/response";
import { constantTimeEqual } from "../signature/compare";
import type { MerchantKey } from "../signature/types";
import type { NotificationParameters, NotificationResult } from "./result";
import { readXml, type XmlElement } from "./xml";

const manual =
  "https://canales.redsys.es/canales/ayuda/documentacion/Manual%20integracion%20para%20conexion%20por%20Redireccion.pdf";

function localName(name: string): string {
  return name.slice(name.lastIndexOf(":") + 1);
}

function malformed(message: string, cause?: unknown): NotificationResult {
  return {
    ok: false,
    reason: "malformed",
    error: new PaymentError("malformed-parameters", message, { cause }),
  };
}

function oneChild(parent: XmlElement, name: string): XmlElement | undefined {
  const found = parent.children.filter((child) => localName(child.name) === name);
  return found.length === 1 ? found[0] : undefined;
}

async function signLiteral(value: string, merchantKey: MerchantKey): Promise<string> {
  // Library decision: decode the merchant key to raw bytes; the manual says only
  // "la clave obtenida del módulo de administración". Manual §8.3, pp.44–47.
  const key = await crypto.subtle.importKey(
    "raw",
    new Uint8Array(base64ToBytes(merchantKey)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return bytesToBase64(
    new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))),
  );
}

function notificationFields(value: Record<string, string>): NotificationParameters | undefined {
  const { Ds_Amount, Ds_Currency, Ds_Order, Ds_MerchantCode, Ds_Response, Ds_TransactionType } =
    value;
  if (
    ![Ds_Amount, Ds_Currency, Ds_Order, Ds_MerchantCode, Ds_Response, Ds_TransactionType].every(
      (field) => typeof field === "string",
    )
  )
    return undefined;
  return {
    ...value,
    Ds_Amount,
    Ds_Currency,
    Ds_Order: parseOrderId(Ds_Order),
    Ds_MerchantCode,
    Ds_Response,
    Ds_TransactionType,
  };
}

/**
 * Verify a legacy SIS SOAP message or an escaped XML parameter from its SOAP Envelope.
 * The HMAC key is read as decoded merchant-key bytes (a library decision: the manual
 * only says "la clave obtenida del módulo de administración"). The signed bytes are
 * the literal Request element, without re-serialisation.
 *
 * A Ds_Version other than "0.0" returns unsupported-version with that value because
 * the manual defines only 0.0. Non-Ds_ children of Request such as Fecha and Hora
 * are dropped so the NotificationResult shape matches across transports.
 * Manual §8.3, pp.44–47. https://canales.redsys.es/canales/ayuda/documentacion/Manual%20integracion%20para%20conexion%20por%20Redireccion.pdf
 */
export async function parseSoapNotification(
  xml: string,
  merchantKey: MerchantKey,
): Promise<NotificationResult> {
  try {
    if (typeof xml !== "string") return malformed("XML reader: malformed input type");
    const outer = readXml(xml);
    if (!outer.ok) return malformed(`XML reader: ${outer.reason}: ${outer.detail}`);
    let innerSource = xml;
    if (localName(outer.root.name) === "Envelope") {
      const found: XmlElement[] = [];
      const visit = (node: XmlElement): void => {
        for (const child of node.children) {
          if (localName(child.name) === "XML") found.push(child);
          visit(child);
        }
      };
      visit(outer.root);
      if (found.length !== 1 || found[0].children.length !== 0)
        return malformed("SOAP Envelope must contain exactly one text XML parameter");
      innerSource = found[0].text;
    } else if (localName(outer.root.name) !== "Message") {
      return malformed("SOAP root must be Envelope or Message");
    }
    const inner = readXml(innerSource);
    if (!inner.ok) return malformed(`XML reader: ${inner.reason}: ${inner.detail}`);
    if (localName(inner.root.name) !== "Message") return malformed("SIS XML root must be Message");
    const request = oneChild(inner.root, "Request");
    const signature = oneChild(inner.root, "Signature");
    if (!request || !signature || signature.children.length !== 0)
      return malformed("SIS Message requires one Request and one Signature");
    const version = request.attributes.Ds_Version;
    if (version === undefined) return malformed("Request lacks Ds_Version");
    if (version !== "0.0") return { ok: false, reason: "unsupported-version", version };
    const fields: Record<string, string> = {};
    for (const child of request.children) {
      if (child.name.startsWith("Ds_")) {
        if (Object.hasOwn(fields, child.name) || child.children.length !== 0)
          return malformed(`Invalid ${child.name} field`);
        fields[child.name] = child.text;
      }
    }
    const parameters = notificationFields(fields);
    if (!parameters) return malformed("Request lacks required Ds_ fields");
    // The source offsets preserve every space and newline in the signed element. Manual §8.3, pp.44–47.
    const expected = normalizeBase64(
      await signLiteral(innerSource.slice(request.start, request.end), merchantKey),
    );
    const received = normalizeBase64(signature.text.replace(/^[\t\n\r ]+|[\t\n\r ]+$/g, ""));
    if (received === null || expected === null || !constantTimeEqual(received, expected)) {
      return {
        ok: false,
        reason: "invalid-signature",
        error: new PaymentError(
          "invalid-signature",
          `SIS SOAP signature failed: key read as decoded bytes; signed string taken literally from Request element. Manual §8.3, pp.44–47: ${manual}`,
        ),
      };
    }
    return {
      ok: true,
      version: "SIS_SOAP_V0",
      outcome: isAuthorisedResponse(parameters.Ds_Response, parameters.Ds_TransactionType)
        ? "authorised"
        : "denied",
      parameters,
    };
  } catch (cause) {
    return malformed("SIS SOAP XML is malformed or could not be verified", cause);
  }
}

/** Return this signed string from InotificacionSIS.procesaNotificacionSIS. A KO or missing/invalid answer voids the operation (9914/9913). Manual §8.3, p.45. https://canales.redsys.es/canales/ayuda/documentacion/Manual%20integracion%20para%20conexion%20por%20Redireccion.pdf */
export async function createSoapNotificationResponse(
  outcome: "OK" | "KO",
  merchantKey: MerchantKey,
): Promise<string> {
  if (outcome !== "OK" && outcome !== "KO")
    throw new PaymentError("malformed-parameters", "SIS SOAP response outcome must be OK or KO");
  const response = `<Response Ds_Version="0.0"><Ds_Response_Merchant>${outcome}</Ds_Response_Merchant></Response>`;
  return `<Message>${response}<Signature>${await signLiteral(response, merchantKey)}</Signature></Message>`;
}
