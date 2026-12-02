import { expect, test } from "vitest";
import { base64ToBytes } from "../merchant/codec";
import { deriveV1Key } from "./des";

test("3DES-CBC derives the manual's operation key", () => {
  const cipher = deriveV1Key(
    base64ToBytes("sq7HjrUOBfKmC576ILgskD5srU870gJ7"),
    new TextEncoder().encode("06080232580"),
  );
  expect(Array.from(cipher, (byte) => byte.toString(16).padStart(2, "0")).join("")).toBe(
    "a5334014a4f010c8779cef789886c123",
  );
});
