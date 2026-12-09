"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sepService = exports.SepService = void 0;
const generic_rest_provider_1 = require("./generic-rest-provider");
const crypto_1 = require("../../../platform/security/crypto");
class SepService extends generic_rest_provider_1.GenericRestProviderService {
    providerCode = 'sep';
    supportedOperations = ['connection_test', 'purchase', 'verify', 'reverse', 'inquiry', 'health_check'];
    endpoints = { production: 'https://sep.shaparak.ir/OnlinePG/OnlinePG', sandbox: 'https://sep.shaparak.ir/OnlinePG/OnlinePG' };
    resolveCredentials(encrypted, fallback) {
        const d = encrypted ? ((0, crypto_1.decryptJSON)(encrypted) ?? {}) : {};
        return { ...fallback, ...d };
    }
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
            const res = await (0, generic_rest_provider_1.restCall)(this.endpoint(ctx.environment), 'POST', { TerminalId: creds.terminalId, Amount: params.amount, OrderId: params.orderId, CallbackUrl: params.callbackUrl ?? 'https://example.com/callback' }, {}, params.timeoutMs ?? 30000);
            (0, generic_rest_provider_1.markDone)(steps, 'call');
            (0, generic_rest_provider_1.markDone)(steps, 'wait');
            (0, generic_rest_provider_1.markRunning)(steps, 'receive');
            (0, generic_rest_provider_1.markDone)(steps, 'receive');
            (0, generic_rest_provider_1.markRunning)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            const json = JSON.parse(res.body);
            return { result: { status: json.Token ? 'success' : 'failed', httpStatus: res.statusCode, providerMessage: json.Token ? 'درخواست پرداخت ایجاد شد.' : 'خطا', token: json.Token, responseTimeMs: res.durationMs, durationMs: res.durationMs, rawResponse: res.body }, steps };
        }
        catch (err) {
            (0, generic_rest_provider_1.markError)(steps, 'call', err.message);
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در ایجاد درخواست پرداخت SEP.', rawResponse: err.message }, steps };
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
            const res = await (0, generic_rest_provider_1.restCall)(this.endpoint(ctx.environment), 'POST', { RefNum: params.authority }, {}, params.timeoutMs ?? 30000);
            (0, generic_rest_provider_1.markDone)(steps, 'call');
            (0, generic_rest_provider_1.markDone)(steps, 'wait');
            (0, generic_rest_provider_1.markRunning)(steps, 'receive');
            (0, generic_rest_provider_1.markDone)(steps, 'receive');
            (0, generic_rest_provider_1.markRunning)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            const json = JSON.parse(res.body);
            return { result: { status: json.ResultCode === 0 ? 'success' : 'failed', httpStatus: res.statusCode, providerMessage: json.ResultCode === 0 ? 'تراکنش تایید شد.' : `خطا: ${json.ResultCode}`, referenceNumber: params.authority, responseTimeMs: res.durationMs, durationMs: res.durationMs, rawResponse: res.body }, steps };
        }
        catch (err) {
            (0, generic_rest_provider_1.markError)(steps, 'call', err.message);
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در تایید تراکنش SEP.', rawResponse: err.message }, steps };
        }
    }
    async inquiry(ctx, params) {
        return this.verify(ctx, { authority: params.referenceNumber ?? params.transactionId ?? '', timeoutMs: params.timeoutMs });
    }
}
exports.SepService = SepService;
exports.sepService = new SepService();
