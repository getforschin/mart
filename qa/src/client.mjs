// Thin HTTP client. Black box: only talks to the public REST API.

export class ApiError extends Error {
  constructor(status, body, method, path) {
    super(`${method} ${path} -> ${status} ${typeof body === 'string' ? body : JSON.stringify(body)}`);
    this.status = status;
    this.body = body;
  }
}

export class ApiClient {
  constructor(cfg) {
    this.cfg = cfg;
    this.token = null;
    this.user = null;
  }

  async login() {
    const res = await this.raw('POST', '/api/v1/auth/login', {
      username: this.cfg.username,
      password: this.cfg.password,
    });
    if (res.status !== 200 || !res.body?.token) {
      throw new Error(`QA login failed (${res.status}): ${JSON.stringify(res.body)}`);
    }
    this.token = res.body.token;
    this.user = res.body.user;
    return this.user;
  }

  /** Returns { status, body } and never throws on HTTP errors. */
  async raw(method, path, body) {
    const joiner = path.includes('?') ? '&' : '?';
    const url = `${this.cfg.apiBase}${path}${joiner}tenantId=${this.cfg.tenantId}`;
    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Tenant-Id': this.cfg.tenantId,
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let parsed = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      /* keep text */
    }
    return { status: res.status, body: parsed };
  }

  /** Throws ApiError on non-2xx. */
  async call(method, path, body) {
    const res = await this.raw(method, path, body);
    if (res.status < 200 || res.status >= 300) throw new ApiError(res.status, res.body, method, path);
    return res.body;
  }

  get(path) {
    return this.call('GET', path);
  }
  post(path, body) {
    return this.call('POST', path, body);
  }
}
