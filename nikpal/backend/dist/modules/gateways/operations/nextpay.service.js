"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.nextpayService = exports.NextpayService = void 0;
const generic_rest_provider_1 = require("./generic-rest-provider");
const crypto_1 = require("../../../platform/security/crypto");
class NextpayService extends generic_rest_provider_1.GenericRestProviderService {
    providerCode = 'nextpay';
    supportedOperations = ['connection_test', 'purchase', 'verify', 'inquiry', 'health_check'];
    endpoints = { production: 'https://nextpay.org/nx', sandbox: 'https://nextpay.org/nx' };
    resolveCredentials(encrypted, fallback) {
        const d = encrypted ? ((0, crypto_1.decryptJSON)(encrypted) ?? {}) : {};
        return { ...fallback, ...d };
    }
    authHeaders(creds) { return { 'X-API-KEY': String(creds.apiKey ?? '') }; }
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
            const res = await (0, generic_rest_provider_1.restCall)(`${this.endpoint(ctx.environment)}/gateway`, 'POST', { api_key: creds.apiKey, amount: params.amount, order_id: params.orderId, callback_uri: params.callbackUrl ?? 'https://example.com/callback' }, this.authHeaders(ctx.credentials), params.timeoutMs ?? 30000);
            (0, generic_rest_provider_1.markDone)(steps, 'call');
            (0, generic_rest_provider_1.markDone)(steps, 'wait');
            (0, generic_rest_provider_1.markRunning)(steps, 'receive');
            (0, generic_rest_provider_1.markDone)(steps, 'receive');
            (0, generic_rest_provider_1.markRunning)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            const json = JSON.parse(res.body);
            return { result: { status: json.trans_id ? 'success' : 'failed', httpStatus: res.statusCode, providerMessage: json.trans_id ? 'درخواست پرداخت ایجاد شد.' : 'خطا', token: json.trans_id, responseTimeMs: res.durationMs, durationMs: res.durationMs, rawResponse: res.body }, steps };
        }
        catch (err) {
            (0, generic_rest_provider_1.markError)(steps, 'call', err.message);
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در ایجاد درخواست پرداخت NextPay.', rawResponse: err.message }, steps };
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
            const res = await (0, generic_rest_provider_1.restCall)(`${this.endpoint(ctx.environment)}/verify`, 'POST', { api_key: creds.apiKey, trans_id: params.authority }, this.authHeaders(ctx.credentials), params.timeoutMs ?? 30000);
            (0, generic_rest_provider_1.markDone)(steps, 'call');
            (0, generic_rest_provider_1.markDone)(steps, 'wait');
            (0, generic_rest_provider_1.markRunning)(steps, 'receive');
            (0, generic_rest_provider_1.markDone)(steps, 'receive');
            (0, generic_rest_provider_1.markRunning)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            const json = JSON.parse(res.body);
            return { result: { status: json.code === 0 ? 'success' : 'failed', httpStatus: res.statusCode, providerMessage: json.code === 0 ? 'تراکنش تایید شد.' : 'خطا', referenceNumber: params.authority, responseTimeMs: res.durationMs, durationMs: res.durationMs, rawResponse: res.body }, steps };
        }
        catch (err) {
            (0, generic_rest_provider_1.markError)(steps, 'call', err.message);
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در تایید تراکنش NextPay.', rawResponse: err.message }, steps };
        }
    }
    async inquiry(ctx, params) {
        return this.verify(ctx, { authority: params.referenceNumber ?? params.transactionId ?? '', timeoutMs: params.timeoutMs });
    }
}
exports.NextpayService = NextpayService;
exports.nextpayService = new NextpayService();
