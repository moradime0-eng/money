"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.samanService = exports.SamanService = void 0;
// SAMAN BANK — SOAP-based provider
const https_1 = __importDefault(require("https"));
const http_1 = __importDefault(require("http"));
const url_1 = require("url");
const crypto_1 = require("../../../platform/security/crypto");
const ENDPOINTS = { production: 'https://sep.shaparak.ir/OnlinePG/OnlinePG?wsdl', sandbox: 'https://sep.shaparak.ir/OnlinePG/OnlinePG?wsdl' };
const NAMESPACE = 'http://tempuri.org/';
function soapEnvelope(method, body) {
    return `<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:tem="${NAMESPACE}"><soapenv:Header/><soapenv:Body><tem:${method}>${body}</tem:${method}></soapenv:Body></soapenv:Envelope>`;
}
function extractTag(xml, tag) {
    const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
    return m ? m[1].trim() : null;
}
function soapCall(endpoint, method, body, timeoutMs) {
    const started = Date.now();
    const url = new url_1.URL(endpoint);
    const payload = soapEnvelope(method, body);
    const lib = url.protocol === 'https:' ? https_1.default : http_1.default;
    return new Promise((resolve, reject) => {
        const req = lib.request({ method: 'POST', hostname: url.hostname, port: url.port || (url.protocol === 'https:' ? 443 : 80), path: url.pathname + url.search, headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `"${NAMESPACE}${method}"`, 'Content-Length': Buffer.byteLength(payload) }, timeout: timeoutMs }, (res) => {
            let data = '';
            res.on('data', (c) => (data += c));
            res.on('end', () => resolve({ statusCode: res.statusCode ?? 0, xml: data, durationMs: Date.now() - started }));
        });
        req.on('timeout', () => req.destroy(new Error('TIMEOUT')));
        req.on('error', reject);
        req.write(payload);
        req.end();
    });
}
function esc(v) { return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function buildSteps() { return [{ key: 'prepare', labelKey: 'gateway.ops.steps.prepare', status: 'pending' }, { key: 'validate', labelKey: 'gateway.ops.steps.validate', status: 'pending' }, { key: 'connect', labelKey: 'gateway.ops.steps.connect', status: 'pending' }, { key: 'call', labelKey: 'gateway.ops.steps.call', status: 'pending' }, { key: 'wait', labelKey: 'gateway.ops.steps.wait', status: 'pending' }, { key: 'receive', labelKey: 'gateway.ops.steps.receive', status: 'pending' }, { key: 'parse', labelKey: 'gateway.ops.steps.parse', status: 'pending' }, { key: 'finish', labelKey: 'gateway.ops.steps.finish', status: 'pending' }]; }
function markRunning(s, k) { const x = s.find(i => i.key === k); if (x) {
    x.status = 'running';
    x.startedAt = new Date().toISOString();
} }
function markDone(s, k) { const x = s.find(i => i.key === k); if (x) {
    x.status = 'done';
    x.finishedAt = new Date().toISOString();
} }
function markError(s, k, d) { const x = s.find(i => i.key === k); if (x) {
    x.status = 'error';
    x.detail = d;
    x.finishedAt = new Date().toISOString();
} }
class SamanService {
    providerCode = 'saman';
    supportedOperations = ['connection_test', 'purchase', 'verify', 'reverse', 'inquiry', 'health_check'];
    resolveCredentials(encrypted, fallback) {
        const d = encrypted ? ((0, crypto_1.decryptJSON)(encrypted) ?? {}) : {};
        return { ...fallback, ...d };
    }
    ep(env) { return env === 'sandbox' ? ENDPOINTS.sandbox : ENDPOINTS.production; }
    async connectionTest(ctx, timeoutMs = 30000) {
        const steps = buildSteps();
        markRunning(steps, 'prepare');
        markDone(steps, 'prepare');
        markRunning(steps, 'validate');
        markDone(steps, 'validate');
        markRunning(steps, 'connect');
        try {
            const creds = ctx.credentials;
            const body = `<tem:TerminalId>${esc(creds.terminalId)}</tem:TerminalId><tem:userName>${esc(creds.merchantId)}</tem:userName><tem:password>${esc(creds.password)}</tem:password>`;
            markDone(steps, 'connect');
            markRunning(steps, 'call');
            const res = await soapCall(this.ep(ctx.environment), 'VerifyTransaction', body, timeoutMs);
            markDone(steps, 'call');
            markDone(steps, 'wait');
            markRunning(steps, 'receive');
            markDone(steps, 'receive');
            markRunning(steps, 'parse');
            markDone(steps, 'parse');
            markDone(steps, 'finish');
            const reachable = res.statusCode === 200 && res.xml.includes('soapenv:Body');
            return { result: { status: reachable ? 'success' : 'failed', httpStatus: res.statusCode, providerMessage: reachable ? 'کانال ارتباطی در دسترس است.' : 'خطا در اتصال', responseTimeMs: res.durationMs, durationMs: res.durationMs, rawResponse: res.xml }, steps };
        }
        catch (err) {
            markError(steps, 'call', err.message);
            markDone(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در برقراری ارتباط با Saman.', rawResponse: err.message }, steps };
        }
    }
    async purchase(ctx, params) {
        const steps = buildSteps();
        markRunning(steps, 'prepare');
        markDone(steps, 'prepare');
        markRunning(steps, 'validate');
        markDone(steps, 'validate');
        markRunning(steps, 'connect');
        markDone(steps, 'connect');
        markRunning(steps, 'call');
        try {
            const creds = ctx.credentials;
            const body = `<tem:TerminalId>${esc(creds.terminalId)}</tem:TerminalId><tem:userName>${esc(creds.merchantId)}</tem:userName><tem:password>${esc(creds.password)}</tem:password><tem:Amount>${esc(Math.round(params.amount))}</tem:Amount><tem:OrderId>${esc(params.orderId)}</tem:OrderId><tem:CallBackUrl>${esc(params.callbackUrl ?? 'https://example.com/callback')}</tem:CallBackUrl>`;
            const res = await soapCall(this.ep(ctx.environment), 'RequestToken', body, params.timeoutMs ?? 30000);
            markDone(steps, 'call');
            markDone(steps, 'wait');
            markRunning(steps, 'receive');
            const token = extractTag(res.xml, 'RequestTokenResult') ?? '';
            markDone(steps, 'receive');
            markRunning(steps, 'parse');
            markDone(steps, 'parse');
            markDone(steps, 'finish');
            const success = !!token && token !== '-1';
            return { result: { status: success ? 'success' : 'failed', httpStatus: res.statusCode, providerMessage: success ? 'درخواست پرداخت با موفقیت ایجاد شد.' : 'خطا در ایجاد درخواست', token, transactionKey: params.orderId, responseTimeMs: res.durationMs, durationMs: res.durationMs, rawResponse: res.xml }, steps };
        }
        catch (err) {
            markError(steps, 'call', err.message);
            markDone(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در ایجاد درخواست پرداخت Saman.', rawResponse: err.message }, steps };
        }
    }
    async verify(ctx, params) {
        const steps = buildSteps();
        markRunning(steps, 'prepare');
        markDone(steps, 'prepare');
        markRunning(steps, 'validate');
        markDone(steps, 'validate');
        markRunning(steps, 'connect');
        markDone(steps, 'connect');
        markRunning(steps, 'call');
        try {
            const creds = ctx.credentials;
            const body = `<tem:RefNum>${esc(params.authority)}</tem:RefNum><tem:TerminalId>${esc(creds.terminalId)}</tem:TerminalId><tem:userName>${esc(creds.merchantId)}</tem:userName><tem:password>${esc(creds.password)}</tem:password>`;
            const res = await soapCall(this.ep(ctx.environment), 'VerifyTransaction', body, params.timeoutMs ?? 30000);
            markDone(steps, 'call');
            markDone(steps, 'wait');
            markRunning(steps, 'receive');
            const result = extractTag(res.xml, 'VerifyTransactionResult') ?? '';
            markDone(steps, 'receive');
            markRunning(steps, 'parse');
            markDone(steps, 'parse');
            markDone(steps, 'finish');
            const success = result === '0';
            return { result: { status: success ? 'success' : 'failed', httpStatus: res.statusCode, providerMessage: success ? 'تراکنش با موفقیت تایید شد.' : `خطا: ${result}`, referenceNumber: params.authority, responseTimeMs: res.durationMs, durationMs: res.durationMs, rawResponse: res.xml }, steps };
        }
        catch (err) {
            markError(steps, 'call', err.message);
            markDone(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در تایید تراکنش Saman.', rawResponse: err.message }, steps };
        }
    }
    async reverse(ctx, params) {
        const steps = buildSteps();
        markRunning(steps, 'prepare');
        markDone(steps, 'prepare');
        markRunning(steps, 'validate');
        markDone(steps, 'validate');
        markRunning(steps, 'connect');
        markDone(steps, 'connect');
        markRunning(steps, 'call');
        try {
            const creds = ctx.credentials;
            const body = `<tem:RefNum>${esc(params.referenceNumber)}</tem:RefNum><tem:TerminalId>${esc(creds.terminalId)}</tem:TerminalId><tem:userName>${esc(creds.merchantId)}</tem:userName><tem:password>${esc(creds.password)}</tem:password>`;
            const res = await soapCall(this.ep(ctx.environment), 'ReverseTransaction', body, params.timeoutMs ?? 30000);
            markDone(steps, 'call');
            markDone(steps, 'wait');
            markRunning(steps, 'receive');
            const result = extractTag(res.xml, 'ReverseTransactionResult') ?? '';
            markDone(steps, 'receive');
            markRunning(steps, 'parse');
            markDone(steps, 'parse');
            markDone(steps, 'finish');
            const success = result === '0';
            return { result: { status: success ? 'success' : 'failed', httpStatus: res.statusCode, providerMessage: success ? 'تراکنش با موفقیت برگشت داده شد.' : `خطا: ${result}`, referenceNumber: params.referenceNumber, responseTimeMs: res.durationMs, durationMs: res.durationMs, rawResponse: res.xml }, steps };
        }
        catch (err) {
            markError(steps, 'call', err.message);
            markDone(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در برگشت تراکنش Saman.', rawResponse: err.message }, steps };
        }
    }
    async inquiry(ctx, params) {
        return this.verify(ctx, { authority: params.referenceNumber ?? params.transactionId ?? '', timeoutMs: params.timeoutMs });
    }
    async healthCheck(ctx, timeoutMs = 30000) { return this.connectionTest(ctx, timeoutMs); }
}
exports.SamanService = SamanService;
exports.samanService = new SamanService();
