import { expect, test } from "vitest";
import { base64ToBytes } from "../merchant/codec";
import { parseMerchantKey } from "../signature/key";
import { createSoapNotificationResponse, parseSoapNotification } from "./soap";
import { MAX_XML_BYTES } from "./xml";

const fixture = {
  merchantKey: "sq7HjrUOBfKmC576ILgskD5srU870gJ7",
  compact: {
    message:
      '<Message><Request Ds_Version="0.0"><Fecha>02/12/2026</Fecha><Hora>20:30</Hora><Ds_SecurePayment>1</Ds_SecurePayment><Ds_Amount>100</Ds_Amount><Ds_Currency>978</Ds_Currency><Ds_Order>1234567890</Ds_Order><Ds_MerchantCode>999008881</Ds_MerchantCode><Ds_Terminal>001</Ds_Terminal><Ds_Response>0000</Ds_Response><Ds_TransactionType>0</Ds_TransactionType><Ds_ConsumerLanguage>1</Ds_ConsumerLanguage></Request><Signature>NfwpAT0Aa0Xxz30YELIyySVy76HslxV/n0IZDiesMY8=</Signature></Message>',
    signedString:
      '<Request Ds_Version="0.0"><Fecha>02/12/2026</Fecha><Hora>20:30</Hora><Ds_SecurePayment>1</Ds_SecurePayment><Ds_Amount>100</Ds_Amount><Ds_Currency>978</Ds_Currency><Ds_Order>1234567890</Ds_Order><Ds_MerchantCode>999008881</Ds_MerchantCode><Ds_Terminal>001</Ds_Terminal><Ds_Response>0000</Ds_Response><Ds_TransactionType>0</Ds_TransactionType><Ds_ConsumerLanguage>1</Ds_ConsumerLanguage></Request>',
    signature: "NfwpAT0Aa0Xxz30YELIyySVy76HslxV/n0IZDiesMY8=",
    envelope:
      '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ins="InotificacionSIS"><soapenv:Body><ins:procesaNotificacionSIS><XML>&lt;Message&gt;&lt;Request Ds_Version=&quot;0.0&quot;&gt;&lt;Fecha&gt;02/12/2026&lt;/Fecha&gt;&lt;Hora&gt;20:30&lt;/Hora&gt;&lt;Ds_SecurePayment&gt;1&lt;/Ds_SecurePayment&gt;&lt;Ds_Amount&gt;100&lt;/Ds_Amount&gt;&lt;Ds_Currency&gt;978&lt;/Ds_Currency&gt;&lt;Ds_Order&gt;1234567890&lt;/Ds_Order&gt;&lt;Ds_MerchantCode&gt;999008881&lt;/Ds_MerchantCode&gt;&lt;Ds_Terminal&gt;001&lt;/Ds_Terminal&gt;&lt;Ds_Response&gt;0000&lt;/Ds_Response&gt;&lt;Ds_TransactionType&gt;0&lt;/Ds_TransactionType&gt;&lt;Ds_ConsumerLanguage&gt;1&lt;/Ds_ConsumerLanguage&gt;&lt;/Request&gt;&lt;Signature&gt;NfwpAT0Aa0Xxz30YELIyySVy76HslxV/n0IZDiesMY8=&lt;/Signature&gt;&lt;/Message&gt;</XML></ins:procesaNotificacionSIS></soapenv:Body></soapenv:Envelope>',
  },
  pretty: {
    message:
      '<Message>\n<Request Ds_Version="0.0">\n  <Fecha>02/12/2026</Fecha>\n  <Hora>20:30</Hora>\n  <Ds_SecurePayment>1</Ds_SecurePayment>\n  <Ds_Amount>100</Ds_Amount>\n  <Ds_Currency>978</Ds_Currency>\n  <Ds_Order>1234567890</Ds_Order>\n  <Ds_MerchantCode>999008881</Ds_MerchantCode>\n  <Ds_Terminal>001</Ds_Terminal>\n  <Ds_Response>0000</Ds_Response>\n  <Ds_MerchantData>  dos  espacios  </Ds_MerchantData>\n  <Ds_TransactionType>0</Ds_TransactionType>\n  <Ds_ConsumerLanguage>1</Ds_ConsumerLanguage>\n</Request>\n<Signature>\n  KUkdkG99AkiQxgvUXUu53klHI/jF4fjXw21vyYHq/uk=\n</Signature>\n</Message>',
    signedString:
      '<Request Ds_Version="0.0">\n  <Fecha>02/12/2026</Fecha>\n  <Hora>20:30</Hora>\n  <Ds_SecurePayment>1</Ds_SecurePayment>\n  <Ds_Amount>100</Ds_Amount>\n  <Ds_Currency>978</Ds_Currency>\n  <Ds_Order>1234567890</Ds_Order>\n  <Ds_MerchantCode>999008881</Ds_MerchantCode>\n  <Ds_Terminal>001</Ds_Terminal>\n  <Ds_Response>0000</Ds_Response>\n  <Ds_MerchantData>  dos  espacios  </Ds_MerchantData>\n  <Ds_TransactionType>0</Ds_TransactionType>\n  <Ds_ConsumerLanguage>1</Ds_ConsumerLanguage>\n</Request>',
    signature: "KUkdkG99AkiQxgvUXUu53klHI/jF4fjXw21vyYHq/uk=",
    envelope:
      '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ins="InotificacionSIS"><soapenv:Body><ins:procesaNotificacionSIS><XML>&lt;Message&gt;\n&lt;Request Ds_Version=&quot;0.0&quot;&gt;\n  &lt;Fecha&gt;02/12/2026&lt;/Fecha&gt;\n  &lt;Hora&gt;20:30&lt;/Hora&gt;\n  &lt;Ds_SecurePayment&gt;1&lt;/Ds_SecurePayment&gt;\n  &lt;Ds_Amount&gt;100&lt;/Ds_Amount&gt;\n  &lt;Ds_Currency&gt;978&lt;/Ds_Currency&gt;\n  &lt;Ds_Order&gt;1234567890&lt;/Ds_Order&gt;\n  &lt;Ds_MerchantCode&gt;999008881&lt;/Ds_MerchantCode&gt;\n  &lt;Ds_Terminal&gt;001&lt;/Ds_Terminal&gt;\n  &lt;Ds_Response&gt;0000&lt;/Ds_Response&gt;\n  &lt;Ds_MerchantData&gt;  dos  espacios  &lt;/Ds_MerchantData&gt;\n  &lt;Ds_TransactionType&gt;0&lt;/Ds_TransactionType&gt;\n  &lt;Ds_ConsumerLanguage&gt;1&lt;/Ds_ConsumerLanguage&gt;\n&lt;/Request&gt;\n&lt;Signature&gt;\n  KUkdkG99AkiQxgvUXUu53klHI/jF4fjXw21vyYHq/uk=\n&lt;/Signature&gt;\n&lt;/Message&gt;</XML></ins:procesaNotificacionSIS></soapenv:Body></soapenv:Envelope>',
  },
  doctypeBare:
    '<!DOCTYPE Message><Message><Request Ds_Version="0.0"><Fecha>02/12/2026</Fecha><Hora>20:30</Hora><Ds_SecurePayment>1</Ds_SecurePayment><Ds_Amount>100</Ds_Amount><Ds_Currency>978</Ds_Currency><Ds_Order>1234567890</Ds_Order><Ds_MerchantCode>999008881</Ds_MerchantCode><Ds_Terminal>001</Ds_Terminal><Ds_Response>0000</Ds_Response><Ds_TransactionType>0</Ds_TransactionType><Ds_ConsumerLanguage>1</Ds_ConsumerLanguage></Request><Signature>NfwpAT0Aa0Xxz30YELIyySVy76HslxV/n0IZDiesMY8=</Signature></Message>',
  doctypeEntity:
    '<!DOCTYPE Message [<!ENTITY x "boom">]><Message><Request Ds_Version="0.0"><Fecha>02/12/2026</Fecha><Hora>20:30</Hora><Ds_SecurePayment>1</Ds_SecurePayment><Ds_Amount>100</Ds_Amount><Ds_Currency>978</Ds_Currency><Ds_Order>1234567890</Ds_Order><Ds_MerchantCode>999008881</Ds_MerchantCode><Ds_Terminal>001</Ds_Terminal><Ds_Response>0000</Ds_Response><Ds_TransactionType>0</Ds_TransactionType><Ds_ConsumerLanguage>1</Ds_ConsumerLanguage></Request><Signature>NfwpAT0Aa0Xxz30YELIyySVy76HslxV/n0IZDiesMY8=</Signature></Message>',
  doctypeSystem:
    '<!DOCTYPE Message SYSTEM "http://example.invalid/x.dtd"><Message><Request Ds_Version="0.0"><Fecha>02/12/2026</Fecha><Hora>20:30</Hora><Ds_SecurePayment>1</Ds_SecurePayment><Ds_Amount>100</Ds_Amount><Ds_Currency>978</Ds_Currency><Ds_Order>1234567890</Ds_Order><Ds_MerchantCode>999008881</Ds_MerchantCode><Ds_Terminal>001</Ds_Terminal><Ds_Response>0000</Ds_Response><Ds_TransactionType>0</Ds_TransactionType><Ds_ConsumerLanguage>1</Ds_ConsumerLanguage></Request><Signature>NfwpAT0Aa0Xxz30YELIyySVy76HslxV/n0IZDiesMY8=</Signature></Message>',
  responses: {
    ok: '<Response Ds_Version="0.0"><Ds_Response_Merchant>OK</Ds_Response_Merchant></Response>',
    ko: '<Response Ds_Version="0.0"><Ds_Response_Merchant>KO</Ds_Response_Merchant></Response>',
    okSignature: "uAjhPNIrPF+DGcG1/89onyXtFeW8gk97ESIMOc5OnrU=",
    koSignature: "XqcfDr1Q4L8WS8MNWLHudLTWILANnRN6B2QsMqFaN8k=",
  },
  wrongKey: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
} as const;
const key = parseMerchantKey(fixture.merchantKey);

test("verifies compact SIS SOAP message and exposes Ds fields", async () => {
  const result = await parseSoapNotification(fixture.compact.message, key);
  expect(result).toMatchObject({
    ok: true,
    version: "SIS_SOAP_V0",
    outcome: "authorised",
    parameters: {
      Ds_Amount: "100",
      Ds_Currency: "978",
      Ds_Order: "1234567890",
      Ds_MerchantCode: "999008881",
      Ds_Terminal: "001",
      Ds_Response: "0000",
      Ds_TransactionType: "0",
      Ds_SecurePayment: "1",
      Ds_ConsumerLanguage: "1",
    },
  });
  if (result.ok) expect(result.parameters).not.toHaveProperty("Fecha");
});

test("verifies an escaped XML parameter inside a SOAP Envelope", async () => {
  expect(await parseSoapNotification(fixture.compact.envelope, key)).toMatchObject({
    ok: true,
    version: "SIS_SOAP_V0",
  });
});

test("verifies pretty Request literal and rejects a changed space or newline", async () => {
  expect(await parseSoapNotification(fixture.pretty.message, key)).toMatchObject({
    ok: true,
    parameters: { Ds_MerchantData: "  dos  espacios  " },
  });
  const changedSpace = fixture.pretty.message.replace("  dos  espacios  ", " dos  espacios  ");
  expect(await parseSoapNotification(changedSpace, key)).toMatchObject({
    ok: false,
    reason: "invalid-signature",
  });
  const changedNewline = fixture.pretty.message.replace(
    '<Request Ds_Version="0.0">\n',
    '<Request Ds_Version="0.0"> \n',
  );
  expect(await parseSoapNotification(changedNewline, key)).toMatchObject({
    ok: false,
    reason: "invalid-signature",
  });
});

test("reports a diagnostic for a tampered signature", async () => {
  const result = await parseSoapNotification(
    fixture.compact.message.replace(
      fixture.compact.signature,
      `A${fixture.compact.signature.slice(1)}`,
    ),
    key,
  );
  expect(result).toMatchObject({
    ok: false,
    reason: "invalid-signature",
    error: { code: "invalid-signature" },
  });
  if (!result.ok && result.reason === "invalid-signature") {
    expect(result.error?.message).toContain("decoded bytes");
    expect(result.error?.message).toContain("§8.3");
  }
});

test("rejects a valid message when the merchant key is wrong", async () => {
  expect(
    await parseSoapNotification(fixture.compact.message, parseMerchantKey(fixture.wrongKey)),
  ).toMatchObject({ ok: false, reason: "invalid-signature" });
});

test("accepts a bare DOCTYPE but rejects entity and external declarations", async () => {
  expect(await parseSoapNotification(fixture.doctypeBare, key)).toMatchObject({ ok: true });
  for (const xml of [fixture.doctypeEntity, fixture.doctypeSystem])
    expect(await parseSoapNotification(xml, key)).toMatchObject({ ok: false, reason: "malformed" });
});

test.each([
  ["truncated envelope", fixture.compact.envelope.slice(0, -20)],
  ["non-SOAP text", "hello"],
  ["empty body", ""],
  ["missing Signature", fixture.compact.message.replace(/<Signature>.*<\/Signature>/, "")],
  ["missing Ds_Amount", fixture.compact.message.replace("<Ds_Amount>100</Ds_Amount>", "")],
  ["invalid Ds_Order", fixture.compact.message.replace("1234567890", "abc")],
] as const)("returns malformed for %s", async (_name, xml) => {
  await expect(parseSoapNotification(xml, key)).resolves.toMatchObject({
    ok: false,
    reason: "malformed",
  });
});

test("reports too-deep and too-large reader failures as malformed", async () => {
  const deep = "<x>".repeat(200) + fixture.compact.message + "</x>".repeat(200);
  const depthResult = await parseSoapNotification(deep, key);
  expect(depthResult).toMatchObject({ ok: false, reason: "malformed" });
  if (!depthResult.ok && depthResult.reason === "malformed")
    expect(depthResult.error.message).toContain("too-deep");
  const marker = "<Ds_TransactionType>";
  const prefix = fixture.compact.message.replace(
    marker,
    `<Ds_MerchantData></Ds_MerchantData>${marker}`,
  );
  const extra = "x".repeat(MAX_XML_BYTES + 1 - new TextEncoder().encode(prefix).length);
  const large = prefix.replace(
    "<Ds_MerchantData></Ds_MerchantData>",
    `<Ds_MerchantData>${extra}</Ds_MerchantData>`,
  );
  expect(new TextEncoder().encode(large).length).toBe(MAX_XML_BYTES + 1);
  const sizeResult = await parseSoapNotification(large, key);
  expect(sizeResult).toMatchObject({ ok: false, reason: "malformed" });
  if (!sizeResult.ok && sizeResult.reason === "malformed")
    expect(sizeResult.error.message).toContain("too-large");
});

test("preserves unsupported message version before signature verification", async () => {
  expect(
    await parseSoapNotification(
      fixture.compact.message.replace('Ds_Version="0.0"', 'Ds_Version="1.0"'),
      key,
    ),
  ).toEqual({ ok: false, reason: "unsupported-version", version: "1.0" });
});

test("builds exact signed OK and KO response messages", async () => {
  for (const [outcome, literal, signature] of [
    ["OK", fixture.responses.ok, fixture.responses.okSignature],
    ["KO", fixture.responses.ko, fixture.responses.koSignature],
  ] as const) {
    const message = await createSoapNotificationResponse(outcome, key);
    expect(message).toBe(`<Message>${literal}<Signature>${signature}</Signature></Message>`);
    const hmacKey = await crypto.subtle.importKey(
      "raw",
      new Uint8Array(base64ToBytes(key)),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    expect(
      await crypto.subtle.verify(
        "HMAC",
        hmacKey,
        new Uint8Array(base64ToBytes(signature)),
        new TextEncoder().encode(literal),
      ),
    ).toBe(true);
  }
});

test("non-string notification input resolves to malformed", async () => {
  await expect(parseSoapNotification(null as unknown as string, key)).resolves.toMatchObject({
    ok: false,
    reason: "malformed",
  });
});

test("rejects a non-string response outcome with malformed PaymentError", async () => {
  await expect(createSoapNotificationResponse(null as unknown as "OK", key)).rejects.toMatchObject({
    code: "malformed-parameters",
  });
});
