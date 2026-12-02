import { expect, test } from "vitest";
import { base64ToBytes, bytesToBase64, toBase64Url } from "../merchant/codec";
import {
  createChallengeForm,
  createThreeDSMethodForm,
  parseChallengeNotification,
  parseThreeDSMethodNotification,
} from "./forms";

const serverId = "123e4567-e89b-12d3-a456-426614174000";
const acsId = "123e4567-e89b-12d3-a456-426614174001";
const methodURL = "https://merchant.test/3ds-method";

function methodPayload(completion?: string): string {
  return toBase64Url(
    JSON.stringify({
      threeDSServerTransID: serverId,
      ...(completion === undefined ? {} : { threeDSMethodCompletion: completion }),
    }),
  );
}
function challengePayload(status: string): string {
  return toBase64Url(
    JSON.stringify({
      messageType: "CRes",
      messageVersion: "2.1.0",
      acsTransID: acsId,
      threeDSServerTransID: serverId,
      transStatus: status,
    }),
  );
}

test("method form posts base64url threeDSMethodData to the issuer URL", () => {
  const form = createThreeDSMethodForm({
    threeDSMethodURL: "https://issuer.test/method",
    threeDSServerTransID: serverId,
    threeDSMethodNotificationURL: methodURL,
  });
  expect(form).toMatchObject({
    action: "https://issuer.test/method",
    method: "POST",
    enctype: "application/x-www-form-urlencoded",
  });
  expect(Object.keys(form.fields)).toEqual(["threeDSMethodData"]);
  expect(
    JSON.parse(new TextDecoder().decode(base64ToBytes(form.fields.threeDSMethodData))),
  ).toEqual({
    threeDSServerTransID: serverId,
    threeDSMethodNotificationURL: methodURL,
  });
});

test("challenge form posts creq to acsURL", () => {
  expect(
    createChallengeForm({
      acsURL: "https://acs.test/challenge",
      creq: "request",
      protocolVersion: "2.1.0",
    }),
  ).toEqual({
    action: "https://acs.test/challenge",
    method: "POST",
    enctype: "application/x-www-form-urlencoded",
    fields: { creq: "request" },
  });
});

test.each(["Y", "N", "U"])("method notification parses %s completion from a form", (completion) => {
  const body = new URLSearchParams({ threeDSMethodData: methodPayload(completion) }).toString();
  expect(parseThreeDSMethodNotification(body)).toEqual({
    ok: true,
    value: { threeDSServerTransID: serverId, threeDSMethodCompletion: completion },
  });
});

test("method notification accepts absent completion, JSON input and bare base64", () => {
  const encoded = methodPayload();
  const expected = {
    ok: true,
    value: { threeDSServerTransID: serverId, threeDSMethodCompletion: "unknown" },
  };
  expect(parseThreeDSMethodNotification(encoded)).toEqual(expected);
  expect(parseThreeDSMethodNotification({ threeDSMethodData: encoded })).toEqual(expected);
  expect(parseThreeDSMethodNotification(JSON.stringify({ threeDSMethodData: encoded }))).toEqual(
    expected,
  );
  expect(
    parseThreeDSMethodNotification({ threeDSMethodData: bytesToBase64(base64ToBytes(encoded)) }),
  ).toEqual(expected);
});

test.each([
  "threeDSMethodData=%%%",
  "threeDSMethodData=bm90LWpzb24=",
  "threeDSMethodData=eyJ4Ijox",
  { other: methodPayload("Y") },
  { threeDSMethodData: toBase64Url(JSON.stringify([])) },
  "[]",
])("method notification returns typed failure for malformed input %#", (body) => {
  expect(parseThreeDSMethodNotification(body)).toMatchObject({
    ok: false,
    error: { code: "malformed-parameters" },
  });
});

test.each(["Y", "N"])(
  "challenge notification decodes transStatus %s and keeps cres verbatim",
  (status) => {
    const cres = challengePayload(status);
    expect(parseChallengeNotification(new URLSearchParams({ cres }).toString())).toEqual({
      ok: true,
      value: {
        threeDSServerTransID: serverId,
        acsTransID: acsId,
        transStatus: status,
        messageVersion: "2.1.0",
        cres,
      },
    });
    expect(parseChallengeNotification(cres)).toMatchObject({
      ok: true,
      value: { transStatus: status, cres },
    });
    expect(parseChallengeNotification({ cres: bytesToBase64(base64ToBytes(cres)) })).toMatchObject({
      ok: true,
      value: { transStatus: status },
    });
  },
);

test.each([
  {},
  { cres: "%%%" },
  { cres: toBase64Url("not-json") },
  { cres: toBase64Url(JSON.stringify([])) },
  { cres: toBase64Url(JSON.stringify({ messageType: "CRes" })) },
  "cres=%%",
])("challenge notification returns typed failure for malformed input %#", (body) => {
  expect(parseChallengeNotification(body)).toMatchObject({
    ok: false,
    error: { code: "malformed-parameters" },
  });
});
