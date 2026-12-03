import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const repository = process.cwd();
const packageJson = JSON.parse(await readFile(join(repository, "package.json"), "utf8"));
assert.equal(packageJson.name, "redsys-client", "Run this script from the redsys-client root");

const work = await mkdtemp(join(tmpdir(), "redsys-consumer-smoke-"));
try {
  const packed = JSON.parse(
    execFileSync("npm", ["pack", "--ignore-scripts", "--pack-destination", work, "--json"], {
      cwd: repository,
      encoding: "utf8",
    }),
  );
  assert.equal(packed.length, 1);
  const tarball = join(work, packed[0].filename);
  const listing = execFileSync("tar", ["-tzf", tarball], { encoding: "utf8" });
  const entries = new Set(listing.trimEnd().split("\n"));
  const required = [
    "package/package.json",
    "package/dist/esm/index.js",
    "package/dist/esm/index.d.ts",
    "package/dist/cjs/index.js",
    "package/dist/cjs/index.d.ts",
  ];
  const missing = required.filter((file) => !entries.has(file));
  if (missing.length > 0) {
    throw new Error(
      `the packed tarball is missing dist: ${missing.join(", ")}\nActual listing:\n${listing}`,
    );
  }

  await writeFile(
    join(work, "package.json"),
    JSON.stringify({
      name: "redsys-consumer-smoke",
      private: true,
      version: "0.0.0",
      type: "module",
    }),
  );
  execFileSync(
    "npm",
    ["install", tarball, "--no-audit", "--no-fund", "--ignore-scripts", "--offline"],
    {
      cwd: work,
      stdio: "inherit",
    },
  );

  await writeFile(
    join(work, "consumer.mjs"),
    `
import assert from "node:assert/strict";
import * as redsys from "redsys-client";

const publicNames = [
  "createRedsysClient", "createRedirectRequest", "createInSiteRequest", "createPaymentRequest",
  "createSigner", "parseMerchantKey", "parseOrderId", "toAmountInCents", "parseRestNotification",
  "parseRedirectNotification", "verifyNotification", "createThreeDSMethodForm", "createChallengeForm",
  "isAuthorisedResponse", "parseCardToken", "newOrderId", "REDSYS_ENDPOINTS", "REDSYS_REST_ENDPOINTS",
];
for (const name of publicNames) {
  assert.ok(name in redsys, "Missing public export: " + name);
  assert.equal(typeof redsys[name], name.startsWith("REDSYS_") ? "object" : "function");
}

const {
  createRedsysClient, createRedirectRequest, createSigner, parseMerchantKey, parseOrderId,
  toAmountInCents, parseRestNotification, createThreeDSMethodForm, REDSYS_ENDPOINTS,
  REDSYS_REST_ENDPOINTS,
} = redsys;
const key = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
const order = parseOrderId("1234567890");
const decode = (encoded) => JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const parameters = {
  Ds_Merchant_MerchantCode: "999008881", Ds_Merchant_Terminal: "001",
  Ds_Merchant_Order: order, Ds_Merchant_Amount: toAmountInCents(999),
  Ds_Merchant_Currency: "978", Ds_Merchant_TransactionType: "0",
};
for (const environment of [undefined, "test"]) {
  const options = environment === undefined ? { merchantKey: key } : { merchantKey: key, environment };
  const request = await createRedirectRequest(parameters, options);
  assert.equal(request.url, environment === "test" ? REDSYS_ENDPOINTS.test : REDSYS_ENDPOINTS.production);
  assert.match(request.fields.Ds_Signature, /^[A-Za-z0-9_-]{86}$/);
  assert.equal(request.fields.Ds_Signature,
    await createSigner("HMAC_SHA512_V2", key).sign(request.fields.Ds_MerchantParameters, order));
  assert.equal(decode(request.fields.Ds_MerchantParameters).Ds_Merchant_Amount, "999");
}

const notification = {
  Ds_Amount: "100", Ds_Order: order, Ds_Response: "0000", Ds_MerchantCode: "999008881",
  Ds_Currency: "978", Ds_TransactionType: "0",
};
const encodedNotification = encode(notification);
const signature = await createSigner("HMAC_SHA512_V2", key).sign(encodedNotification, order);
const envelope = {
  Ds_SignatureVersion: "HMAC_SHA512_V2", Ds_MerchantParameters: encodedNotification,
  Ds_Signature: signature,
};
const verified = await parseRestNotification(envelope, key);
assert.equal(verified.ok, true);
assert.equal(verified.outcome, "authorised");
assert.equal(verified.parameters.Ds_Response, "0000");
const changed = await parseRestNotification({
  ...envelope, Ds_MerchantParameters: encode({ ...notification, Ds_Amount: "999" }),
}, key);
assert.equal(changed.ok, false);
assert.equal(changed.reason, "invalid-signature");

const methodInput = {
  threeDSMethodURL: "https://example.test/method",
  threeDSServerTransID: "server-123",
  threeDSMethodNotificationURL: "https://example.test/notify",
};
const methodForm = createThreeDSMethodForm(methodInput);
assert.equal(methodForm.action, methodInput.threeDSMethodURL);
assert.equal(methodForm.method, "POST");
assert.equal(methodForm.enctype, "application/x-www-form-urlencoded");
assert.deepEqual(decode(methodForm.fields.threeDSMethodData), {
  threeDSServerTransID: methodInput.threeDSServerTransID,
  threeDSMethodNotificationURL: methodInput.threeDSMethodNotificationURL,
});

let sends = 0;
const transport = {
  async send(request) {
    assert.equal(request.url, REDSYS_REST_ENDPOINTS.test.process);
    const body = JSON.parse(request.body);
    const outgoing = decode(body.Ds_MerchantParameters);
    assert.equal(outgoing.Ds_Merchant_Order, order);
    assert.equal(outgoing.Ds_Merchant_Amount, "100");
    assert.equal(body.Ds_Signature,
      await createSigner(body.Ds_SignatureVersion, key).sign(body.Ds_MerchantParameters, outgoing.Ds_Merchant_Order));
    const responseParameters = { ...notification, Ds_Response: sends++ === 0 ? "0000" : "0190" };
    const encoded = encode(responseParameters);
    return {
      status: 200, headers: {},
      body: JSON.stringify({
        Ds_SignatureVersion: body.Ds_SignatureVersion,
        Ds_MerchantParameters: encoded,
        Ds_Signature: await createSigner(body.Ds_SignatureVersion, key).sign(encoded, order),
      }),
    };
  },
};
const client = createRedsysClient({
  merchantKey: key, merchantCode: "999008881", terminal: "001", environment: "test", transport,
});
const paymentInput = {
  order, amount: toAmountInCents(100),
  card: { pan: "4548810000000003", expiryDate: "2812", cvv2: "123" },
};
const authorised = await client.processPayment(paymentInput);
assert.equal(authorised.outcome, "authorised");
assert.equal(authorised.parameters.Ds_Response, "0000");
const denied = await client.processPayment(paymentInput);
assert.equal(denied.outcome, "denied");
assert.equal(denied.responseCode, "0190");
assert.equal(denied.parameters.Ds_Response, "0190");
assert.equal(sends, 2);
`,
  );

  await writeFile(
    join(work, "consumer.cjs"),
    `
const assert = require("node:assert/strict");
const redsys = require("redsys-client");
const publicNames = [
  "createRedsysClient", "createRedirectRequest", "createInSiteRequest", "createPaymentRequest",
  "createSigner", "parseMerchantKey", "parseOrderId", "toAmountInCents", "parseRestNotification",
  "parseRedirectNotification", "verifyNotification", "createThreeDSMethodForm", "createChallengeForm",
  "isAuthorisedResponse", "parseCardToken", "newOrderId", "REDSYS_ENDPOINTS", "REDSYS_REST_ENDPOINTS",
];
for (const name of publicNames) {
  assert.ok(name in redsys, "Missing public export: " + name);
  assert.equal(typeof redsys[name], name.startsWith("REDSYS_") ? "object" : "function");
}
(async () => {
  const key = redsys.parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
  const order = redsys.parseOrderId("1234567890");
  const request = await redsys.createRedirectRequest({
    Ds_Merchant_MerchantCode: "999008881", Ds_Merchant_Terminal: "001",
    Ds_Merchant_Order: order, Ds_Merchant_Amount: redsys.toAmountInCents(999),
    Ds_Merchant_Currency: "978", Ds_Merchant_TransactionType: "0",
  }, { merchantKey: key, environment: "test" });
  assert.equal(request.url, redsys.REDSYS_ENDPOINTS.test);
  assert.equal(request.fields.Ds_Signature,
    await redsys.createSigner(request.fields.Ds_SignatureVersion, key)
      .sign(request.fields.Ds_MerchantParameters, order));
})().catch((error) => { throw error; });
`,
  );

  await writeFile(
    join(work, "consumer.ts"),
    `
import {
  createInSiteRequest, createRedirectRequest, createRedsysClient, parseMerchantKey, parseOrderId,
  toAmountInCents,
  type RedirectOptions, type PaymentResult, type HttpTransport, type InSitePaymentInput,
} from "redsys-client";

const merchantKey = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
const order = parseOrderId("1234567890");
const redirectOptions: RedirectOptions = { merchantKey, environment: "test" };
const redirectRequest = createRedirectRequest({
  Ds_Merchant_MerchantCode: "999008881", Ds_Merchant_Terminal: "001",
  Ds_Merchant_Order: order, Ds_Merchant_Amount: toAmountInCents(999),
  Ds_Merchant_Currency: "978", Ds_Merchant_TransactionType: "0",
}, redirectOptions);
const transport: HttpTransport = {
  async send(request) {
    return { status: 200, headers: {}, body: request.body };
  },
};
const client = createRedsysClient({
  merchantKey, merchantCode: "999008881", terminal: "001", environment: "test", transport,
});
const inSiteInput: InSitePaymentInput = { order, amount: toAmountInCents(100), idOper: "id-oper" };
const inSiteRequest = createInSiteRequest(inSiteInput, {
  merchantKey, merchantCode: "999008881", terminal: "001", environment: "test",
});
const paymentResult: Promise<PaymentResult> = client.processPayment({
  order, amount: toAmountInCents(100),
  card: { pan: "4548810000000003", expiryDate: "2812", cvv2: "123" },
});
void redirectRequest;
void inSiteRequest;
void paymentResult;
function responseCode(result: PaymentResult): string | undefined {
  if (result.outcome === "denied") return result.responseCode;
  if (result.outcome === "authorised") return result.parameters.Ds_Response;
  return undefined;
}
void responseCode;
`,
  );
  await writeFile(
    join(work, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        module: "nodenext",
        moduleResolution: "nodenext",
        target: "es2022",
        skipLibCheck: false,
      },
      files: ["consumer.ts"],
    }),
  );

  for (const file of ["consumer.mjs", "consumer.cjs"]) {
    execFileSync(process.execPath, [join(work, file)], { cwd: work, stdio: "inherit" });
  }
  execFileSync(resolve(repository, "node_modules/.bin/tsc"), ["-p", join(work, "tsconfig.json")], {
    cwd: work,
    stdio: "inherit",
  });
  process.stdout.write("consumer smoke ok\n");
} finally {
  await rm(work, { recursive: true, force: true });
}
