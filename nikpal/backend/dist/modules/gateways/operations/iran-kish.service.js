"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.iranKishService = exports.IranKishService = void 0;
const generic_rest_provider_1 = require("./generic-rest-provider");
const crypto_1 = require("../../../platform/security/crypto");
class IranKishService extends generic_rest_provider_1.GenericRestProviderService {
    providerCode = 'iran_kish';
    supportedOperations = ['connection_test', 'purchase', 'verify', 'reverse', 'inquiry', 'health_check'];
    endpoints = { production: 'https://ikc.shaparak.ir', sandbox: 'https://ikc.shaparak.ir' };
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
            const res = await (0, generic_rest_provider_1.restCall)(`${this.endpoint(ctx.environment)}/api/payment/request`, 'POST', { terminalId: creds.terminalId, acceptorId: creds.acceptorId, amount: params.amount, orderId: params.orderId, callbackUrl: params.callbackUrl ?? 'https://example.com/callback' }, {}, params.timeoutMs ?? 30000);
            (0, generic_rest_provider_1.markDone)(steps, 'call');
            (0, generic_rest_provider_1.markDone)(steps, 'wait');
            (0, generic_rest_provider_1.markRunning)(steps, 'receive');
            (0, generic_rest_provider_1.markDone)(steps, 'receive');
            (0, generic_rest_provider_1.markRunning)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            const json = JSON.parse(res.body);
            return { result: { status: json.token ? 'success' : 'failed', httpStatus: res.statusCode, providerMessage: json.token ? 'درخواست پرداخت ایجاد شد.' : 'خطا', token: json.token, responseTimeMs: res.durationMs, durationMs: res.durationMs, rawResponse: res.body }, steps };
        }
        catch (err) {
            (0, generic_rest_provider_1.markError)(steps, 'call', err.message);
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در ایجاد درخواست پرداخت Iran Kish.', rawResponse: err.message }, steps };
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
            const res = await (0, generic_rest_provider_1.restCall)(`${this.endpoint(ctx.environment)}/api/payment/verify`, 'POST', { terminalId: creds.terminalId, token: params.authority }, {}, params.timeoutMs ?? 30000);
            (0, generic_rest_provider_1.markDone)(steps, 'call');
            (0, generic_rest_provider_1.markDone)(steps, 'wait');
            (0, generic_rest_provider_1.markRunning)(steps, 'receive');
            (0, generic_rest_provider_1.markDone)(steps, 'receive');
            (0, generic_rest_provider_1.markRunning)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'parse');
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            const json = JSON.parse(res.body);
            return { result: { status: json.success ? 'success' : 'failed', httpStatus: res.statusCode, providerMessage: json.success ? 'تراکنش تایید شد.' : 'خطا', referenceNumber: params.authority, responseTimeMs: res.durationMs, durationMs: res.durationMs, rawResponse: res.body }, steps };
        }
        catch (err) {
            (0, generic_rest_provider_1.markError)(steps, 'call', err.message);
            (0, generic_rest_provider_1.markDone)(steps, 'finish');
            return { result: { status: 'failed', providerMessage: 'خطا در تایید تراکنش Iran Kish.', rawResponse: err.message }, steps };
        }
    }
    async inquiry(ctx, params) {
        return this.verify(ctx, { authority: params.referenceNumber ?? params.transactionId ?? '', timeoutMs: params.timeoutMs });
    }
}
exports.IranKishService = IranKishService;
exports.iranKishService = new IranKishService();
