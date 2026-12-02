import { beforeEach, describe, expect, it } from "vitest";
import { PaymentError } from "./errors";
import { parseOrderId } from "./merchant/order";
import { Redsys } from "./redsys";
import { parseMerchantKey } from "./signature/key";
import { createSigner } from "./signature/signer";
import type { MerchantParametersB64 } from "./signature/types";

const merchantParameters = {
  Ds_Merchant_MerchantCode: "999008881",
  Ds_Merchant_Terminal: "1",
  Ds_Merchant_TransactionType: "0",
  Ds_Merchant_Amount: 1000,
  Ds_Merchant_Currency: "978",
  Ds_Merchant_Order: "1234567890",
  Ds_Merchant_MerchantURL: "https://www.example.com",
};
const secret = "sq7HjrUOBfKmC576ILgskD5srU870gJ7";

// The 1.x pinned values, changed only to the base64url alphabet with padding removed.
const legacyParametersBase64Url =
  "eyJEc19NZXJjaGFudF9NZXJjaGFudENvZGUiOiI5OTkwMDg4ODEiLCJEc19NZXJjaGFudF9UZXJtaW5hbCI6IjEiLCJEc19NZXJjaGFudF9UcmFuc2FjdGlvblR5cGUiOiIwIiwiRHNfTWVyY2hhbnRfQW1vdW50IjoxMDAwLCJEc19NZXJjaGFudF9DdXJyZW5jeSI6Ijk3OCIsIkRzX01lcmNoYW50X09yZGVyIjoiMTIzNDU2Nzg5MCIsIkRzX01lcmNoYW50X01lcmNoYW50VVJMIjoiaHR0cHM6Ly93d3cuZXhhbXBsZS5jb20ifQ";
const legacySignatureBase64Url = "OQjbr1NseO5mhg_l7nq6a5e6LOpiQ1BpSv-sfz-6_e0";
// The amount's change from a JSON number to a JSON string changes the encoded block and its signature.
const expectedParameters =
  "eyJEc19NZXJjaGFudF9NZXJjaGFudENvZGUiOiI5OTkwMDg4ODEiLCJEc19NZXJjaGFudF9UZXJtaW5hbCI6IjEiLCJEc19NZXJjaGFudF9UcmFuc2FjdGlvblR5cGUiOiIwIiwiRHNfTWVyY2hhbnRfQW1vdW50IjoiMTAwMCIsIkRzX01lcmNoYW50X0N1cnJlbmN5IjoiOTc4IiwiRHNfTWVyY2hhbnRfT3JkZXIiOiIxMjM0NTY3ODkwIiwiRHNfTWVyY2hhbnRfTWVyY2hhbnRVUkwiOiJodHRwczovL3d3dy5leGFtcGxlLmNvbSJ9";
const expectedSignature = "PTTS4lkNsCwawrr0Ag01zxSrLZFFew0OD6uahwbZh1U";
const notificationParameters =
  "eyJEc19EYXRlIjoiMDYlMkYwNyUyRjIwMjQiLCJEc19Ib3VyIjoiMTglM0EwMSIsIkRzX1NlY3VyZVBheW1lbnQiOiIxIiwiRHNfQW1vdW50IjoiMTAwMCIsIkRzX0N1cnJlbmN5IjoiOTc4IiwiRHNfT3JkZXIiOiIxNzIwMjgxNjMxNTUiLCJEc19NZXJjaGFudENvZGUiOiI5OTkwMDg4ODEiLCJEc19UZXJtaW5hbCI6IjAwMSIsIkRzX1Jlc3BvbnNlIjoiMDAwMCIsIkRzX1RyYW5zYWN0aW9uVHlwZSI6IjAiLCJEc19NZXJjaGFudERhdGEiOiIiLCJEc19BdXRob3Jpc2F0aW9uQ29kZSI6IjA5NDc3OSIsIkRzX0NhcmRfTnVtYmVyIjoiNDU0ODgxKioqKioqMDAwNCIsIkRzX0NvbnN1bWVyTGFuZ3VhZ2UiOiIxIiwiRHNfQ2FyZF9Db3VudHJ5IjoiNzI0IiwiRHNfQ2FyZF9CcmFuZCI6IjEiLCJEc19Qcm9jZXNzZWRQYXlNZXRob2QiOiI3OCIsIkRzX0VDSSI6IjA1IiwiRHNfUmVzcG9uc2VfRGVzY3JpcHRpb24iOiJPUEVSQUNJT04rQVVUT1JJWkFEQSIsIkRzX0NvbnRyb2xfMTcyMDI4MTY2MzMxNSI6IjE3MjAyODE2NjMzMTUifQ==";
const notificationSignature = "VF8kC7KJlVCn45Gn_75MEB2dZYsjOs5QZHrOValj5BU";

describe("Redsys deprecated facade", () => {
  let redsys: Redsys;

  beforeEach(() => {
    redsys = new Redsys();
    redsys.merchantParameters = merchantParameters;
  });

  it("encodes the string amount and preserves the other merchant fields", () => {
    const encoded = redsys.createMerchantParameters();
    expect(encoded).toBe(expectedParameters);
    expect(encoded).not.toBe(legacyParametersBase64Url);
    expect(JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"))).toEqual({
      ...merchantParameters,
      Ds_Merchant_Amount: "1000",
    });
  });

  it("signs the encoded block with V1", () => {
    const encoded = redsys.createMerchantParameters();
    expect(redsys.createMerchantSignature(secret)).toBe(expectedSignature);
    expect(expectedSignature).not.toBe(legacySignatureBase64Url);
    expect(redsys.createMerchantSignature(secret)).toBe(
      createSigner("HMAC_SHA256_V1", parseMerchantKey(secret)).sign(
        encoded as MerchantParametersB64,
        parseOrderId(merchantParameters.Ds_Merchant_Order),
      ),
    );
  });

  it("retains the 1.x pinned values after the mechanical alphabet conversion", () => {
    const originalParameters = Buffer.from(legacyParametersBase64Url, "base64url").toString(
      "base64",
    );
    expect(JSON.parse(Buffer.from(originalParameters, "base64").toString("utf8"))).toEqual(
      merchantParameters,
    );
    expect(
      createSigner("HMAC_SHA256_V1", parseMerchantKey(secret)).sign(
        originalParameters as MerchantParametersB64,
        parseOrderId(merchantParameters.Ds_Merchant_Order),
      ),
    ).toBe(legacySignatureBase64Url);
  });

  it("signs the raw received notification parameters", () => {
    expect(redsys.createMerchantSignatureNotif(secret, notificationParameters)).toBe(
      notificationSignature,
    );
  });

  it("returns true for a valid notification signature and false for invalid input", () => {
    expect(
      redsys.isMerchantSignatureValid(`${notificationSignature}=`, secret, notificationParameters),
    ).toBe(true);
    expect(
      redsys.isMerchantSignatureValid(
        `${notificationSignature.slice(0, -1)}A`,
        secret,
        notificationParameters,
      ),
    ).toBe(false);
    expect(redsys.isMerchantSignatureValid(notificationSignature, secret, "%%%garbage")).toBe(
      false,
    );
    expect(redsys.isMerchantSignatureValid(notificationSignature, secret, "")).toBe(false);
    expect(
      redsys.isMerchantSignatureValid(
        notificationSignature,
        secret,
        Buffer.from("not json").toString("base64"),
      ),
    ).toBe(false);
  });

  it("reports malformed notification parameters", () => {
    expect(() => redsys.createMerchantSignatureNotif(secret, "%%%garbage")).toThrowError(
      expect.objectContaining({ code: "malformed-parameters" }),
    );
  });

  it("rejects a numeric notification order as malformed", () => {
    const params = Buffer.from(JSON.stringify({ Ds_Order: 1234567890 })).toString("base64url");
    const client = new Redsys();
    expect(() => client.createMerchantSignatureNotif(secret, params)).toThrowError(
      expect.objectContaining({ code: "malformed-parameters" }),
    );
  });

  it("rejects the empty default order and non-integer amounts before signing", () => {
    expect(() => new Redsys().createMerchantSignature(secret)).toThrowError(PaymentError);
    expect(() => new Redsys().createMerchantSignature(secret)).toThrowError(
      expect.objectContaining({ code: "invalid-order" }),
    );
    expect(() =>
      new Redsys({ ...merchantParameters, Ds_Merchant_Amount: 1.5 }).createMerchantSignature(
        secret,
      ),
    ).toThrowError(expect.objectContaining({ code: "invalid-amount" }));
  });

  it("keeps constructor, setter, and fluent setup equivalent", () => {
    const constructorStyle = new Redsys(merchantParameters);
    const fluentStyle = new Redsys().setMerchantParameters(merchantParameters);
    expect(constructorStyle.createMerchantParameters()).toBe(redsys.createMerchantParameters());
    expect(fluentStyle.createMerchantParameters()).toBe(redsys.createMerchantParameters());
    expect(constructorStyle.createMerchantSignature(secret)).toBe(
      redsys.createMerchantSignature(secret),
    );
    expect(fluentStyle.createMerchantSignature(secret)).toBe(
      redsys.createMerchantSignature(secret),
    );
    expect(fluentStyle.merchantParameters).toBe(merchantParameters);
  });
});
