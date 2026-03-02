/**
 * Umarise Core SDK — Node.js / TypeScript
 * 
 * Single-file SDK for Umarise Core v1 API.
 * Zero external dependencies. Uses native fetch (Node 18+) or globalThis.fetch.
 * 
 * @version 1.0.0
 * @license Unlicense
 */

// ─── Types ──────────────────────────────────────────────────────

export interface UmariseCoreConfig {
  /** Partner API key (um_<64 hex chars>). Required for attest(). */
  apiKey?: string;
  /** Base URL for the Core API. Default: https://core.umarise.com */
  baseUrl?: string;
  /** Request timeout in milliseconds. Default: 30000 */
  timeout?: number;
}

export interface OriginRecord {
  origin_id: string;
  hash: string;
  hash_algo: 'sha256';
  captured_at: string;
  proof_status?: 'pending' | 'anchored';
  proof_url?: string;
}

export interface VerifyResult extends OriginRecord {
  proof_status: 'pending' | 'anchored';
  proof_url: string;
}

export interface ProofResult {
  proof: Uint8Array | null;
  status: 'pending' | 'anchored' | 'not_found';
  origin_id: string;
  bitcoin_block_height?: number;
  anchored_at?: string;
}

export interface HealthResult {
  status: 'operational';
  version: string;
}

export interface CoreError {
  code: string;
  message: string;
  retry_after_seconds?: number;
  limit?: number;
  window?: string;
}

export class UmariseCoreError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly retryAfterSeconds?: number;

  constructor(code: string, message: string, statusCode: number, retryAfterSeconds?: number) {
    super(message);
    this.name = 'UmariseCoreError';
    this.code = code;
    this.statusCode = statusCode;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

// ─── SDK ────────────────────────────────────────────────────────

export class UmariseCore {
  private readonly apiKey?: string;
  private readonly baseUrl: string;
  private readonly timeout: number;

  constructor(config: UmariseCoreConfig = {}) {
    this.apiKey = config.apiKey;
    this.baseUrl = (config.baseUrl || 'https://core.umarise.com').replace(/\/$/, '');
    this.timeout = config.timeout || 30_000;
  }

  async health(): Promise<HealthResult> {
    const res = await this.request('GET', '/v1-core-health');
    return res as HealthResult;
  }

  async resolve(params: { originId: string } | { hash: string }): Promise<OriginRecord | null> {
    const query = 'originId' in params
      ? `origin_id=${encodeURIComponent(params.originId)}`
      : `hash=${encodeURIComponent(normalizeHashInput(params.hash))}`;

    try {
      return await this.request('GET', `/v1-core-resolve?${query}`) as OriginRecord;
    } catch (err) {
      if (err instanceof UmariseCoreError && err.statusCode === 404) return null;
      throw err;
    }
  }

  async verify(hash: string): Promise<VerifyResult | null> {
    try {
      return await this.request('POST', '/v1-core-verify', {
        hash: normalizeHashInput(hash),
      }) as VerifyResult;
    } catch (err) {
      if (err instanceof UmariseCoreError && err.statusCode === 404) return null;
      throw err;
    }
  }

  async proof(originId: string): Promise<ProofResult> {
    const url = `${this.baseUrl}/v1-core-proof?origin_id=${encodeURIComponent(originId)}`;
    const res = await this.fetchWithTimeout(url, { method: 'GET', headers: {} });

    if (res.status === 404) {
      return { proof: null, status: 'not_found', origin_id: originId };
    }
    if (res.status === 202) {
      return { proof: null, status: 'pending', origin_id: originId };
    }
    if (res.status === 200) {
      const bytes = new Uint8Array(await res.arrayBuffer());
      return {
        proof: bytes,
        status: 'anchored',
        origin_id: originId,
        bitcoin_block_height: parseInt(res.headers.get('x-bitcoin-block-height') || '0') || undefined,
        anchored_at: res.headers.get('x-anchored-at') || undefined,
      };
    }

    await this.handleErrorResponse(res);
    throw new Error('Unreachable');
  }

  async attest(hash: string): Promise<OriginRecord> {
    if (!this.apiKey) {
      throw new UmariseCoreError(
        'UNAUTHORIZED',
        'API key required for attest(). Pass apiKey in UmariseCore config.',
        401
      );
    }
    return await this.request('POST', '/v1-core-origins', {
      hash: normalizeHashInput(hash),
    }, true) as OriginRecord;
  }

  private async request(
    method: 'GET' | 'POST',
    path: string,
    body?: Record<string, unknown>,
    authenticated = false
  ): Promise<unknown> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (authenticated && this.apiKey) {
      headers['X-API-Key'] = this.apiKey;
    }
    const res = await this.fetchWithTimeout(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.ok) {
      return res.json();
    }
    await this.handleErrorResponse(res);
  }

  private async fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new UmariseCoreError('TIMEOUT', `Request timed out after ${this.timeout}ms`, 0);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  private async handleErrorResponse(res: Response): Promise<never> {
    let errorBody: { error?: CoreError } | undefined;
    try {
      errorBody = await res.json();
    } catch { /* not JSON */ }
    const err = errorBody?.error;
    throw new UmariseCoreError(
      err?.code || 'UNKNOWN_ERROR',
      err?.message || `HTTP ${res.status}`,
      res.status,
      err?.retry_after_seconds
    );
  }
}

// ─── Utility ────────────────────────────────────────────────────

function normalizeHashInput(hash: string): string {
  const trimmed = hash.trim().toLowerCase();
  if (trimmed.startsWith('sha256:')) return trimmed;
  if (/^[a-f0-9]{64}$/.test(trimmed)) return `sha256:${trimmed}`;
  return trimmed;
}

export async function hashBytes(data: BufferSource): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
  return `sha256:${hex}`;
}

export default UmariseCore;
