/**
 * Umarise Core SDK — Node.js / TypeScript
 *
 * Single-file SDK for Umarise Core v1 API.
 * Zero external dependencies. Uses native fetch (Node 18+) or globalThis.fetch.
 *
 * @version 1.0.0
 * @license Unlicense
 */
interface UmariseCoreConfig {
    /** Partner API key (um_<64 hex chars>). Required for attest(). */
    apiKey?: string;
    /** Base URL for the Core API. Default: https://core.umarise.com */
    baseUrl?: string;
    /** Request timeout in milliseconds. Default: 30000 */
    timeout?: number;
}
interface OriginRecord {
    origin_id: string;
    hash: string;
    hash_algo: 'sha256';
    captured_at: string;
    proof_status?: 'pending' | 'anchored';
    proof_url?: string;
}
interface VerifyResult extends OriginRecord {
    proof_status: 'pending' | 'anchored';
    proof_url: string;
}
interface ProofResult {
    proof: Uint8Array | null;
    status: 'pending' | 'anchored' | 'not_found';
    origin_id: string;
    bitcoin_block_height?: number;
    anchored_at?: string;
}
interface HealthResult {
    status: 'operational';
    version: string;
}
interface CoreError {
    code: string;
    message: string;
    retry_after_seconds?: number;
    limit?: number;
    window?: string;
}
declare class UmariseCoreError extends Error {
    readonly code: string;
    readonly statusCode: number;
    readonly retryAfterSeconds?: number;
    constructor(code: string, message: string, statusCode: number, retryAfterSeconds?: number);
}
declare class UmariseCore {
    private readonly apiKey?;
    private readonly baseUrl;
    private readonly timeout;
    constructor(config?: UmariseCoreConfig);
    health(): Promise<HealthResult>;
    resolve(params: {
        originId: string;
    } | {
        hash: string;
    }): Promise<OriginRecord | null>;
    verify(hash: string): Promise<VerifyResult | null>;
    proof(originId: string): Promise<ProofResult>;
    attest(hash: string): Promise<OriginRecord>;
    private request;
    private fetchWithTimeout;
    private handleErrorResponse;
}
declare function hashBytes(data: BufferSource): Promise<string>;

export { type CoreError, type HealthResult, type OriginRecord, type ProofResult, UmariseCore, type UmariseCoreConfig, UmariseCoreError, type VerifyResult, UmariseCore as default, hashBytes };
