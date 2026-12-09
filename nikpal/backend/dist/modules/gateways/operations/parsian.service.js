"use strict";
// ============================================================================
// PARSIAN PEC (NewIPG) — SOAP-based Operations Service
// For admin panel: connection test, purchase, verify, refund, inquiry, health.
// ============================================================================
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.parsianService = exports.ParsianService = void 0;
const https_1 = __importDefault(require("https"));
const http_1 = __importDefault(require("http"));
const url_1 = require("url");
const crypto_1 = require("../../../platform/security/crypto");
const provider_communication_log_1 = require("./provider-communication-log");
const SALE_NAMESPACE = 'https://pec.Shaparak.ir/NewIPGServices/Sale/SaleService';
const CONFIRM_NAMESPACE = 'https://pec.Shaparak.ir/NewIPGServices/Confirm/ConfirmService';
const REVERSE_NAMESPACE = 'https://pec.Shaparak.ir/NewIPGServices/Reversal/ReversalService';
const ENDPOINTS = {
    production: {
        sale: 'https://pec.shaparak.ir/NewIPGServices/Sale/SaleService.asmx',
        confirm: 'https://pec.shaparak.ir/NewIPGServices/Confirm/ConfirmService.asmx',
        reverse: 'https://pec.shaparak.ir/NewIPGServices/Reversal/ReversalService.asmx',
    },
    sandbox: {
        sale: 'https://pec.shaparak.ir/NewIPGServices/Sale/SaleService.asmx',
        confirm: 'https://pec.shaparak.ir/NewIPGServices/Confirm/ConfirmService.asmx',
        reverse: 'https://pec.shaparak.ir/NewIPGServices/Reversal/ReversalService.asmx',
    },
};
const IPG_BASE = 'https://pec.shaparak.ir/NewIPG/';
// ---- SOAP Helpers ----
function soapEnvelope(namespace, method, body) {
    return `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:xsd="http://www.w3.org/2001/XMLSchema"
    xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <${method} xmlns="${namespace}">
      <requestData>
        ${body}
      </requestData>
    </${method}>
  </soap:Body>
</soap:Envelope>`;
}
function extractTag(xml, tag) {
    const re = new RegExp(`<[^>]*\\b${tag}\\b[^>]*>([\\s\\S]*?)</[^>]*\\b${tag}\\b[^>]*>`, 'i');
    const m = xml.match(re);
    return m ? m[1].trim() : null;
}
function esc(v) {
    return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function redactSecrets(xml) {
    return xml.replace(/(<(?:[^:>]+:)?LoginAccount>)[\s\S]*?(<\/(?:[^:>]+:)?LoginAccount>)/gi, '$1[REDACTED]$2');
}
function soapCall(namespace, endpoint, method, body, timeoutMs) {
    const started = Date.now();
    const url = new url_1.URL(endpoint);
    const payload = soapEnvelope(namespace, method, body);
    const soapAction = `"${namespace}/${method}"`;
    console.log(`[PARSIAN_OPS] POST ${endpoint}`);
    console.log(`[PARSIAN_OPS] SOAPAction: ${soapAction}`);
    const lib = url.protocol === 'https:' ? https_1.default : http_1.default;
    return new Promise((resolve, reject) => {
        const req = lib.request({
            method: 'POST',
            hostname: url.hostname,
            port: url.port || (url.protocol === 'https:' ? 443 : 80),
            path: url.pathname + url.search,
            headers: {
                'Content-Type': 'text/xml; charset=utf-8',
                SOAPAction: soapAction,
                'Content-Length': Buffer.byteLength(payload),
            },
            timeout: timeoutMs,
        }, (res) => {
            if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400) {
                res.resume();
                const durationMs = Date.now() - started;
                const communicationLog = (0, provider_communication_log_1.createProviderCommunicationLog)({
                    provider: 'parsian', method, endpoint,
                    soapAction,
                    startedAt: started, durationMs,
                    httpStatus: res.statusCode,
                    request: { method, body: redactSecrets(body) },
                    rawResponse: `<redirect location="${res.headers.location ?? ''}" />`,
                });
                resolve({ statusCode: res.statusCode, xml: `<redirect location="${res.headers.location ?? ''}" />`, durationMs, communicationLog });
                return;
            }
            let data = '';
            res.on('data', (c) => (data += c));
            res.on('end', () => {
                const durationMs = Date.now() - started;
                const communicationLog = (0, provider_communication_log_1.createProviderCommunicationLog)({
                    provider: 'parsian', method, endpoint,
                    soapAction,
                    startedAt: started, durationMs,
                    httpStatus: res.statusCode ?? 0,
                    request: { method, body: redactSecrets(body) },
                    rawResponse: data,
                });
                resolve({ statusCode: res.statusCode ?? 0, xml: data, durationMs, communicationLog });
            });
        });
        req.on('timeout', () => req.destroy(new Error('TIMEOUT')));
        req.on('error', reject);
        req.write(payload);
        req.end();
    });
}
function resolveNumericOrderId(orderId) {
    if (orderId && /^\d+$/.test(orderId))
        return orderId;
    return String(Date.now());
}
// ---- Steps ----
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
// ---- Error Codes ----
const RESULT_MESSAGES = {
    '0': 'عملیات موفق بود.',
    '1': 'پارامترهای ارسالی نامعتبر است.',
    '2': 'پارامترهای ارسالی ناقص است.',
    '3': 'LoginAccount نامعتبر است.',
    '4': 'Amount نامعتبر است.',
    '5': 'OrderId نامعتبر است.',
    '6': 'CallBackUrl نامعتبر است.',
    '7': 'تراکنش یافت نشد.',
    '8': 'تراکنش قبلاً تأیید شده است.',
    '9': 'تراکنش قبلاً برگشت خورده است.',
    '10': 'مبلغ تراکنش نامعتبر است.',
    '11': 'خطای داخلی سیستم.',
    '12': 'خطا در ارتباط با سیستم بانکی.',
    '13': 'تراکنش منقضی شده است.',
    '14': 'آدرس IP نامعتبر است.',
    '15': 'ترمینال غیرفعال است.',
    '16': 'دسترسی غیرمجاز.',
    '17': 'خطای سیستمی.',
};
function decodeResult(code) {
    return RESULT_MESSAGES[String(code).trim()] ?? `کد خطای نامشخص: ${code}`;
}
// ---- Service ----
class ParsianService {
    providerCode = 'parsian';
    supportedOperations = [
        'connection_test', 'purchase', 'verify', 'refund', 'inquiry', 'health_check',
    ];
    resolveCredentials(encrypted, fallback) {
        const decrypted = encrypted ? ((0, crypto_1.decryptJSON)(encrypted) ?? {}) : {};
        return {
            pin: String(decrypted.pin ?? fallback['pin'] ?? ''),
            environment: (decrypted.environment ?? fallback['environment'] ?? 'production'),
        };
    }
    ep(env) {
        return env === 'sandbox' ? ENDPOINTS.sandbox : ENDPOINTS.production;
    }
    async connectionTest(ctx, timeoutMs = 30000) {
        const steps = buildSteps();
        markRunning(steps, 'prepare');
        markDone(steps, 'prepare');
        markRunning(steps, 'validate');
        markDone(steps, 'validate');
        markRunning(steps, 'connect');
        try {
            const creds = ctx.credentials;
            const soapBody = `
        <LoginAccount>${esc(creds.pin)}</LoginAccount>
        <Amount>1000</Amount>
        <OrderId>${resolveNumericOrderId()}</OrderId>
        <CallBackUrl>https://example.com/callback</CallBackUrl>
        <AdditionalData>connection test</AdditionalData>`;
            markDone(steps, 'connect');
            markRunning(steps, 'call');
            const res = await soapCall(SALE_NAMESPACE, this.ep(ctx.environment).sale, 'SalePaymentRequest', soapBody, timeoutMs);
            markDone(steps, 'call');
            markDone(steps, 'wait');
            markRunning(steps, 'receive');
            const status = extractTag(res.xml, 'Status') ?? '';
            markDone(steps, 'receive');
            markRunning(steps, 'parse');
            markDone(steps, 'parse');
            markDone(steps, 'finish');
            const reachable = res.statusCode === 200 && res.xml.includes('soapenv:Body');
            return {
                result: {
                    status: reachable ? 'success' : 'failed',
                    httpStatus: res.statusCode,
                    providerStatusCode: status,
                    providerMessage: reachable ? 'کانال ارتباطی در دسترس است.' : decodeResult(status),
                    responseTimeMs: res.durationMs,
                    durationMs: res.durationMs,
                    rawResponse: redactSecrets(res.xml),
                    formattedResponse: { status, communicationLog: res.communicationLog },
                    metadata: { communicationLog: res.communicationLog },
                },
                steps,
            };
        }
        catch (err) {
            markError(steps, 'call', err.message);
            markDone(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در برقراری ارتباط با Parsian.', rawResponse: err.message }, steps };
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
            const orderId = resolveNumericOrderId(params.orderId);
            const soapBody = `
        <LoginAccount>${esc(creds.pin)}</LoginAccount>
        <Amount>${esc(Math.round(params.amount))}</Amount>
        <OrderId>${esc(orderId)}</OrderId>
        <CallBackUrl>${esc(params.callbackUrl ?? 'https://example.com/callback')}</CallBackUrl>
        <AdditionalData>${esc(params.description ?? '')}</AdditionalData>`;
            const res = await soapCall(SALE_NAMESPACE, this.ep(ctx.environment).sale, 'SalePaymentRequest', soapBody, params.timeoutMs ?? 30000);
            markDone(steps, 'call');
            markDone(steps, 'wait');
            markRunning(steps, 'receive');
            const status = extractTag(res.xml, 'Status') ?? '';
            const token = extractTag(res.xml, 'Token') ?? '';
            markDone(steps, 'receive');
            markRunning(steps, 'parse');
            markDone(steps, 'parse');
            markDone(steps, 'finish');
            const success = status === '0' && !!token;
            return {
                result: {
                    status: success ? 'success' : 'failed',
                    httpStatus: res.statusCode,
                    providerStatusCode: status,
                    providerMessage: success ? 'درخواست پرداخت با موفقیت ایجاد شد.' : decodeResult(status),
                    token: success ? token : undefined,
                    transactionKey: orderId,
                    responseTimeMs: res.durationMs,
                    durationMs: res.durationMs,
                    rawResponse: redactSecrets(res.xml),
                    formattedResponse: { status, token, communicationLog: res.communicationLog },
                    metadata: { communicationLog: res.communicationLog },
                },
                steps,
            };
        }
        catch (err) {
            markError(steps, 'call', err.message);
            markDone(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در ایجاد درخواست پرداخت.', rawResponse: err.message }, steps };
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
            const soapBody = `
        <LoginAccount>${esc(creds.pin)}</LoginAccount>
        <Token>${esc(params.authority)}</Token>`;
            const res = await soapCall(CONFIRM_NAMESPACE, this.ep(ctx.environment).confirm, 'ConfirmPayment', soapBody, params.timeoutMs ?? 30000);
            markDone(steps, 'call');
            markDone(steps, 'wait');
            markRunning(steps, 'receive');
            const status = extractTag(res.xml, 'Status') ?? '';
            const rrn = extractTag(res.xml, 'RRN') ?? '';
            markDone(steps, 'receive');
            markRunning(steps, 'parse');
            markDone(steps, 'parse');
            markDone(steps, 'finish');
            const success = status === '0';
            return {
                result: {
                    status: success ? 'success' : 'failed',
                    httpStatus: res.statusCode,
                    providerStatusCode: status,
                    providerMessage: success ? 'تراکنش با موفقیت تأیید شد.' : decodeResult(status),
                    rrn: success ? rrn : undefined,
                    referenceNumber: params.authority,
                    responseTimeMs: res.durationMs,
                    durationMs: res.durationMs,
                    rawResponse: redactSecrets(res.xml),
                    formattedResponse: { status, rrn, communicationLog: res.communicationLog },
                    metadata: { communicationLog: res.communicationLog },
                },
                steps,
            };
        }
        catch (err) {
            markError(steps, 'call', err.message);
            markDone(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در تأیید تراکنش.', rawResponse: err.message }, steps };
        }
    }
    async refund(ctx, params) {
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
            const soapBody = `
        <LoginAccount>${esc(creds.pin)}</LoginAccount>
        <Token>${esc(params.referenceNumber)}</Token>`;
            const res = await soapCall(REVERSE_NAMESPACE, this.ep(ctx.environment).reverse, 'ReversalRequest', soapBody, params.timeoutMs ?? 30000);
            markDone(steps, 'call');
            markDone(steps, 'wait');
            markRunning(steps, 'receive');
            const status = extractTag(res.xml, 'Status') ?? '';
            markDone(steps, 'receive');
            markRunning(steps, 'parse');
            markDone(steps, 'parse');
            markDone(steps, 'finish');
            const success = status === '0';
            return {
                result: {
                    status: success ? 'success' : 'failed',
                    httpStatus: res.statusCode,
                    providerStatusCode: status,
                    providerMessage: success ? 'تراکنش با موفقیت برگشت داده شد.' : decodeResult(status),
                    referenceNumber: params.referenceNumber,
                    responseTimeMs: res.durationMs,
                    durationMs: res.durationMs,
                    rawResponse: redactSecrets(res.xml),
                    formattedResponse: { status, communicationLog: res.communicationLog },
                    metadata: { communicationLog: res.communicationLog },
                },
                steps,
            };
        }
        catch (err) {
            markError(steps, 'call', err.message);
            markDone(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در برگشت تراکنش.', rawResponse: err.message }, steps };
        }
    }
    async inquiry(ctx, params) {
        return this.verify(ctx, { authority: params.referenceNumber ?? params.transactionId ?? '', timeoutMs: params.timeoutMs });
    }
    async healthCheck(ctx, timeoutMs = 30000) {
        return this.connectionTest(ctx, timeoutMs);
    }
}
exports.ParsianService = ParsianService;
exports.parsianService = new ParsianService();
