export interface XTikClientOptions {
  /** Your XTikAPI API key (starts with `dk_`). Optional for public catalog/status endpoints. */
  apiKey?: string;
  /** Override base URL (defaults to `https://xtikapi.com`). */
  baseUrl?: string;
  /** Default request timeout in milliseconds (defaults to 30000). */
  timeoutMs?: number;
  /** Optional custom fetch implementation. */
  fetch?: typeof globalThis.fetch;
}

export interface EndpointParamSpec {
  name: string;
  type: string;
  required: boolean;
}

export interface EndpointSpec {
  id: string;
  platform: string;
  resource: string;
  action: string;
  method: 'GET' | 'POST';
  path: string;
  summary: string;
  description: string;
  price: number;
  params: EndpointParamSpec[];
}

export interface BillingMeta {
  charged: boolean;
  price_usd?: number;
  balance_usd?: number;
}

export interface ResponseMeta {
  request_id: string;
  unavailable?: string[];
  billing?: BillingMeta;
}

export interface XTikResponse<T = Record<string, unknown>> {
  data: T;
  meta: ResponseMeta;
}

export interface PagedData<TItem = Record<string, unknown>> {
  items: TItem[];
  has_more: boolean;
  next: Record<string, string | number> | null;
}

export interface CallOptions {
  /** Refuse the call if it costs more than this amount in USD (`X-Max-Price`). */
  maxPriceUsd?: number;
  /** 8–128 character key for 24-hour safe retries without double billing (`Idempotency-Key`). */
  idempotencyKey?: string;
  /** Override HTTP method (`GET` or `POST`). If omitted, resolved automatically from `/v1/catalog`. */
  method?: 'GET' | 'POST';
  /** Per-call timeout override in milliseconds. */
  timeoutMs?: number;
}

export interface PaginateOptions extends CallOptions {
  /** Maximum number of pages to fetch (defaults to 5). */
  maxPages?: number;
}

export class XTikError extends Error {
  readonly code: string;
  readonly status: number;
  readonly charged: boolean;
  readonly retry: boolean;
  readonly requestId?: string;
  readonly retryAfterSeconds?: number;

  constructor(opts: {
    message: string;
    code: string;
    status: number;
    charged?: boolean;
    retry?: boolean;
    requestId?: string;
    retryAfterSeconds?: number;
  }) {
    super(opts.message);
    this.name = 'XTikError';
    this.code = opts.code;
    this.status = opts.status;
    this.charged = Boolean(opts.charged);
    this.retry = Boolean(opts.retry);
    this.requestId = opts.requestId;
    this.retryAfterSeconds = opts.retryAfterSeconds;
  }
}

const DEFAULT_BASE_URL = 'https://xtikapi.com';

export class XTikClient {
  private readonly apiKey?: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof globalThis.fetch;
  private catalogCache: Map<string, EndpointSpec> | null = null;

  constructor(options: XTikClientOptions = {}) {
    this.apiKey = options.apiKey ?? process.env.XTIKAPI_API_KEY;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, '');
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.fetchImpl = options.fetch ?? globalThis.fetch;
  }

  /** Free public gateway status check. */
  async status(): Promise<{ ok: boolean; endpoints: number }> {
    return this.requestJson('/v1/status', { method: 'GET', auth: false });
  }

  /** Fetch all 229 public endpoint specifications (free, cached in memory). */
  async catalog(forceRefresh = false): Promise<EndpointSpec[]> {
    if (!forceRefresh && this.catalogCache) {
      return [...this.catalogCache.values()];
    }
    const res = await this.requestJson<{ endpoints: EndpointSpec[] }>(
      '/v1/catalog',
      { method: 'GET', auth: false }
    );
    this.catalogCache = new Map(res.endpoints.map((ep) => [ep.id, ep]));
    return res.endpoints;
  }

  /** Fetch a single endpoint specification by ID (free). */
  async endpoint(id: string): Promise<EndpointSpec> {
    if (this.catalogCache?.has(id)) {
      return this.catalogCache.get(id)!;
    }
    const spec = await this.requestJson<EndpointSpec>(
      `/v1/catalog/${encodeURIComponent(id)}`,
      { method: 'GET', auth: false }
    );
    if (!this.catalogCache) this.catalogCache = new Map();
    this.catalogCache.set(spec.id, spec);
    return spec;
  }

  /** Search the catalog locally by natural-language keywords and optional platform filter (free). */
  async searchCatalog(query: string, platform?: string, limit = 10): Promise<EndpointSpec[]> {
    const all = await this.catalog();
    const terms = query
      .toLowerCase()
      .split(/[^a-z0-9\u4e00-\u9fff]+/)
      .filter(Boolean);
    const filtered = platform ? all.filter((e) => e.platform === platform) : all;
    if (!terms.length) return filtered.slice(0, limit);
    return filtered
      .map((ep) => {
        const hay = `${ep.id} ${ep.platform} ${ep.resource} ${ep.action} ${ep.summary} ${ep.description}`.toLowerCase();
        let score = 0;
        for (const t of terms) {
          if (ep.platform === t) score += 6;
          else if (ep.resource === t || ep.action === t) score += 4;
          else if (hay.includes(t)) score += 2;
        }
        return { ep, score };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((r) => r.ep);
  }

  /**
   * Call any XTikAPI endpoint by ID (e.g. `douyin.videos.search`, `tiktok.videos.detail`).
   * Automatically uses GET or POST based on the live endpoint catalog.
   */
  async call<T = Record<string, unknown>>(
    endpointId: string,
    params: Record<string, string | number | boolean | undefined> = {},
    options: CallOptions = {}
  ): Promise<XTikResponse<T>> {
    const cleanParams: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        cleanParams[k] = v;
      }
    }

    let method = options.method;
    let path: string;
    if (!method) {
      const spec = await this.endpoint(endpointId);
      method = spec.method;
      path = spec.path;
    } else {
      const parts = endpointId.split('.');
      if (parts.length !== 3) {
        throw new XTikError({
          code: 'invalid_endpoint_id',
          status: 400,
          message: `Invalid endpoint id "${endpointId}". Expected "<platform>.<resource>.<action>".`,
        });
      }
      path = `/v1/${parts.join('/')}`;
    }

    const extraHeaders: Record<string, string> = {};
    if (options.maxPriceUsd !== undefined) {
      extraHeaders['X-Max-Price'] = String(options.maxPriceUsd);
    }
    if (options.idempotencyKey) {
      extraHeaders['Idempotency-Key'] = options.idempotencyKey;
    }

    if (method === 'GET') {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(cleanParams)) {
        qs.set(k, String(v));
      }
      const query = qs.toString();
      return this.requestJson<XTikResponse<T>>(query ? `${path}?${query}` : path, {
        method: 'GET',
        auth: true,
        headers: extraHeaders,
        timeoutMs: options.timeoutMs,
      });
    }

    return this.requestJson<XTikResponse<T>>(path, {
      method: 'POST',
      auth: true,
      headers: { 'Content-Type': 'application/json', ...extraHeaders },
      body: JSON.stringify(cleanParams),
      timeoutMs: options.timeoutMs,
    });
  }

  /**
   * Async generator that follows `data.next` cursors across list endpoints.
   * Stops when `data.next` is null or `maxPages` (default 5) is reached.
   */
  async *paginate<TItem = Record<string, unknown>>(
    endpointId: string,
    params: Record<string, string | number | boolean | undefined> = {},
    options: PaginateOptions = {}
  ): AsyncGenerator<XTikResponse<PagedData<TItem>>, void, unknown> {
    const maxPages = options.maxPages ?? 5;
    let currentParams = { ...params };
    for (let page = 0; page < maxPages; page++) {
      const { idempotencyKey: baseKey, ...rest } = options;
      const pageOpts: CallOptions = {
        ...rest,
        ...(baseKey ? { idempotencyKey: `${baseKey}-p${page}` } : {}),
      };
      const res = await this.call<PagedData<TItem>>(endpointId, currentParams, pageOpts);
      yield res;
      const next = res.data?.next;
      if (!next || typeof next !== 'object' || Object.keys(next).length === 0) {
        return;
      }
      currentParams = { ...currentParams, ...next };
    }
  }

  private async requestJson<T>(
    path: string,
    opts: {
      method: 'GET' | 'POST';
      auth: boolean;
      headers?: Record<string, string>;
      body?: string;
      timeoutMs?: number;
    }
  ): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'xtikapi-js/0.1.0',
      ...opts.headers,
    };

    if (opts.auth) {
      if (!this.apiKey) {
        throw new XTikError({
          code: 'unauthorized',
          status: 401,
          message:
            'XTIKAPI_API_KEY is required. Pass { apiKey } to XTikClient or set XTIKAPI_API_KEY. Get a key at https://xtikapi.com/settings/apikeys',
        });
      }
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      opts.timeoutMs ?? this.timeoutMs
    );
    try {
      const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: opts.method,
        headers,
        body: opts.body,
        signal: controller.signal,
      });
      const text = await response.text();
      let payload: any = null;
      try {
        payload = text ? JSON.parse(text) : null;
      } catch {
        payload = null;
      }
      if (!response.ok) {
        const err = payload?.error ?? {};
        throw new XTikError({
          code: err.code ?? `http_${response.status}`,
          status: response.status,
          message: err.message ?? (text || `Request failed with HTTP ${response.status}`),
          charged: err.charged ?? false,
          retry: err.retry ?? response.status >= 500,
          requestId: payload?.meta?.request_id,
          retryAfterSeconds: err.retry_after_seconds,
        });
      }
      return payload as T;
    } finally {
      clearTimeout(timer);
    }
  }
}

export default XTikClient;
