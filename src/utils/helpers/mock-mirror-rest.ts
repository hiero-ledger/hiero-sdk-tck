import http from "node:http";
import type { AddressInfo } from "node:net";

/** The REST prefix the SDKs append to a mirror node base URL. */
const API_PREFIX = "/api/v1";

export interface MirrorRestRequest {
  method: string;
  /** Request target as sent, including the `/api/v1` prefix and query. */
  path: string;
  /** Header names are lowercased by Node. */
  headers: http.IncomingHttpHeaders;
  body: Buffer;
  /** `Date.now()` when the request line arrived. */
  receivedAt: number;
}

export interface ScriptedResponse {
  status: number;
  headers?: Record<string, string>;
  /** A string is sent as-is; anything else is sent as JSON. */
  body?: unknown;
}

/**
 * Controllable stand-in for a mirror node REST endpoint, per the fixture
 * contract in docs/test-specifications/mirror-node/MirrorNodeHttpTransport.md.
 * Each request takes the next scripted response in order and is recorded, so
 * a test can assert what the SDK put on the wire and when.
 *
 * Requests that arrive after the script runs out get a `404` with a mirror
 * node error body. `404` is never retried, so a test that under-scripts sees
 * one extra recorded request instead of a retry loop.
 */
export class MockMirrorRest {
  readonly requests: MirrorRestRequest[] = [];

  private readonly server: http.Server;
  private readonly script: ScriptedResponse[] = [];
  private port = 0;

  private constructor() {
    this.server = http.createServer((request, response) =>
      this.handle(request, response),
    );
  }

  /** Starts a listener on an ephemeral 127.0.0.1 port. */
  static async start(): Promise<MockMirrorRest> {
    const mock = new MockMirrorRest();
    await mock.listen();
    return mock;
  }

  /** The base URL to hand to `setup` as `mirrorNodeRestUrl`. */
  get baseUrl(): string {
    return `http://127.0.0.1:${this.port}${API_PREFIX}`;
  }

  /** Appends responses to the script, served in order. */
  enqueue(...responses: ScriptedResponse[]): void {
    this.script.push(...responses);
  }

  /** Drops recorded requests and any unserved scripted responses. */
  clear(): void {
    this.requests.length = 0;
    this.script.length = 0;
  }

  async stop(): Promise<void> {
    // Keep-alive sockets would otherwise hold close() open.
    this.server.closeAllConnections();
    await new Promise<void>((resolve, reject) => {
      this.server.close((error) => (error ? reject(error) : resolve()));
    });
  }

  private listen(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen({ host: "127.0.0.1", port: 0 }, () => {
        this.port = (this.server.address() as AddressInfo).port;
        resolve();
      });
    });
  }

  private handle(
    request: http.IncomingMessage,
    response: http.ServerResponse,
  ): void {
    const receivedAt = Date.now();
    const chunks: Buffer[] = [];

    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      this.requests.push({
        method: request.method ?? "",
        path: request.url ?? "",
        headers: request.headers,
        body: Buffer.concat(chunks),
        receivedAt,
      });

      const scripted = this.script.shift() ?? {
        status: 404,
        body: {
          _status: {
            messages: [
              { message: "Not found", detail: "no scripted response left" },
            ],
          },
        },
      };
      this.respond(response, scripted);
    });
  }

  private respond(
    response: http.ServerResponse,
    scripted: ScriptedResponse,
  ): void {
    const headers: Record<string, string> = { ...scripted.headers };
    let body = "";
    if (scripted.body !== undefined) {
      if (typeof scripted.body === "string") {
        body = scripted.body;
      } else {
        body = JSON.stringify(scripted.body);
        const hasContentType = Object.keys(headers).some(
          (name) => name.toLowerCase() === "content-type",
        );
        if (!hasContentType) {
          headers["content-type"] = "application/json";
        }
      }
    }

    response.writeHead(scripted.status, headers);
    response.end(body);
  }
}
