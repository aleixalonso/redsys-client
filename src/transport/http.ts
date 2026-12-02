import { TransportError } from "../errors";

/** A JSON POST to a Redsys REST endpoint. Manual §3, pp.11–13. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export interface HttpRequest {
  readonly url: string;
  readonly method: "POST";
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
  readonly signal?: AbortSignal;
}

/** HTTP response carrying a Redsys signed JSON envelope or errorCode. Manual §3, pp.15–16. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export interface HttpResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

/** Injectable sender for Redsys JSON POST requests. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export interface HttpTransport {
  send(request: HttpRequest): Promise<HttpResponse>;
}

/** Options for the fetch REST transport; timeoutMs defaults to 50 seconds. Manual §14, pp.49–50. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export interface FetchTransportOptions {
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
}

/** Create a fetch transport with timeout and caller abort support. SIS authorisation can take 30 s; Redsys advises clients to wait 40–50 s (manual §14, pp.49–50). https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export function createFetchTransport(options: FetchTransportOptions = {}): HttpTransport {
  const fetcher = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 50_000;
  return {
    async send(request): Promise<HttpResponse> {
      const controller = new AbortController();
      let timedOut = false;
      const onAbort = () => controller.abort(request.signal?.reason);
      request.signal?.addEventListener("abort", onAbort, { once: true });
      if (request.signal?.aborted) onAbort();
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
      try {
        const response = await fetcher(request.url, {
          method: request.method,
          headers: request.headers,
          body: request.body,
          signal: controller.signal,
        });
        return {
          status: response.status,
          headers: Object.fromEntries(response.headers.entries()),
          body: await response.text(),
        };
      } catch (cause) {
        throw new TransportError(
          timedOut ? "timeout" : "transport",
          timedOut ? "Redsys request timed out" : "Redsys transport failed",
          { cause },
        );
      } finally {
        clearTimeout(timer);
        request.signal?.removeEventListener("abort", onAbort);
      }
    },
  };
}
