"use strict";
// ============================================================================
// GENERIC REST PROVIDER SERVICE
// ----------------------------------------------------------------------------
// Base implementation for REST/JSON-based payment providers. Handles HTTP
// calls, connection testing, and standard request/response patterns.
// Provider-specific services extend this with their API contracts.
// ============================================================================
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GenericRestProviderService = void 0;
exports.restCall = restCall;
exports.buildSteps = buildSteps;
exports.markRunning = markRunning;
exports.markDone = markDone;
exports.markError = markError;
const https_1 = __importDefault(require("https"));
const http_1 = __importDefault(require("http"));
const url_1 = require("url");
const crypto_1 = require("../../../platform/security/crypto");
function restCall(urlStr, method, body, headers, timeoutMs) {
    const started = Date.now();
    const url = new url_1.URL(urlStr);
    const lib = url.protocol === 'https:' ? https_1.default : http_1.default;
    const payload = body ? JSON.stringify(body) : '';
    return new Promise((resolve, reject) => {
        const req = lib.request({
            method,
            hostname: url.hostname,
            port: url.port || (url.protocol === 'https:' ? 443 : 80),
            path: url.pathname + url.search,
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                ...(method === 'POST' ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
                ...headers,
            },
            timeout: timeoutMs,
        }, (res) => {
            let data = '';
            res.on('data', (c) => (data += c));
            res.on('end', () => {
                const h = {};
                res.headers && Object.entries(res.headers).forEach(([k, v]) => { if (v)
                    h[k] = String(v); });
                resolve({
                    statusCode: res.statusCode ?? 0,
                    body: data,
                    headers: h,
                    durationMs: Date.now() - started,
                });
            });
        });
        req.on('timeout', () => req.destroy(new Error('TIMEOUT')));
        req.on('error', reject);
        if (method === 'POST' && payload)
            req.write(payload);
        req.end();
    });
}
function buildSteps() {
    return [
        { key: 'prepare', labelKey: 'gateway.ops.steps.prepare', status: 'pending' },
        { key: 'validate', labelKey: 'gateway.ops.steps.validate', status: 'pending' },
        { key: 'connect', labelKey: 'gateway.ops.steps.connect', status: 'pending' },
        { key: 'call', labelKey: 'gateway.ops.steps.call', status: 'pending' },
        { key: 'wait', labelKey: 'gateway.ops.steps.wait', status: 'pending' },
        { key: 'receive', labelKey: 'gateway.ops.steps.receive', status: 'pending' },
        { key: 'parse', labelKey: 'gateway.ops.steps.parse', status: 'pending' },
        { key: 'finish', labelKey: 'gateway.ops.steps.finish', status: 'pending' },
    ];
}
function markRunning(steps, key) {
    const s = steps.find((x) => x.key === key);
    if (s) {
        s.status = 'running';
        s.startedAt = new Date().toISOString();
    }
}
function markDone(steps, key) {
    const s = steps.find((x) => x.key === key);
    if (s) {
        s.status = 'done';
        s.finishedAt = new Date().toISOString();
    }
}
function markError(steps, key, detail) {
    const s = steps.find((x) => x.key === key);
    if (s) {
        s.status = 'error';
        s.detail = detail;
        s.finishedAt = new Date().toISOString();
    }
}
/**
 * Abstract base for REST-based providers. Subclasses override API-specific methods.
 */
class GenericRestProviderService {
    resolveCredentials(encrypted, fallback) {
        const decrypted = encrypted ? ((0, crypto_1.decryptJSON)(encrypted) ?? {}) : {};
        return { ...fallback, ...decrypted };
    }
    endpoint(env) {
        return env === 'sandbox' ? (this.endpoints.sandbox ?? this.endpoints.production) : this.endpoints.production;
    }
    authHeaders(_creds) {
        return {};
    }
    async connectionTest(ctx, timeoutMs = 30000) {
        const steps = buildSteps();
        markRunning(steps, 'prepare');
        markDone(steps, 'prepare');
        markRunning(steps, 'validate');
        markDone(steps, 'validate');
        markRunning(steps, 'connect');
        try {
            markDone(steps, 'connect');
            markRunning(steps, 'call');
            const url = this.endpoint(ctx.environment);
            const res = await restCall(url, 'GET', null, this.authHeaders(ctx.credentials), timeoutMs);
            markDone(steps, 'call');
            markDone(steps, 'wait');
            markRunning(steps, 'receive');
            markDone(steps, 'receive');
            markRunning(steps, 'parse');
            markDone(steps, 'parse');
            markDone(steps, 'finish');
            const reachable = res.statusCode >= 200 && res.statusCode < 500;
            return {
                result: {
                    status: reachable ? 'success' : 'failed',
                    httpStatus: res.statusCode,
                    providerMessage: reachable ? 'کانال ارتباطی در دسترس است.' : `خطای HTTP ${res.statusCode}`,
                    responseTimeMs: res.durationMs,
                    durationMs: res.durationMs,
                    rawResponse: res.body,
                },
                steps,
            };
        }
        catch (err) {
            markError(steps, 'call', err.message);
            markDone(steps, 'finish');
            return {
                result: { status: 'failed', providerMessage: 'خطا در برقراری ارتباط با سرور.', rawResponse: err.message },
                steps,
            };
        }
    }
    async healthCheck(ctx, timeoutMs = 30000) {
        return this.connectionTest(ctx, timeoutMs);
    }
}
exports.GenericRestProviderService = GenericRestProviderService;
