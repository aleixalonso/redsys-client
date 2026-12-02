import { expect, test } from "vitest";
import { TransportError } from "../errors";
import { createFetchTransport } from "./http";

test("fetch transport sends JSON and returns response text", async () => {
  const transport = createFetchTransport({
    fetch: async (_url, init) => {
      expect(init?.method).toBe("POST");
      return new Response('{"errorCode":"SIS0042"}', { status: 200 });
    },
  });
  expect(
    await transport.send({
      url: "https://example.test",
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }),
  ).toMatchObject({ status: 200, body: '{"errorCode":"SIS0042"}' });
});

test("fetch transport maps rejection and timeout to typed errors", async () => {
  const request = { url: "https://example.test", method: "POST" as const, headers: {}, body: "{}" };
  await expect(
    createFetchTransport({
      fetch: async () => {
        throw new Error("offline");
      },
    }).send(request),
  ).rejects.toMatchObject({ code: "transport" });
  const transport = createFetchTransport({
    timeoutMs: 1,
    fetch: async (_url, init) =>
      new Promise((_resolve, reject) =>
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))),
      ),
  });
  await expect(transport.send(request)).rejects.toMatchObject({ code: "timeout" });
  expect(TransportError).toBeDefined();
});
