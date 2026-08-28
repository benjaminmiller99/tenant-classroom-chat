type InfraiFailure = { code?: string; message?: string; [key: string]: unknown };
type Envelope<T> = { ok: boolean; data?: T; error?: InfraiFailure; metadata?: unknown };

export class InfraiError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly detail: InfraiFailure;

  constructor(
    code: string,
    status: number,
    detail: InfraiFailure,
  ) {
    super(detail.message ?? code);
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

const delay = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export class InfraiRealtime {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetcher: typeof fetch;

  constructor(
    apiKey: string,
    baseUrl = "https://api.infrai.cc",
    fetcher: typeof fetch = fetch,
  ) {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl;
    this.fetcher = fetcher;
  }

  async createChannel(channel: string, idempotencyKey: string) {
    return this.request<{ channel: string }>("/v1/realtime/channel/create", "POST", {
      channel,
      type: "presence",
    }, idempotencyKey);
  }

  async issueToken(clientId: string, channels: string[], idempotencyKey: string, ttlSeconds = 3600) {
    return this.request<{ token: string }>("/v1/realtime/token/issue", "POST", {
      client_id: clientId,
      channels,
      capabilities: ["subscribe", "publish", "presence"],
      ttl_seconds: ttlSeconds,
    }, idempotencyKey);
  }

  async publish(channel: string, event: string, data: unknown, accountId: string, idempotencyKey: string) {
    return this.request<{ published: boolean }>("/v1/realtime/publish", "POST", {
      channel,
      event,
      data,
      account_id: accountId,
    }, idempotencyKey);
  }

  async presence(channel: string) {
    return this.request<{ members: unknown[] }>(
      `/v1/realtime/presence/get/${encodeURIComponent(channel)}`,
      "GET",
    );
  }

  private async request<T>(path: string, method: "GET" | "POST", body?: object, idempotencyKey?: string): Promise<T> {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const response = await this.fetcher(`${this.baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      let envelope: Envelope<T>;
      try {
        envelope = await response.json() as Envelope<T>;
      } catch {
        throw new Error(`Infrai returned an unreadable response (${response.status})`);
      }
      if (response.status === 429) {
        const retryAfter = Number(response.headers.get("Retry-After"));
        await delay(Number.isFinite(retryAfter) ? retryAfter * 1000 : 250 * 2 ** attempt);
        continue;
      }
      if (!envelope.ok) {
        const detail = envelope.error ?? { message: "Request rejected" };
        throw new InfraiError(detail.code ?? "REQUEST_REJECTED", response.status, detail);
      }
      if (response.status >= 500) throw new Error(`Infrai transport error (${response.status})`);
      if (envelope.data === undefined) throw new Error("Infrai response did not include data");
      return envelope.data;
    }
    throw new Error("Infrai request retry limit reached");
  }
}
