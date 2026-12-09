"use strict";
// ============================================================================
// ZARINPAL — REST API v4 Driver
//
// Request:
//   POST https://api.zarinpal.com/pg/v4/payment/request.json
//
// Payment page:
//   https://www.zarinpal.com/pg/StartPay/<AUTHORITY>
//
// Verify:
//   POST https://api.zarinpal.com/pg/v4/payment/verify.json
//
// Flow:
//   1. POST request with merchant_id, amount, callback_url, description
//   2. Receive data.code=100 and data.authority
//   3. Redirect customer to StartPay/<authority>
//   4. ZarinPal redirects customer back with Authority + Status
//   5. Verify using merchant_id + amount + authority
//
// Verify codes:
//   100 = successful / first verification
//   101 = successful / already verified
// ============================================================================
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ZarinPalDriver = void 0;
const https_1 = __importDefault(require("https"));
const http_1 = __importDefault(require("http"));
const url_1 = require("url");
const logger_1 = require("../../../platform/logging/logger");
// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------
const ZARINPAL_REQUEST_ENDPOINT = 'https://api.zarinpal.com/pg/v4/payment/request.json';
const ZARINPAL_VERIFY_ENDPOINT = 'https://api.zarinpal.com/pg/v4/payment/verify.json';
const ZARINPAL_PAYMENT_PAGE = 'https://www.zarinpal.com/pg/StartPay';
const ZARINPAL_SANDBOX_REQUEST_ENDPOINT = 'https://sandbox.zarinpal.com/pg/v4/payment/request.json';
const ZARINPAL_SANDBOX_VERIFY_ENDPOINT = 'https://sandbox.zarinpal.com/pg/v4/payment/verify.json';
const ZARINPAL_SANDBOX_PAYMENT_PAGE = 'https://sandbox.zarinpal.com/pg/StartPay';
const ZARINPAL_TIMEOUT_MS = 30000;
function postJson(endpoint, payload, timeoutMs = ZARINPAL_TIMEOUT_MS) {
    const started = Date.now();
    const url = new url_1.URL(endpoint);
    const body = JSON.stringify(payload);
    const lib = url.protocol === 'https:' ? https_1.default : http_1.default;
    return new Promise((resolve, reject) => {
        const req = lib.request({
            method: 'POST',
            hostname: url.hostname,
            port: url.port ||
                (url.protocol === 'https:' ? 443 : 80),
            path: `${url.pathname}${url.search}`,
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json; charset=utf-8',
                'Content-Length': Buffer.byteLength(body),
                'User-Agent': 'NikPal/1.0',
            },
            timeout: timeoutMs,
        }, (res) => {
            const contentType = String(res.headers['content-type'] ?? '');
            let responseBody = '';
            res.setEncoding('utf8');
            res.on('data', (chunk) => {
                responseBody += chunk;
            });
            res.on('end', () => {
                const durationMs = Date.now() - started;
                let data = null;
                try {
                    data = responseBody
                        ? JSON.parse(responseBody)
                        : null;
                }
                catch {
                    data = null;
                }
                resolve({
                    statusCode: res.statusCode ?? 0,
                    contentType,
                    body: responseBody,
                    data,
                    durationMs,
                });
            });
        });
        req.on('timeout', () => {
            req.destroy(new Error('TIMEOUT'));
        });
        req.on('error', reject);
        req.write(body);
        req.end();
    });
}
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function safeString(value) {
    if (value === undefined || value === null) {
        return '';
    }
    return String(value).trim();
}
function truncate(value, max = 1200) {
    let text;
    if (typeof value === 'string') {
        text = value;
    }
    else {
        try {
            text = JSON.stringify(value);
        }
        catch {
            text = String(value);
        }
    }
    return text.length > max
        ? `${text.substring(0, max)}...`
        : text;
}
function getErrorDescription(data, fallback = 'خطای نامشخص از زرین‌پال.') {
    return (safeString(data?.errors?.message) ||
        safeString(data?.message) ||
        fallback);
}
// ---------------------------------------------------------------------------
// Driver
// ---------------------------------------------------------------------------
class ZarinPalDriver {
    config;
    requestEndpoint;
    verifyEndpoint;
    paymentPage;
    constructor(config) {
        this.config = config;
        const environment = config.environment ?? 'production';
        if (environment === 'sandbox') {
            this.requestEndpoint =
                ZARINPAL_SANDBOX_REQUEST_ENDPOINT;
            this.verifyEndpoint =
                ZARINPAL_SANDBOX_VERIFY_ENDPOINT;
            this.paymentPage =
                ZARINPAL_SANDBOX_PAYMENT_PAGE;
        }
        else {
            this.requestEndpoint =
                ZARINPAL_REQUEST_ENDPOINT;
            this.verifyEndpoint =
                ZARINPAL_VERIFY_ENDPOINT;
            this.paymentPage =
                ZARINPAL_PAYMENT_PAGE;
        }
        const maskedMerchantId = config.merchantId
            ? `${config.merchantId.substring(0, 4)}****`
            : '(empty)';
        console.log(`[ZARINPAL_DRIVER] Constructed: MerchantId=${maskedMerchantId}, env=${environment}`);
    }
    // -------------------------------------------------------------------------
    // Create payment
    // -------------------------------------------------------------------------
    async createPayment(input) {
        if (!this.config.merchantId?.trim()) {
            return {
                success: false,
                paymentUrl: '',
                message: 'Merchant ID زرین‌پال تنظیم نشده است.',
            };
        }
        if (!Number.isFinite(input.amount) ||
            input.amount <= 0) {
            return {
                success: false,
                paymentUrl: '',
                message: 'مبلغ پرداخت نامعتبر است.',
            };
        }
        if (!input.callbackUrl?.trim()) {
            return {
                success: false,
                paymentUrl: '',
                message: 'Callback URL الزامی است.',
            };
        }
        const amount = Math.round(input.amount);
        const description = safeString(input.description) ||
            'پرداخت از طریق NikPal';
        const payload = {
            merchant_id: this.config.merchantId.trim(),
            amount,
            callback_url: input.callbackUrl.trim(),
            description,
            ...(input.orderId
                ? {
                    metadata: {
                        order_id: safeString(input.orderId),
                    },
                }
                : {}),
        };
        const maskedMerchantId = this.config.merchantId
            ? `${this.config.merchantId.substring(0, 4)}****`
            : '(empty)';
        console.log(`[ZARINPAL] Request: MerchantId=${maskedMerchantId}, Amount=${amount}, OrderId=${input.orderId ?? ''}`);
        logger_1.paymentsLog.info('[ZARINPAL] Payment request', {
            endpoint: this.requestEndpoint,
            merchantId: maskedMerchantId,
            amount,
            orderId: input.orderId,
            callbackUrl: input.callbackUrl,
            description,
        });
        try {
            const response = await postJson(this.requestEndpoint, payload);
            console.log(`[ZARINPAL] Request response: status=${response.statusCode}, contentType=${response.contentType}, durationMs=${response.durationMs}`);
            console.log(`[ZARINPAL] Request response body: ${truncate(response.data ?? response.body, 1200)}`);
            logger_1.paymentsLog.info('[ZARINPAL] Payment request response', {
                statusCode: response.statusCode,
                contentType: response.contentType,
                durationMs: response.durationMs,
                body: truncate(response.data ?? response.body, 1200),
            });
            if (!response.data ||
                typeof response.data !== 'object') {
                return {
                    success: false,
                    paymentUrl: '',
                    message: 'خطای زرین‌پال: پاسخ JSON معتبر دریافت نشد.',
                    details: {
                        statusCode: response.statusCode,
                        contentType: response.contentType,
                        rawResponse: response.body.substring(0, 1200),
                    },
                };
            }
            const data = response.data;
            const code = Number(data?.data?.code);
            const authority = safeString(data?.data?.authority);
            // ZarinPal:
            // 100 = request successfully created
            if (code !== 100 || !authority) {
                const errorCode = safeString(data?.errors?.code) ||
                    safeString(data?.data?.code) ||
                    'unknown';
                const errorDescription = getErrorDescription(data, `ایجاد درخواست پرداخت ناموفق بود (کد ${errorCode}).`);
                logger_1.paymentsLog.warn('[ZARINPAL] Payment request failed', {
                    statusCode: response.statusCode,
                    code,
                    errorCode,
                    errorDescription,
                    response: data,
                });
                return {
                    success: false,
                    paymentUrl: '',
                    message: `خطای زرین‌پال (کد ${errorCode}): ${errorDescription}`,
                    details: {
                        statusCode: response.statusCode,
                        errorCode,
                        errorMessage: errorDescription,
                        response: data,
                    },
                };
            }
            const paymentUrl = `${this.paymentPage}/${encodeURIComponent(authority)}`;
            console.log(`[ZARINPAL] Authority received: ${authority.substring(0, 8)}***`);
            console.log(`[ZARINPAL] Payment URL: ${paymentUrl}`);
            logger_1.paymentsLog.info('[ZARINPAL] Authority received', {
                authority: `${authority.substring(0, 8)}***`,
                paymentUrl,
            });
            return {
                success: true,
                paymentUrl,
                token: authority,
                message: 'درخواست پرداخت زرین‌پال با موفقیت ایجاد شد.',
                details: data.data,
            };
        }
        catch (err) {
            const errMsg = err instanceof Error
                ? err.message
                : String(err);
            console.log(`[ZARINPAL] Request exception: ${errMsg}`);
            logger_1.paymentsLog.error('[ZARINPAL] Request exception', {
                error: errMsg,
            });
            return {
                success: false,
                paymentUrl: '',
                message: `خطای ارتباط با زرین‌پال: ${errMsg}`,
            };
        }
    }
    // -------------------------------------------------------------------------
    // Verify payment
    // -------------------------------------------------------------------------
    async verifyPayment(input) {
        const authority = safeString(input.authority);
        console.log(`[ZARINPAL] Verify request: Authority=${authority ? `${authority.substring(0, 8)}***` : 'EMPTY'}`);
        logger_1.paymentsLog.info('[ZARINPAL] Verify request', {
            endpoint: this.verifyEndpoint,
            authority: authority
                ? `${authority.substring(0, 8)}***`
                : '',
            amount: input.amount,
        });
        if (!authority) {
            return {
                success: false,
                message: 'Authority برای تأیید تراکنش زرین‌پال الزامی است.',
            };
        }
        if (!this.config.merchantId?.trim()) {
            return {
                success: false,
                message: 'Merchant ID زرین‌پال تنظیم نشده است.',
            };
        }
        if (!Number.isFinite(input.amount) ||
            input.amount <= 0) {
            return {
                success: false,
                message: 'مبلغ پرداخت برای Verify نامعتبر است.',
            };
        }
        const amount = Math.round(input.amount);
        const payload = {
            merchant_id: this.config.merchantId.trim(),
            amount,
            authority,
        };
        try {
            const response = await postJson(this.verifyEndpoint, payload);
            console.log(`[ZARINPAL] Verify response: status=${response.statusCode}, contentType=${response.contentType}, durationMs=${response.durationMs}`);
            console.log(`[ZARINPAL] Verify response body: ${truncate(response.data ?? response.body, 1500)}`);
            logger_1.paymentsLog.info('[ZARINPAL] Verify response', {
                statusCode: response.statusCode,
                contentType: response.contentType,
                durationMs: response.durationMs,
                body: truncate(response.data ?? response.body, 1500),
            });
            if (!response.data ||
                typeof response.data !== 'object') {
                return {
                    success: false,
                    message: 'خطای زرین‌پال: پاسخ JSON معتبر از Verify دریافت نشد.',
                    rawResponse: response.body.substring(0, 1500),
                };
            }
            const data = response.data;
            const code = Number(data?.data?.code);
            const refId = data?.data?.ref_id !== undefined &&
                data?.data?.ref_id !== null
                ? String(data.data.ref_id)
                : undefined;
            const message = safeString(data?.data?.message) ||
                safeString(data?.errors?.message) ||
                'پاسخ Verify زرین‌پال دریافت شد.';
            // ---------------------------------------------------------------
            // 100 = successful first verification
            // 101 = already verified
            // ---------------------------------------------------------------
            if (code === 100 || code === 101) {
                console.log(`[ZARINPAL] Verify success: code=${code}, RefId=${refId ?? ''}`);
                logger_1.paymentsLog.info('[ZARINPAL] Verify successful', {
                    code,
                    refId,
                });
                return {
                    success: true,
                    referenceNumber: refId,
                    gatewayTrackingCode: refId ?? authority,
                    providerCode: String(code),
                    statusCode: String(code),
                    rawResponse: JSON.stringify(data).substring(0, 2000),
                    message: code === 100
                        ? 'تراکنش زرین‌پال با موفقیت تأیید شد.'
                        : 'تراکنش زرین‌پال قبلاً تأیید شده است.',
                    details: data.data,
                };
            }
            const errorCode = safeString(data?.errors?.code) ||
                safeString(data?.data?.code) ||
                'unknown';
            const errorDescription = message ||
                `تأیید تراکنش ناموفق بود (کد ${errorCode}).`;
            logger_1.paymentsLog.warn('[ZARINPAL] Verify failed', {
                code,
                errorCode,
                errorDescription,
                response: data,
            });
            return {
                success: false,
                providerCode: errorCode,
                statusCode: errorCode,
                rawResponse: JSON.stringify(data).substring(0, 2000),
                message: `خطای تأیید زرین‌پال (کد ${errorCode}): ${errorDescription}`,
                details: data.data ?? data.errors,
            };
        }
        catch (err) {
            const errMsg = err instanceof Error
                ? err.message
                : String(err);
            console.log(`[ZARINPAL] Verify exception: ${errMsg}`);
            logger_1.paymentsLog.error('[ZARINPAL] Verify exception', {
                error: errMsg,
                authority: authority.substring(0, 8) + '***',
            });
            return {
                success: false,
                message: `خطای ارتباط با زرین‌پال هنگام Verify: ${errMsg}`,
            };
        }
    }
}
exports.ZarinPalDriver = ZarinPalDriver;
