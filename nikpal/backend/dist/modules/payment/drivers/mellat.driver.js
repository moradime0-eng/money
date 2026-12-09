"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MellatDriver = void 0;
exports.parseMellatReturn = parseMellatReturn;
const https_1 = __importDefault(require("https"));
const http_1 = __importDefault(require("http"));
const url_1 = require("url");
const logger_1 = require("../../../platform/logging/logger");
const NAMESPACE = 'http://interfaces.core.sw.bps.com/';
const ENDPOINTS = {
    production: 'https://bpm.shaparak.ir/pgwchannel/services/pgw?wsdl',
    sandbox: 'https://bpm.shaparak.ir/pgwchannel/services/pgw?wsdl',
};
function esc(v) {
    return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function soapEnvelope(method, body) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:int="${NAMESPACE}">
  <soapenv:Header/>
  <soapenv:Body>
    <int:${method}>
      ${body}
    </int:${method}>
  </soapenv:Body>
</soapenv:Envelope>`;
}
function redactSoapSecrets(xml) {
    return xml.replace(/(<(?:[^:>]+:)?userPassword>)[\s\S]*?(<\/(?:[^:>]+:)?userPassword>)/gi, '$1[REDACTED]$2');
}
function extractTag(xml, tag) {
    // Match <return>...</return> or <ns:return>...</ns:return> — any namespace prefix
    const re = new RegExp(`<[^>]*\\b${tag}\\b[^>]*>([\\s\\S]*?)</[^>]*\\b${tag}\\b[^>]*>`, 'i');
    const m = xml.match(re);
    return m ? m[1].trim() : null;
}
function soapCall(endpoint, method, body, timeoutMs) {
    const url = new url_1.URL(endpoint);
    const payload = soapEnvelope(method, body);
    const lib = url.protocol === 'https:' ? https_1.default : http_1.default;
    return new Promise((resolve, reject) => {
        const req = lib.request({
            method: 'POST',
            hostname: url.hostname,
            port: url.port || (url.protocol === 'https:' ? 443 : 80),
            path: url.pathname + url.search,
            headers: {
                'Content-Type': 'text/xml; charset=utf-8',
                SOAPAction: `"${NAMESPACE}${method}"`,
                'Content-Length': Buffer.byteLength(payload),
            },
            timeout: timeoutMs,
        }, (res) => {
            let data = '';
            res.on('data', (c) => (data += c));
            res.on('end', () => resolve({ statusCode: res.statusCode ?? 0, xml: data }));
        });
        req.on('timeout', () => req.destroy(new Error('TIMEOUT')));
        req.on('error', reject);
        req.write(payload);
        req.end();
    });
}
function localDate() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}
function localTime() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
/**
 * Returns the server-generated numeric orderId, falling back to a timestamp-based
 * value only if the caller did not provide one (defensive — normally the payment
 * service always supplies a unique orderId from the MongoDB counter).
 */
function resolveNumericOrderId(orderId) {
    if (orderId && /^\d+$/.test(orderId)) {
        return orderId;
    }
    return String(Date.now());
}
/**
 * Parses the raw <return> value from a Mellat SOAP response.
 *
 * Rules:
 * - If the value contains a comma: split into [statusCode, refId].
 * - If the value contains no comma: statusCode = entire value, refId = null.
 *
 * Examples:
 *   "421"          -> { statusCode: "421", refId: null }
 *   "0,123456789"  -> { statusCode: "0",   refId: "123456789" }
 */
function parseMellatReturn(raw) {
    const trimmed = raw.trim();
    if (trimmed.includes(',')) {
        const [statusCode, ...rest] = trimmed.split(',');
        return { statusCode: statusCode || '', refId: rest.join(',') || null };
    }
    return { statusCode: trimmed, refId: null };
}
class MellatDriver {
    config;
    environment;
    constructor(config) {
        this.config = config;
        this.environment = config.environment ?? 'production';
    }
    get endpoint() {
        return ENDPOINTS[this.environment] ?? ENDPOINTS.production;
    }
    async createPayment(input) {
        try {
            // Validate required fields before sending SOAP
            const errors = [];
            if (!this.config.terminalId || !this.config.terminalId.trim()) {
                errors.push('Terminal ID is not configured.');
            }
            if (!this.config.username || !this.config.username.trim()) {
                errors.push('Username is not configured.');
            }
            if (!this.config.password || !this.config.password.trim()) {
                errors.push('Password is not configured.');
            }
            if (!input.amount || input.amount <= 0) {
                errors.push('Amount is invalid.');
            }
            if (!input.callbackUrl || !input.callbackUrl.trim()) {
                errors.push('Callback URL is missing.');
            }
            if (errors.length > 0) {
                const msg = errors.join(' ');
                console.log('=== MELLAT VALIDATION ERROR ===');
                console.log(msg);
                console.log('===============================');
                return { success: false, paymentUrl: '', message: msg, details: { errors } };
            }
            // Use the server-generated numeric orderId (Mellat requires a Long integer)
            const numericOrderId = resolveNumericOrderId(input.orderId);
            const body = `
      <terminalId>${esc(this.config.terminalId)}</terminalId>
      <userName>${esc(this.config.username)}</userName>
      <userPassword>${esc(this.config.password)}</userPassword>
      <orderId>${esc(numericOrderId)}</orderId>
      <amount>${esc(Math.round(input.amount))}</amount>
      <localDate>${esc(localDate())}</localDate>
      <localTime>${esc(localTime())}</localTime>
      <additionalData></additionalData>
      <callBackUrl>${esc(input.callbackUrl)}</callBackUrl>
      <payerId>0</payerId>`;
            console.log('=== MELLAT SOAP REQUEST ===');
            console.log(redactSoapSecrets(soapEnvelope('bpPayRequest', body)));
            console.log('============================');
            const res = await soapCall(this.endpoint, 'bpPayRequest', body, 30000);
            console.log('=== MELLAT SOAP RESPONSE ===');
            console.log(res.xml);
            console.log('=============================');
            const rawTag = extractTag(res.xml, 'return');
            if (rawTag === null) {
                const msg = `<return> tag not found in SOAP response. HTTP status: ${res.statusCode}`;
                console.log('=== MELLAT PARSE ERROR ===');
                console.log(msg);
                console.log('==========================');
                return {
                    success: false,
                    paymentUrl: '',
                    message: `خطای Mellat: ${msg}`,
                    details: {
                        providerCode: 'mellat',
                        statusCode: '',
                        rawResponse: res.xml,
                    },
                };
            }
            const raw = rawTag;
            const parsed = parseMellatReturn(raw);
            const code = parsed.statusCode;
            const refId = parsed.refId;
            console.log('=== MELLAT PARSED RESPONSE ===');
            console.log(`rawReturn: "${raw}"`);
            console.log(`statusCode: "${code}"`);
            console.log(`refId: ${refId === null ? 'null' : `"${refId}"`}`);
            console.log('==============================');
            if (code === '0' && refId) {
                const paymentUrl = `https://bpm.shaparak.ir/pgwchannel/startpay.mellat?RefId=${refId}`;
                return { success: true, paymentUrl, token: refId, message: 'درخواست پرداخت با موفقیت ایجاد شد.' };
            }
            return {
                success: false,
                paymentUrl: '',
                message: `خطای Mellat: ${code}`,
                details: {
                    providerCode: 'mellat',
                    statusCode: code,
                    rawResponse: res.xml,
                },
            };
        }
        catch (err) {
            const errorMsg = err instanceof Error ? err.message : String(err);
            console.log('=== MELLAT NETWORK ERROR ===');
            console.log(errorMsg);
            console.log('============================');
            return {
                success: false,
                paymentUrl: '',
                message: `خطای شبکه Mellat: ${errorMsg}`,
                details: {
                    providerCode: 'mellat',
                    statusCode: '',
                    error: errorMsg,
                },
            };
        }
    }
    async verifyPayment(input) {
        try {
            if (!input.orderId || !/^\d+$/.test(input.orderId)) {
                const message = 'شناسه سفارش عددی ملت برای تایید پرداخت وجود ندارد.';
                logger_1.paymentsLog.error('MELLAT VERIFY BLOCKED: invalid orderId', {
                    operation: 'bpVerifyRequest',
                    endpoint: this.endpoint,
                    orderId: input.orderId ?? null,
                    authority: input.authority,
                    amount: input.amount,
                });
                return {
                    success: false,
                    providerCode: 'mellat',
                    statusCode: 'INVALID_ORDER_ID',
                    rawResponse: '',
                    message,
                    details: {
                        providerCode: 'mellat',
                        statusCode: 'INVALID_ORDER_ID',
                        orderId: input.orderId ?? null,
                    },
                };
            }
            const body = `
      <terminalId>${esc(this.config.terminalId)}</terminalId>
      <userName>${esc(this.config.username)}</userName>
      <userPassword>${esc(this.config.password)}</userPassword>
      <orderId>${esc(input.orderId ?? '')}</orderId>
      <saleOrderId>${esc(input.orderId ?? '')}</saleOrderId>
      <saleReferenceId>${esc(input.authority)}</saleReferenceId>`;
            const requestXml = soapEnvelope('bpVerifyRequest', body);
            logger_1.paymentsLog.info('MELLAT VERIFY REQUEST', {
                operation: 'bpVerifyRequest',
                endpoint: this.endpoint,
                orderId: input.orderId,
                saleReferenceId: input.authority,
                amount: input.amount,
                xml: redactSoapSecrets(requestXml),
            });
            const res = await soapCall(this.endpoint, 'bpVerifyRequest', body, 30000);
            logger_1.paymentsLog.info('MELLAT VERIFY RESPONSE', {
                operation: 'bpVerifyRequest',
                endpoint: this.endpoint,
                orderId: input.orderId,
                httpStatus: res.statusCode,
                xml: redactSoapSecrets(res.xml),
            });
            const rawTag = extractTag(res.xml, 'return');
            if (rawTag === null) {
                const fault = extractTag(res.xml, 'faultstring');
                return {
                    success: false,
                    providerCode: 'mellat',
                    statusCode: '',
                    rawResponse: res.xml,
                    message: fault
                        ? `خطای SOAP ملت: ${fault}`
                        : `<return> not found in verify response. HTTP ${res.statusCode}`,
                    details: {
                        providerCode: 'mellat',
                        statusCode: '',
                        rawResponse: res.xml,
                        endpoint: this.endpoint,
                        operation: 'bpVerifyRequest',
                        orderId: input.orderId,
                    },
                };
            }
            const parsed = parseMellatReturn(rawTag);
            const code = parsed.statusCode;
            if (code === '0') {
                return {
                    success: true,
                    referenceNumber: input.authority,
                    providerCode: 'mellat',
                    statusCode: code,
                    rawResponse: res.xml,
                    message: 'تراکنش تایید شد.',
                    details: { providerCode: 'mellat', statusCode: code, rawResponse: res.xml },
                };
            }
            return {
                success: false,
                providerCode: 'mellat',
                statusCode: code,
                rawResponse: res.xml,
                message: `خطای تایید: ${code}`,
                details: { providerCode: 'mellat', statusCode: code, rawResponse: res.xml },
            };
        }
        catch (err) {
            const errorMsg = err instanceof Error ? err.message : String(err);
            logger_1.paymentsLog.error('MELLAT VERIFY EXCEPTION', {
                operation: 'bpVerifyRequest',
                endpoint: this.endpoint,
                orderId: input.orderId ?? null,
                authority: input.authority,
                error: errorMsg,
            });
            return {
                success: false,
                providerCode: 'mellat',
                statusCode: 'TIMEOUT',
                rawResponse: errorMsg,
                message: `خطای شبکه در تایید: ${errorMsg}`,
                details: { providerCode: 'mellat', statusCode: 'TIMEOUT', rawResponse: errorMsg },
            };
        }
    }
}
exports.MellatDriver = MellatDriver;
