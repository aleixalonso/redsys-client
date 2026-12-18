# Architecture review: `redsys-client` 1.2.5

> **Historical document.** This review describes the 1.2.5 baseline (commit `d2a1e49`) and the foundation it recommended; that work shipped in 2.0 and 3.x. It is not current guidance. For current coverage, limits and signatures see [flow coverage](../status.md), [roadmap](../roadmap.md) and the [README](../../README.md).

Audit of the current base, and the target foundation the library needs before REST/insite, EMV3DS and edge
runtimes land. Phase 1 only: no behaviour change, no refactor, no new feature in this PR.

| | |
|---|---|
| Repository | `aleixalonso/redsys-client`, branch `main` at `d2a1e49` (published version 1.2.5) |
| Environment | Node `v24.22.0`, npm `11.19.1`, TypeScript `6.0.3`, Jest `30.5.2`, `rollup-plugin-dts` `6.5.1`, Linux x86_64 |
| Source size | 160 lines in `src/*.ts`; 122 lines of tests in `src/test/` |
| Method | `npm ci`, `npm test`, `npm run build`, `npm pack`, `@arethetypeswrong/cli`, a throwaway consumer project, and probe scripts against the real `dist` |
| Not verified | signing against a live Redsys terminal (no merchant key on this machine), SIS tolerance of non-URL-safe base64, whether the SIS accepts a JSON number as `Ds_Merchant_Amount` |

Verdicts below are **Confirmed** (reproduced here or directly readable in the code), **Refuted** (the code does
the right thing), or **Unverified** (cannot be settled from this machine). Every claim carries `file:line`
evidence or a Redsys document reference.

---

## 1. Correctness against the Redsys contract

### 1.1 The signature version is the legacy one, and the version field is missing

**Confirmed.** The code computes HMAC-SHA256 over the parameters, diversifying the key with 3DES:

- `src/utils.ts:26-33` — `mac256()` uses `crypto.createHmac("sha256", …)` and base64-encodes the digest.
- `src/utils.ts:13-24` — `encrypt3DES()` uses `des-ede3-cbc`, the base64-decoded merchant key and a zero IV.
- `src/redsys.ts:47-58` — `createMerchantSignature()` = `mac256(encrypt3DES(order, secret), params)`.

Redsys documents `HMAC_SHA512_V2` as the signature version for every new integration. The Redirección manual
v4.2 (04/02/2025, ref. RS.TE.CEL.MAN.0039) is explicit in §5: *"Actualmente, se utiliza el identificador
**HMAC_SHA512_V2** como referencia estándar para todas las solicitudes"*, and its change log records
`4.0 20/03/2025 — Nuevo Tipo de firma HMAC SHA512`. The same statement appears in the developer site's
*Firmar una operación* page and in the *Autorización* page (`Ds_SignatureVersion` → `HMAC_SHA512_V2`).

The second half of the problem is structural: the library never produces `Ds_SignatureVersion` at all.
`grep -rn "SignatureVersion\|HMAC_" src/ README.md` returns nothing, so a redirect form assembled from this
library is missing a field the SIS requires, and the caller has to know to invent it.

I reproduced both algorithms on the worked example Redsys publishes (key `sq7HjrUOBfKmC576ILgskD5srU870gJ7`,
order `1234567890`, the parameters string from *Firmar una operación*):

```
derived key      : RWt3/IPTzYRMXsQtkiGRKg== MATCH        (manual §6.1.2 expected value)
signature        : Vjo02eSWq249IeZZp3R-ArFnGLhKY0OuzDDlx1BuVtZDC2yhczA7_11uZhsYzLZBCMFAz8u8uzGDX3AErHKmmw   (manual §6.1.3 expected value)
current algorithm: Yx3zR6dIlm1GdJjKSBP9vX6qV+iedPxPSMnZGpUhfPI=
```

The published SHA-512 example is reproduced exactly by the snippet in appendix A. The current
code cannot produce it — different KDF (AES-128-CBC vs 3DES), different key length, different MAC.

The library is not *wrong* for a terminal still configured with the SHA-256 key: the 2016 manual that
`README.md:100` still links to (`Manual integracion para conexion por Redireccion.pdf`, v2.1 of 20/09/2016,
every page footed *"Integración utilizando HMAC SHA256"*) describes exactly this algorithm, and the SHA-256 key
is still shown next to the SHA-512 key in the terminal configuration screen of manual v4.2 §6.1.1. But the
default path for a new integration in 2026 is SHA-512 V2, and this library cannot take it.

### 1.2 Key handling, IV and padding

| Claim | Verdict | Evidence |
|---|---|---|
| Merchant key is treated as base64 and decoded to 24 bytes for 3DES | Confirmed | `src/utils.ts:14`; probe prints `base64-decoded secret bytes: 24` for the test key |
| IV is 8 zero bytes | Confirmed | `src/utils.ts:15` — correct for 3DES/CBC, matching the legacy scheme |
| Order id is zero-padded to an 8-byte block, no auto padding | Confirmed | `src/utils.ts:3-11`, `src/utils.ts:17-18` |
| An **empty** order id silently produces an **empty** diversification key | Confirmed | `encrypt3DES("", secret)` returns `""`; the HMAC then runs over a zero-byte key. Probe: `mac256("", params)` and `mac256(encrypt3DES("", secret), params)` both return `0nphL7t5kMnKF6+vJGd6zOzDc5qYRnihXe1OzTy5tJg=` |
| A **non-numeric** order id is accepted without complaint | Confirmed | `encrypt3DES("00014338z744", secret)` → `C/ko7eTgxndApy5O3eZkEg==`; nothing validates the field |
| A merchant key that is not valid base64 throws an untyped crypto error | Confirmed | `encrypt3DES(order, "short")` → `ERR_CRYPTO_INVALID_KEYLEN: Invalid key length` |
| The library validates any `Ds_Merchant_*` field before signing | Refuted | No check anywhere: `src/redsys.ts:47-58` signs whatever is stored, including the `Ds_Merchant_Amount: 0` default at `src/redsys.ts:8` |

The empty-order case matters beyond theory: `new Redsys().createMerchantSignature(secret)` returns a
well-formed signature over an empty key (`Z9Tg8YRaucMEYyZlYzDwxnGkqrDL9XJaAkdS1fsIW1s=`), so a forgotten
`Ds_Merchant_Order` fails at the SIS, not at the boundary.

### 1.3 Base64: encoding, comparison, malformed input

**Confirmed — parameters are encoded as standard base64, not base64url.** `src/redsys.ts:41-45` does
`Buffer.from(JSON.stringify(...)).toString("base64")`, which emits `+`, `/` and `=`. Manual v4.2 §4 requires
base64url, and its troubleshooting section for `SIS0430` says so twice: *"El contenido debe estar codificado en
formato Base64 URL-Safe, lo que implica que no deben aparecer caracteres como `=`, `+` o `/`."* The official
PHP helper used in the same manual is `Utils::base64_url_encode_safe(...)`. Whether the SIS rejects a
non-URL-safe string in practice is **unverified** from here; the deviation from the documented contract is not.

**Refuted — URL-safe input decoding is fine.** `Buffer.from(params, "base64")` (`src/redsys.ts:61`, `:78`)
accepts both alphabets. Probe: a base64url-encoded payload decodes to the original JSON and parses.

**Confirmed — the signature comparison is not constant-time, and is padding-insensitive.**
`src/redsys.ts:87` compares two strings with `===`, which short-circuits on the first differing character;
`fromBase64()` strips trailing `=` (`src/utils.ts:40`), so `fromBase64("abc=") === fromBase64("abc")` is `true`.
`crypto.timingSafeEqual` is never used. This is a code-read finding: I did not attempt to demonstrate a timing
signal on this machine, and doing so over a network would say little.

**Confirmed — malformed input throws where a boolean is expected.** `isMerchantSignatureValid` calls
`JSON.parse` at `src/redsys.ts:78` with no guard, so its declared `: boolean` return type is a lie:

```
garbage params => THREW SyntaxError: Unexpected token '�', "��~m�" is not valid JSON
empty params   => THREW SyntaxError: Unexpected end of JSON input
```

For an HTTP handler that calls it inside `if (redsys.isMerchantSignatureValid(...))`, a malformed or truncated
notification becomes a 500 instead of a rejected notification.

### 1.4 `Ds_Merchant_*` typing

| Claim | Verdict | Evidence |
|---|---|---|
| `Ds_Merchant_Amount` is a `number` that defaults to `0` | Confirmed | `src/types.ts:5`, `src/redsys.ts:8` |
| The amount is serialised as a JSON **number** | Confirmed | `src/redsys.ts:42`; every Redsys example in manual v4.2 §4 and on the *Autorización* page sends a **string** (`"DS_MERCHANT_AMOUNT":"249"`). Whether the SIS accepts a number is **unverified** |
| The currency comment says 4 digits | Confirmed (the comment is wrong) | `src/types.ts:6` says *"4 digits"*; the parameter glossary and manual §4 say 3 positions (`978`) |
| The order-id comment says "12 characters, first 4 numeric" | Confirmed (the comment is outdated) | `src/types.ts:7`; the current glossary says *"Alfanumérico. 12 posiciones … Te recomendamos que tenga más de 4 posiciones"*, and manual v4.2 §4 uses `00014338z744`. The README's own example (`README.md:31`) passes a 10-character order |
| The interface is closed, so fields the contract allows cannot be sent without a cast | Confirmed | `src/types.ts:1-27` has no index signature and no passthrough |

Missing fields that the current redirect contract uses (from manual v4.2 §4 examples, the *Autorización*
page and the parameter glossary): `Ds_Merchant_EMV3DS` (an object: the 3-D Secure data PSD2 asks for),
`Ds_Merchant_Excep_SCA` (exemptions, e.g. `MIT`), `Ds_Merchant_Cof_Ini`, `Ds_Merchant_Cof_Txnid`,
`Ds_Merchant_Cof_Type` and `Ds_Merchant_PayMethods` (Bizum, `"z"`). `Ds_Merchant_Identifier` and
`Ds_Merchant_DirectPayment` are present, but the latter is a bare `string` where the documented values are the
literals `"true"` / `"false"`, so nothing stops a caller from sending `"yes"`.

### 1.5 The notification has no model at all

**Confirmed.** There is no decoder and no result type. `createMerchantSignatureNotif` parses the payload only
to read `Ds_Order` (`src/redsys.ts:61-64`) and then throws the object away; `JSON.parse` returns `any`, so the
whole notification is untyped at the only place it is touched. Nothing models `Ds_Response` — the manual's rule
that `0000`–`0099` means authorised and everything else is an error is left to the caller. And because the
validator only knows SHA-256, a terminal configured for SHA-512 V2 produces a notification that this library
reports as **invalid** rather than as **unsupported** — the worst of the two outcomes.

---

## 2. Public API and architecture

Today one class owns everything: parameter storage with mutable setters (`src/redsys.ts:26-37`), encoding
(`:41-45`), signing (`:47-58`), notification signing (`:60-71`) and validation (`:73-88`). The merchant key is
an argument to each call rather than a property of the client, so a caller can accidentally sign the same
parameters with two different keys, and nothing ties a signature to the version that produced it. The public
surface (`src/index.ts:1-3`) is `Redsys` and `fromBase64`; `MerchantParameters` is not exported.

The seams that must exist before REST/insite and EMV3DS can be added without a rewrite:

| Seam | Why it is a seam, not a parameter | Today |
|---|---|---|
| `Signer` | SHA-256 V1 and SHA-512 V2 differ in KDF, key length and MAC. REST and redirection differ in transport, not in signing. One interface, two adapters | Hardcoded in `mac256`/`encrypt3DES` |
| `KeyDerivation` | the two versions disagree on the key both ways: 24 decoded bytes for 3DES, 16 characters for AES, and the SHA-512 HMAC key is the **base64 text** of the derived key, not its bytes (proved in §1.1) | Interleaved with the cipher |
| `Codec` | JSON → base64url and back is shared by redirection, REST, insite and notifications; every consumer needs the same url-safe rules | `src/redsys.ts:42`, `:61`, `:78`, three different ad-hoc conversions |
| `HttpTransport` | REST is a POST with retries, timeouts and `Content-Type`; redirection is a form. Injected, it also makes the client testable without a network | Absent |
| `Clock` | order ids, `Ds_Merchant_TransactionDate` and recurring flows need `now()`; injected, tests stop depending on wall time | Absent |
| `Randomness` | order ids must be unique and unguessable; `Math.random` in a payment library is not acceptable | Absent |
| `NotificationVerifier` | returns a result, never throws, and carries the version it verified against | `isMerchantSignatureValid`, throws, version-blind |

What keeps its signature, and what must change:

- **`fromBase64(base64: string): string` — unchanged.** It is correct for its job, and it is the only helper
  the README documents for the manual comparison path.
- **`Redsys` — kept as a deprecated façade in 2.0**, delegating to the new modules. This is what protects the
  ~61 monthly downloads: `new Redsys(params)`, `setMerchantParameters`, `createMerchantParameters`,
  `createMerchantSignature`, `createMerchantSignatureNotif` and `isMerchantSignatureValid` keep working, with
  three documented behaviour changes: the amount is serialised as a string, parameters are base64url, and
  `isMerchantSignatureValid` returns `false` instead of throwing on malformed input.
- **`createMerchantSignature(secret)` must gain a version** — it becomes
  `createMerchantSignature({ key, version })` or is superseded by `createRedirectRequest(...)`. Signing with an
  implicit algorithm is the defect, so it cannot survive verbatim.
- **New exports**: `MerchantParameters` (see §3), `SignatureVersion`, `NotificationResult`, `verifyNotification`,
  `createRedirectRequest`, `PaymentError`.

Migration note for existing users: their forms gain `Ds_SignatureVersion` from the new helper instead of being
hand-built; terminals that still hold a SHA-256 key keep working by passing `"HMAC_SHA256_V1"` explicitly; code
that relied on `isMerchantSignatureValid` throwing now has to handle `false`. That is a major, and it should be
one: shipping 2.0 with a deprecation shim is cheaper than a silent algorithm switch.

---

## 3. Types

Where the types currently lie:

| Concept | Today | Problem |
|---|---|---|
| Amount | `number` (`src/types.ts:5`), default `0` (`src/redsys.ts:8`) | any float, negative or omitted value type-checks; `0` is a valid-looking amount |
| Order id | `string` (`src/types.ts:7`) | format, uniqueness and the empty string are unrepresented |
| Merchant key | `string` parameter on three methods (`src/redsys.ts:47`, `:60`, `:73`) | no separation from any other string; loggable and printable |
| Signature / parameters blob | `string` in and out (`:41-88`) | base64url and standard base64 are indistinguishable |
| Notification | `any` via `JSON.parse` (`:61`, `:78`) | and no way to tell "invalid" from "unsupported version" |
| Public `any` | none written — `grep ": any\|as any\|<any>" src/` returns nothing | but `JSON.parse` reintroduces it at the two places that matter |

Proposed declarations (this is the contract; the implementation follows it):

```ts
// src/signature/types.ts
export type SignatureVersion = "HMAC_SHA256_V1" | "HMAC_SHA512_V2";

declare const merchantKeyBrand: unique symbol;
/** Base64 text exactly as the Redsys portal shows it. Never logged. */
export type MerchantKey = string & { readonly [merchantKeyBrand]: true };

declare const orderIdBrand: unique symbol;
/** 4–12 ASCII characters, first four numeric, unique per merchant and day. */
export type OrderId = string & { readonly [orderIdBrand]: true };

declare const centsBrand: unique symbol;
/** Integer minor units: 12 digits maximum, never negative, never fractional. */
export type AmountInCents = number & { readonly [centsBrand]: true };

export interface Signer {
  readonly version: SignatureVersion;
  sign(parameters: MerchantParametersB64, order: OrderId): Promise<SignatureB64>;
}

declare const paramsBrand: unique symbol;
export type MerchantParametersB64 = string & { readonly [paramsBrand]: true };
declare const signatureBrand: unique symbol;
export type SignatureB64 = string & { readonly [signatureBrand]: true };
```

```ts
// src/merchant/parameters.ts
export type RedirectMerchantParameters = {
  readonly Ds_Merchant_MerchantCode: string;
  readonly Ds_Merchant_Terminal: string;
  readonly Ds_Merchant_TransactionType: TransactionType;
  readonly Ds_Merchant_Amount: AmountInCents;
  readonly Ds_Merchant_Currency: CurrencyCode;
  readonly Ds_Merchant_Order: OrderId;
  readonly Ds_Merchant_MerchantURL: string;
  readonly Ds_Merchant_UrlOK?: string;
  readonly Ds_Merchant_UrlKO?: string;
  readonly Ds_Merchant_ProductDescription?: string;
  readonly Ds_Merchant_ConsumerLanguage?: string;
  readonly Ds_Merchant_MerchantData?: string;
  readonly Ds_Merchant_Excep_SCA?: ScaExemption;
  readonly Ds_Merchant_PayMethods?: "z";
  readonly Ds_Merchant_EMV3DS?: Emv3dsData;
  readonly Ds_Merchant_Cof_Ini?: "S" | "N";
  readonly Ds_Merchant_Cof_Txnid?: string;
  readonly Ds_Merchant_Cof_Type?: CofType;
};
```

```ts
// src/notification/result.ts — verify() never throws
export type NotificationResult =
  | { readonly ok: true; readonly version: SignatureVersion; readonly params: NotificationParameters }
  | { readonly ok: false; readonly reason: "invalid-signature" }
  | { readonly ok: false; readonly reason: "unsupported-version"; readonly version: string }
  | { readonly ok: false; readonly reason: "malformed"; readonly cause: Error };

export type NotificationParameters = {
  readonly Ds_Amount: string;
  readonly Ds_Order: OrderId;
  readonly Ds_Response: ResponseCode;      // `0000`…`0099` authorised, see manual v4.2 §7
  readonly Ds_AuthorisationCode?: string;
  readonly Ds_MerchantCode: string;
  readonly Ds_Currency: string;
  readonly Ds_TransactionType: string;
  readonly [custom: `Ds_${string}`]: string | undefined;
};
```

Two consequences worth naming: the brands live in the library, so an app cannot invent an `OrderId` without
going through `parseOrderId()`/`newOrderId()`, and `verifyNotification` returns a union, so "we did not recognise
the signature version" is a case the compiler forces the caller to handle instead of a silent `false`.

---

## 4. Packaging

### 4.1 The published package does not contain the build

**Confirmed, and it is the most serious finding in this review.** The tarball on npm for 1.2.5 contains three
files:

```
$ npm pack redsys-client@1.2.5 && tar tzf redsys-client-1.2.5.tgz
package/LICENSE
package/package.json
package/README.md

$ npm view redsys-client@1.2.5 dist.fileCount
3
```

`main`, `module` and `types` (`package.json:5-7`) all point into `dist/`, which is not shipped. A consumer
installing 1.2.5 gets this:

```
$ ./node_modules/.bin/tsc -p tsconfig.json       # moduleResolution: "bundler", strict, TS 6.0.3
src/consumer.ts(1,24): error TS2307: Cannot find module 'redsys-client' or its corresponding type declarations.
TSC_EXIT=2

$ node probe.mjs                                  # the same project, at runtime
import failed: ERR_MODULE_NOT_FOUND - Cannot find package '.../node_modules/redsys-client/dist/cjs/index.js'
```

The registry metadata shows this has been broken since 1.2.2 — `dist.fileCount` is 17 for 1.0.0 and 1.1.0, 12 for
1.2.0, 15 for 1.2.1, and **3 for 1.2.2, 1.2.3, 1.2.4 and 1.2.5**. Root cause: commit `49e7ecd` (*"ci: add
automated release and coverage badge workflows"*, 2026-02-21) deleted `"prepare": "npm run build"` from
`package.json` and moved publishing into a job that only installs and releases — `.github/workflows/publish.yml:52`
(`npm ci`) and `:57` (`npx semantic-release`). The build still runs in the *other* job (`:30`), on a different
runner, with a different checkout. Nothing builds the tree that gets packed.

Four releases of a payments library that no one can install is not a style issue. It is worth fixing in a patch
release before anything else in this document is attempted.

### 4.2 What a modern consumer still hits once `dist` exists

Installing a locally packed tarball (same tree, with `dist`), the resolution succeeds but the public type surface
does not:

```
$ ./node_modules/.bin/tsc -p tsconfig.json       # moduleResolution: "bundler" (node16 and nodenext too)
src/consumer.ts(2,15): error TS2459: Module '"redsys-client"' declares 'MerchantParameters' locally, but it is not exported.
TSC_EXIT=2
```

Confirmed: `dist/index.d.ts:1-27` declares the interface and `dist/index.d.ts:43` exports only
`{ Redsys, fromBase64 }`, because `src/index.ts:1-3` never re-exports `./types`. The type that every consumer
must name in order to call the constructor is unreachable.

The published `dist` also disagrees with the source's own surface in the other direction: `zeroPad`,
`encrypt3DES` and `mac256` are exported from `src/utils.ts:3-33` and absent from the entry's `.d.ts`, yet
`dist/esm/types/utils.d.ts` ships in the tarball, so those internals are importable by path while the one type
a user actually needs is not.

`@arethetypeswrong/cli --pack .` reports green for node10, node16 and bundler once `dist` is present, so the
resolution modes are not broken per se. What the package lacks is everything else:

| Missing | Consequence |
|---|---|
| `exports` map | no condition-specific `types`, no subpath sealing (anything under `dist/` is importable), no `node`/`browser` split possible, and the `module` field is honoured only by bundlers |
| `sideEffects: false` | bundlers cannot drop the import |
| per-condition `types` | the same `.d.ts` must serve both the CJS and the ESM build |
| `packageManager` | the npm version is whatever the contributor has |

Two leaks worth fixing in the same pass: `npm pack` ships `dist/esm/types/test/{index,redsys,utils}.spec.d.ts`
(test declarations in the consumer's tree, because `tsconfig.json` has no `include`/`exclude` and `rootDir` is
`./src`, `tsconfig.json:29`), and the CJS build is what Node executes for both `require` and `import` — proved
by `esm.Redsys === cjs.Redsys` in a consumer, because Node resolves `main` and never sees `module`. The dual
build is therefore real only for bundlers; a program that bundles the ESM copy and loads a CJS dependency that
requires the CJS copy holds two `Redsys` classes. That is an inference from the resolution behaviour, not
something I reproduced end to end.

`moduleResolution: "node10"` (`tsconfig.json:30`) is deprecated in TypeScript 6 and already prints on every
build of this repo:

```
(!) [plugin typescript] TS5107: Option 'moduleResolution=node10' is deprecated and will stop functioning in TypeScript 7.0.
```

A consumer who sets `node10` gets the same error at exit code 2, so the library's own setting is now hostile to
the simplest consumer configuration.

Proposed `package.json` shape:

```jsonc
{
  "type": "module",
  "exports": {
    ".": {
      "import": { "types": "./dist/esm/index.d.ts", "default": "./dist/esm/index.js" },
      "require": { "types": "./dist/cjs/index.d.ts", "default": "./dist/cjs/index.js" }
    },
    "./package.json": "./package.json"
  },
  "main": "./dist/cjs/index.js",
  "module": "./dist/esm/index.js",
  "types": "./dist/cjs/index.d.ts",
  "sideEffects": false,
  "files": ["dist"],
  "engines": { "node": "^22 || ^24 || ^26" },
  "packageManager": "npm@11.19.1"
}
```

with `moduleResolution: "bundler"` for the type-check configuration and a `nodenext` emit configuration, so the
two builds get their own declaration files.

### 4.3 `rollup-plugin-dts` under TypeScript 6

It still works: `rollup-plugin-dts@6.5.1` with `typescript@6.0.3` produced `dist/index.d.ts` (1 614 bytes) with
exit code 0. It also still earns its place **as long as the package keeps one `.d.ts` per build**, because `tsc`
does not bundle declarations. With the `exports` map above, each build emits its own tree of `.d.ts` files and
the bundling step becomes optional; dropping it then removes a dependency and 1.6 KB of duplication. Either
choice is defensible; keeping it while continuing to publish a single `types` entry point is not, because that
entry point is what silently loses `MerchantParameters` today.

---

## 5. Tooling and tests

### 5.1 What the current commands do

```
$ npm ci
added 597 packages, and audited 748 packages in 16s
38 vulnerabilities (1 low, 24 moderate, 11 high, 2 critical)

$ npm test
Test Suites: 3 passed, 3 total
Tests:       11 passed, 11 total
Snapshots:   7 passed, 7 total
Time:        6.63 s
All files  | 100 | 100 | 100 | 100 |

$ npm run build
src/index.ts → dist/esm/index.js... created dist/esm/index.js in 2.4s
src/index.ts → dist/cjs/index.js... created dist/cjs/index.js in 1.4s
dist/esm/types/index.d.ts → dist/index.d.ts... created dist/index.d.ts in 24ms
```

(exit codes 0, 0, 0; Node v24.22.0). The 38 advisories are all in the dev tree; worth a `npm audit` pass once
the toolchain moves, not a blocker for the library itself.

Coverage is 100% by configuration (`jest.config.js:8-15` enforces it) and the suite is still blind to every
defect in §1, which is the point I would make to anyone reading the badge: the tests pin the current output with
snapshots (`src/test/redsys.spec.ts:22-52`), and a snapshot records whatever the code did — including a
signature computed with the obsolete algorithm. A snapshot would have kept passing on the day Redsys moved to
SHA-512.

What the suite does not cover, confirmed by reading it:

- **Negative paths**: `grep -rn "toBe(false)\|toBeFalsy\|toThrow\|rejects" src/test/` returns nothing. No test
  asserts an invalid signature, and `isMerchantSignatureValid` is only exercised on the happy path
  (`src/test/redsys.spec.ts:54-69`).
- **Known-answer vectors**: every assertion is `toMatchSnapshot()`; nothing is checked against a value from a
  Redsys document. Appendix A shows what such a vector looks like.
- **Malformed notifications**: no test feeds truncated, non-base64 or non-JSON parameters.
- **Unicode and escaping**: no test with accented text, `ñ`, emoji or a `Ds_Merchant_MerchantData` containing
  quotes in the parameters.
- **Empty and invalid orders**: no test for `""`, 13 characters or a non-numeric order.
- **Notification decoding**: no test that `Ds_Response` is read out of the payload, because nothing reads it.

One property worth preserving rather than fixing: the suite needs no database, no fixtures and no network
(`jest.config.js:1-16` declares no `setupFiles` and no setup file exists), so it runs in a clean checkout and in
CI without infrastructure. Any new test in the list above should keep that property.

### 5.2 Recommendations

**Lint/format: Biome.** One binary covers formatting, linting and import sorting with no plugin matrix, and it
runs on the whole repo in well under a second — the appropriate weight for 160 lines of source. The alternative,
ESLint + Prettier, buys type-aware rules (`no-floating-promises`, `no-misused-promises`) that matter in an async
HTTP client, and costs four packages, two configs and the `typescript-eslint` version coupling this repo already
tastes through `ts-jest`. Recommendation: Biome now; add `typescript-eslint` only if the REST client grows
promise-heavy code.

**Test runner: Vitest.** The library is ESM-first (`tsconfig.json:28`), and Vitest runs TypeScript through
esbuild with no `ts-jest` transform, no `isolatedModules` workarounds and no Jest/TypeScript version lockstep —
which is exactly the maintenance cost that shows in this repo's Dependabot queue and in the `typescript` major
being pinned in `.github/dependabot.yml:15-17`. The API is Jest-compatible, so the 11 existing tests port with
an import change; snapshots need regenerating once.

**CI matrix.** Node 20 reached end of life on 30 April 2026 (endoflife.date), so `^20` in `engines`
(`package.json:26-28`) advertises support the upstream no longer provides. Recommendation: `22.x`, `24.x`,
`26.x` in both workflows, `"engines": { "node": "^22 || ^24 || ^26" }`, and `npm ci` instead of `npm install` in
`.github/workflows/test-code.yml:28` so a PR cannot silently update the lockfile. The PR workflow should also
run `npm run build`, which today it does not (`test-code.yml:28-31`) — the tarball is broken precisely because
nothing on the PR path builds it.

---

## 6. Target structure

Fifteen files, each with one reason to change. Still a library, not a framework.

```
src/
  index.ts                     Public entry point: re-exports only, no logic.
  redsys.ts                    Deprecated `Redsys` façade delegating to the modules below.
  signature/
    types.ts                   SignatureVersion, MerchantKey, branded payload types, Signer.
    key.ts                     Merchant-key parsing, 16/24-byte normalisation, branding.
    sha256-v1.ts               Legacy adapter: 3DES diversification + HMAC-SHA256.
    sha512-v2.ts               Current adapter: AES-128-CBC diversification + HMAC-SHA512.
    signer.ts                  createSigner(version): Signer.
  merchant/
    parameters.ts              `Ds_Merchant_*` request types, per-flow narrowing, defaults.
    codec.ts                   JSON ⇄ base64url, strict decode with typed failures.
    order.ts                   newOrderId(clock, random) and parseOrderId.
  notification/
    verify.ts                  verifyNotification(...) → NotificationResult, never throws.
    result.ts                  NotificationResult union and NotificationParameters.
  transport/
    redirect.ts                Ds_MerchantParameters / Ds_Signature / Ds_SignatureVersion triple.
    rest.ts                    REST POST client: HttpTransport, timeouts, typed errors.
  errors.ts                    PaymentError hierarchy carrying the SIS code where known.
```

`transport/rest.ts` and `notification/result.ts` can land empty-ish in the first implementation; the seams are
what matter, not the features.

---

## 7. Decisions for the owner

| # | Decision | Recommendation | Cost of the alternative |
|---|---|---|---|
| 1 | Fix the published tarball now, separate from the redesign? | **Yes — a 1.2.6 patch that restores `"prepare": "npm run build"` (or builds inside the release job) and nothing else.** Four versions are uninstallable today | Bundling the fix into 2.0 leaves consumers broken for the length of the redesign, and makes the 2.0 diff harder to review |
| 2 | Signature algorithms in 2.0 | **Ship both `HMAC_SHA512_V2` (default) and `HMAC_SHA256_V1` (explicit), selected per client.** Terminals already configured with a SHA-256 key keep working | SHA-512-only is simpler but forces a terminal reconfiguration on every existing user; SHA-256-only is not defensible for a new integration |
| 3 | API shape for the existing class | **Keep `Redsys` as a deprecated façade, add the modular API beside it** | A clean break is a smaller codebase but breaks the parent class of every current usage, with no deprecation window |
| 4 | `MerchantParameters` type surface | **Export it, brand the ids/amounts, add the fields the contract uses (`EMV3DS`, `Excep_SCA`, `Cof_*`, `PayMethods`)** | Keeping plain `string`/`number` is less work now and leaves the compiler unable to catch the mistakes this review found |
| 5 | Toolchain swap (Biome + Vitest) | **Do it in 2.0, not before.** It is churn with no behaviour change, and it will land better on the new file layout than on the current four files | Doing it first makes the packaging fixes harder to review; doing it never keeps the `ts-jest`/TypeScript lockstep |

---

## Appendix A — the Redsys SHA-512 V2 worked example, reproduced

The one thing worth turning into a test. This is the whole algorithm, and it matches both published vectors
(derived key `RWt3/IPTzYRMXsQtkiGRKg==` from manual §6.1.2, signature `Vjo02eSW…HKmmw` from §6.1.3):

```js
const key16 = merchantKey.slice(0, 16).padEnd(16, "\0");            // §6.1.2: keep 16 chars
const c = crypto.createCipheriv("aes-128-cbc", Buffer.from(key16), Buffer.alloc(16, 0));
const derived = Buffer.concat([c.update(order, "utf8"), c.final()]).toString("base64");
const mac = crypto.createHmac("sha512", Buffer.from(derived, "utf8"))   // the base64 TEXT, not the bytes
  .update(paramsB64Url).digest("base64");
return mac.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
```

Two traps for whoever implements the new signer: the HMAC key is the base64 **text** of the derived key (using
the decoded bytes gives a different signature — verified), and the derived key uses AES-128 (16 characters),
while the legacy path uses 3DES over the base64-**decoded** 24-byte SHA-256 key. The two must not share a helper
unless that helper is the version adapter itself.

## Appendix B — probe scripts

Run in a scratch directory outside the repository, against the built `dist/` and the published tarball:
`crypto-probe.cjs` (empty order, non-base64 key, malformed payloads, padding-insensitive comparison),
`sha512-vector.cjs` and `sha512-diagnose.cjs` (the published vectors, and the HMAC-key variant that reproduces
them), plus two throwaway consumer projects (`moduleResolution: "bundler"`, TypeScript 6.0.3) installed from
`npm pack` output — one from this tree, one from `redsys-client@1.2.5`.
