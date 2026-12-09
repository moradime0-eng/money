"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.zarinpalService = exports.ZarinpalService = void 0;
const crypto_1 = require("../../../platform/security/crypto");
const generic_rest_provider_1 = require("./generic-rest-provider");
class ZarinpalService extends generic_rest_provider_1.GenericRestProviderService {
    providerCode = 'zarinpal';
    supportedOperations = ['connection_test', 'purchase', 'verify', 'refund', 'inquiry', 'health_check'];
    endpoints = { production: 'https://api.zarinpal.com/pg/v4/payment/request.json', sandbox: 'https://sandbox.zarinpal.com/pg/v4/payment/request.json' };
    resolveCredentials(encrypted, fallback) {
        const decrypted = encrypted ? ((0, crypto_1.decryptJSON)(encrypted) ?? {}) : {};
        return { merchantId: String(decrypted.merchantId ?? fallback['merchantId'] ?? ''), apiKey: String(decrypted.apiKey ?? fallback['apiKey'] ?? ''), ...fallback, ...decrypted };
    }
    authHeaders(creds) { return { 'Authorization': `Bearer ${creds.apiKey}` }; }
    async purchase(ctx, params) {
        const steps = (0, generic_rest_provider_1.buildSteps)();
        (0, generic_rest_provider_1.markRunning)(steps, 'prepare');
        (0, generic_rest_provider_1.markDone)(steps, 'prepare');
        (0, generic_rest_provider_1.markRunning)(steps, 'validate');
        (0, generic_rest_provider_1.markDone)(steps, 'validate');
        (0, generic_rest_provider_1.markRunning)(steps, 'connect');
        (0, generic_rest_provider_1.markDone)(steps, 'connect');
        (0, generic_rest_provider_1.markRunning)(steps, 'call');
        try {
            const creds = ctx.credentials;
            const url = ctx.environment === 'sandbox' ? this.endpoints.sandbox : this.endpoints.production;
            const body = { merchant_id: creds.merchantId, amount: Math.round(params.amount), callback_url: params.callbackUrl ?? 'https://example.com/callback', description: params.description ?? 'پرداخت' };
            const res = await (0, generic_rest_provider_1.restCall)(url, 'POST', body, this.authHeaders(ctx.credentials), params.timeoutMs ?? 30000);
            (0, generic_rest_provider_1.markDone)(steps, 'call');
            (0, generic_rest_provider_1.markDone)(steps, 'wait');
            (0, generic_rest_provider_1.markRunning)(steps, 'receive');
            const json = JSON.parse(res.body);
            (0, generic_rest_provider_1.markDone)(steps, 'receive');
            (0, generic_rest_provider_1.markRunning)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            const success = json.data?.code === 100;
            return {
                result: {
                    status: success ? 'success' : 'failed',
                    httpStatus: res.statusCode,
                    providerStatusCode: String(json.data?.code ?? json.errors?.code ?? ''),
                    providerMessage: success ? 'درخواست پرداخت با موفقیت ایجاد شد.' : (json.errors?.message ?? 'خطا'),
                    token: json.data?.authority,
                    transactionKey: params.orderId,
                    responseTimeMs: res.durationMs,
                    durationMs: res.durationMs,
                    rawResponse: res.body,
                },
                steps,
            };
        }
        catch (err) {
            (0, generic_rest_provider_1.markError)(steps, 'call', err.message);
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در ایجاد درخواست پرداخت ZarinPal.', rawResponse: err.message }, steps };
        }
    }
    async verify(ctx, params) {
        const steps = (0, generic_rest_provider_1.buildSteps)();
        (0, generic_rest_provider_1.markRunning)(steps, 'prepare');
        (0, generic_rest_provider_1.markDone)(steps, 'prepare');
        (0, generic_rest_provider_1.markRunning)(steps, 'validate');
        (0, generic_rest_provider_1.markDone)(steps, 'validate');
        (0, generic_rest_provider_1.markRunning)(steps, 'connect');
        (0, generic_rest_provider_1.markDone)(steps, 'connect');
        (0, generic_rest_provider_1.markRunning)(steps, 'call');
        try {
            const creds = ctx.credentials;
            const url = ctx.environment === 'sandbox' ? 'https://sandbox.zarinpal.com/pg/v4/payment/verify.json' : 'https://api.zarinpal.com/pg/v4/payment/verify.json';
            const body = { merchant_id: creds.merchantId, authority: params.authority, amount: 0 };
            const res = await (0, generic_rest_provider_1.restCall)(url, 'POST', body, this.authHeaders(ctx.credentials), params.timeoutMs ?? 30000);
            (0, generic_rest_provider_1.markDone)(steps, 'call');
            (0, generic_rest_provider_1.markDone)(steps, 'wait');
            (0, generic_rest_provider_1.markRunning)(steps, 'receive');
            const json = JSON.parse(res.body);
            (0, generic_rest_provider_1.markDone)(steps, 'receive');
            (0, generic_rest_provider_1.markRunning)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            const success = json.data?.code === 100;
            return {
                result: {
                    status: success ? 'success' : 'failed',
                    httpStatus: res.statusCode,
                    providerStatusCode: String(json.data?.code ?? ''),
                    providerMessage: success ? 'تراکنش با موفقیت تایید شد.' : (json.errors?.message ?? 'خطا'),
                    referenceNumber: params.authority,
                    rrn: String(json.data?.ref_id ?? ''),
                    responseTimeMs: res.durationMs,
                    durationMs: res.durationMs,
                    rawResponse: res.body,
                },
                steps,
            };
        }
        catch (err) {
            (0, generic_rest_provider_1.markError)(steps, 'call', err.message);
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در تایید تراکنش ZarinPal.', rawResponse: err.message }, steps };
        }
    }
    async inquiry(ctx, params) {
        return this.verify(ctx, { authority: params.referenceNumber ?? params.transactionId ?? '', timeoutMs: params.timeoutMs });
    }
}
exports.ZarinpalService = ZarinpalService;
exports.zarinpalService = new ZarinpalService();
