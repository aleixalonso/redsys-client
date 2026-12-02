import { beforeEach, describe, expect, it } from "vitest";
import { Redsys } from "./redsys";

describe("Redsys", () => {
  const merchantParameters = {
    Ds_Merchant_MerchantCode: "999008881",
    Ds_Merchant_Terminal: "1",
    Ds_Merchant_TransactionType: "0",
    Ds_Merchant_Amount: 1000,
    Ds_Merchant_Currency: "978",
    Ds_Merchant_Order: "1234567890",
    Ds_Merchant_MerchantURL: "https://www.example.com",
  };
  const secret = "sq7HjrUOBfKmC576ILgskD5srU870gJ7"; // redsys test secret

  let redsys: Redsys;

  beforeEach(() => {
    redsys = new Redsys();
    redsys.merchantParameters = merchantParameters;
  });

  describe("createMerchantParameters", () => {
    it("Should the expected base64 string", () => {
      const result = redsys.createMerchantParameters();
      expect(result).toBe(
        "eyJEc19NZXJjaGFudF9NZXJjaGFudENvZGUiOiI5OTkwMDg4ODEiLCJEc19NZXJjaGFudF9UZXJtaW5hbCI6IjEiLCJEc19NZXJjaGFudF9UcmFuc2FjdGlvblR5cGUiOiIwIiwiRHNfTWVyY2hhbnRfQW1vdW50IjoxMDAwLCJEc19NZXJjaGFudF9DdXJyZW5jeSI6Ijk3OCIsIkRzX01lcmNoYW50X09yZGVyIjoiMTIzNDU2Nzg5MCIsIkRzX01lcmNoYW50X01lcmNoYW50VVJMIjoiaHR0cHM6Ly93d3cuZXhhbXBsZS5jb20ifQ==",
      );
    });
  });

  describe("createMerchantSignature", () => {
    it("Should the expected signature", () => {
      const result = redsys.createMerchantSignature(secret);
      expect(result).toBe("OQjbr1NseO5mhg/l7nq6a5e6LOpiQ1BpSv+sfz+6/e0=");
    });
  });

  describe("createMerchantSignatureNotif", () => {
    it("Should the expected signature", () => {
      // Example params and signature from an ok redirect
      const params =
        "eyJEc19EYXRlIjoiMDYlMkYwNyUyRjIwMjQiLCJEc19Ib3VyIjoiMTglM0EwMSIsIkRzX1NlY3VyZVBheW1lbnQiOiIxIiwiRHNfQW1vdW50IjoiMTAwMCIsIkRzX0N1cnJlbmN5IjoiOTc4IiwiRHNfT3JkZXIiOiIxNzIwMjgxNjMxNTUiLCJEc19NZXJjaGFudENvZGUiOiI5OTkwMDg4ODEiLCJEc19UZXJtaW5hbCI6IjAwMSIsIkRzX1Jlc3BvbnNlIjoiMDAwMCIsIkRzX1RyYW5zYWN0aW9uVHlwZSI6IjAiLCJEc19NZXJjaGFudERhdGEiOiIiLCJEc19BdXRob3Jpc2F0aW9uQ29kZSI6IjA5NDc3OSIsIkRzX0NhcmRfTnVtYmVyIjoiNDU0ODgxKioqKioqMDAwNCIsIkRzX0NvbnN1bWVyTGFuZ3VhZ2UiOiIxIiwiRHNfQ2FyZF9Db3VudHJ5IjoiNzI0IiwiRHNfQ2FyZF9CcmFuZCI6IjEiLCJEc19Qcm9jZXNzZWRQYXlNZXRob2QiOiI3OCIsIkRzX0VDSSI6IjA1IiwiRHNfUmVzcG9uc2VfRGVzY3JpcHRpb24iOiJPUEVSQUNJT04rQVVUT1JJWkFEQSIsIkRzX0NvbnRyb2xfMTcyMDI4MTY2MzMxNSI6IjE3MjAyODE2NjMzMTUifQ==";
      const computedSignature = redsys.createMerchantSignatureNotif(secret, params);

      expect(computedSignature).toBe("VF8kC7KJlVCn45Gn_75MEB2dZYsjOs5QZHrOValj5BU");
    });
  });

  describe("isMerchantSignatureValid", () => {
    it("Should return valid if the signature is valid", () => {
      // Example params and signature from an ok redirect
      const params =
        "eyJEc19EYXRlIjoiMDYlMkYwNyUyRjIwMjQiLCJEc19Ib3VyIjoiMTglM0EwMSIsIkRzX1NlY3VyZVBheW1lbnQiOiIxIiwiRHNfQW1vdW50IjoiMTAwMCIsIkRzX0N1cnJlbmN5IjoiOTc4IiwiRHNfT3JkZXIiOiIxNzIwMjgxNjMxNTUiLCJEc19NZXJjaGFudENvZGUiOiI5OTkwMDg4ODEiLCJEc19UZXJtaW5hbCI6IjAwMSIsIkRzX1Jlc3BvbnNlIjoiMDAwMCIsIkRzX1RyYW5zYWN0aW9uVHlwZSI6IjAiLCJEc19NZXJjaGFudERhdGEiOiIiLCJEc19BdXRob3Jpc2F0aW9uQ29kZSI6IjA5NDc3OSIsIkRzX0NhcmRfTnVtYmVyIjoiNDU0ODgxKioqKioqMDAwNCIsIkRzX0NvbnN1bWVyTGFuZ3VhZ2UiOiIxIiwiRHNfQ2FyZF9Db3VudHJ5IjoiNzI0IiwiRHNfQ2FyZF9CcmFuZCI6IjEiLCJEc19Qcm9jZXNzZWRQYXlNZXRob2QiOiI3OCIsIkRzX0VDSSI6IjA1IiwiRHNfUmVzcG9uc2VfRGVzY3JpcHRpb24iOiJPUEVSQUNJT04rQVVUT1JJWkFEQSIsIkRzX0NvbnRyb2xfMTcyMDI4MTY2MzMxNSI6IjE3MjAyODE2NjMzMTUifQ==";
      const receivedSignature = "VF8kC7KJlVCn45Gn_75MEB2dZYsjOs5QZHrOValj5BU=";

      const result = redsys.isMerchantSignatureValid(receivedSignature, secret, params);

      expect(result).toBeTruthy();
    });
  });

  describe("constructor initialization", () => {
    it("Should allow merchant parameters directly in constructor", () => {
      const redsysFromConstructor = new Redsys(merchantParameters);

      expect(redsysFromConstructor.createMerchantParameters()).toBe(
        "eyJEc19NZXJjaGFudF9NZXJjaGFudENvZGUiOiI5OTkwMDg4ODEiLCJEc19NZXJjaGFudF9UZXJtaW5hbCI6IjEiLCJEc19NZXJjaGFudF9UcmFuc2FjdGlvblR5cGUiOiIwIiwiRHNfTWVyY2hhbnRfQW1vdW50IjoxMDAwLCJEc19NZXJjaGFudF9DdXJyZW5jeSI6Ijk3OCIsIkRzX01lcmNoYW50X09yZGVyIjoiMTIzNDU2Nzg5MCIsIkRzX01lcmNoYW50X01lcmNoYW50VVJMIjoiaHR0cHM6Ly93d3cuZXhhbXBsZS5jb20ifQ==",
      );
      expect(redsysFromConstructor.createMerchantSignature(secret)).toBe(
        "OQjbr1NseO5mhg/l7nq6a5e6LOpiQ1BpSv+sfz+6/e0=",
      );
    });
  });

  describe("setMerchantParameters", () => {
    it("Should allow fluent setup style", () => {
      const redsysFluent = new Redsys().setMerchantParameters(merchantParameters);

      expect(redsysFluent.createMerchantParameters()).toBe(
        "eyJEc19NZXJjaGFudF9NZXJjaGFudENvZGUiOiI5OTkwMDg4ODEiLCJEc19NZXJjaGFudF9UZXJtaW5hbCI6IjEiLCJEc19NZXJjaGFudF9UcmFuc2FjdGlvblR5cGUiOiIwIiwiRHNfTWVyY2hhbnRfQW1vdW50IjoxMDAwLCJEc19NZXJjaGFudF9DdXJyZW5jeSI6Ijk3OCIsIkRzX01lcmNoYW50X09yZGVyIjoiMTIzNDU2Nzg5MCIsIkRzX01lcmNoYW50X01lcmNoYW50VVJMIjoiaHR0cHM6Ly93d3cuZXhhbXBsZS5jb20ifQ==",
      );
      expect(redsysFluent.createMerchantSignature(secret)).toBe(
        "OQjbr1NseO5mhg/l7nq6a5e6LOpiQ1BpSv+sfz+6/e0=",
      );
    });
  });
});
