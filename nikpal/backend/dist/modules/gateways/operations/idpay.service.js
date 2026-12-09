"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.idpayService = exports.IdpayService = void 0;
const generic_rest_provider_1 = require("./generic-rest-provider");
const crypto_1 = require("../../../platform/security/crypto");
class IdpayService extends generic_rest_provider_1.GenericRestProviderService {
    providerCode = 'idpay';
    supportedOperations = ['connection_test', 'purchase', 'verify', 'inquiry', 'health_check'];
    endpoints = { production: 'https://api.idpay.ir/v1.1', sandbox: 'https://api.idpay.ir/v1.1' };
    resolveCredentials(encrypted, fallback) {
        const d = encrypted ? ((0, crypto_1.decryptJSON)(encrypted) ?? {}) : {};
        return { ...fallback, ...d };
    }
    authHeaders(creds) { return { 'X-API-KEY': String(creds.apiKey ?? ''), 'X-SANDBOX': String(creds.sandbox === true || creds.sandbox === 'true' ? '1' : '0') }; }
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
            const res = await (0, generic_rest_provider_1.restCall)(`${this.endpoint(ctx.environment)}/payment`, 'POST', { order_id: params.orderId, amount: params.amount, callback: params.callbackUrl ?? 'https://example.com/callback', desc: params.description ?? '' }, this.authHeaders(ctx.credentials), params.timeoutMs ?? 30000);
            (0, generic_rest_provider_1.markDone)(steps, 'call');
            (0, generic_rest_provider_1.markDone)(steps, 'wait');
            (0, generic_rest_provider_1.markRunning)(steps, 'receive');
            (0, generic_rest_provider_1.markDone)(steps, 'receive');
            (0, generic_rest_provider_1.markRunning)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            const json = JSON.parse(res.body);
            return { result: { status: json.id ? 'success' : 'failed', httpStatus: res.statusCode, providerMessage: json.id ? 'درخواست پرداخت ایجاد شد.' : (json.error_message ?? 'خطا'), token: json.id, responseTimeMs: res.durationMs, durationMs: res.durationMs, rawResponse: res.body }, steps };
        }
        catch (err) {
            (0, generic_rest_provider_1.markError)(steps, 'call', err.message);
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در ایجاد درخواست پرداخت IDPay.', rawResponse: err.message }, steps };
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
            const res = await (0, generic_rest_provider_1.restCall)(`${this.endpoint(ctx.environment)}/payment/verify`, 'POST', { id: params.authority, order_id: '' }, this.authHeaders(ctx.credentials), params.timeoutMs ?? 30000);
            (0, generic_rest_provider_1.markDone)(steps, 'call');
            (0, generic_rest_provider_1.markDone)(steps, 'wait');
            (0, generic_rest_provider_1.markRunning)(steps, 'receive');
            (0, generic_rest_provider_1.markDone)(steps, 'receive');
            (0, generic_rest_provider_1.markRunning)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            const json = JSON.parse(res.body);
            return { result: { status: json.status === 100 ? 'success' : 'failed', httpStatus: res.statusCode, providerMessage: json.status === 100 ? 'تراکنش تایید شد.' : (json.error_message ?? 'خطا'), referenceNumber: params.authority, rrn: String(json.track_id ?? ''), responseTimeMs: res.durationMs, durationMs: res.durationMs, rawResponse: res.body }, steps };
        }
        catch (err) {
            (0, generic_rest_provider_1.markError)(steps, 'call', err.message);
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در تایید تراکنش IDPay.', rawResponse: err.message }, steps };
        }
    }
    async inquiry(ctx, params) {
        return this.verify(ctx, { authority: params.referenceNumber ?? params.transactionId ?? '', timeoutMs: params.timeoutMs });
    }
}
exports.IdpayService = IdpayService;
exports.idpayService = new IdpayService();
