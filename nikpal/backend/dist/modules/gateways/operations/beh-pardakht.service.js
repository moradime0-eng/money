"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.behPardakhtService = exports.BehPardakhtService = void 0;
const generic_rest_provider_1 = require("./generic-rest-provider");
const crypto_1 = require("../../../platform/security/crypto");
// Beh Pardakht uses similar infrastructure to Mellat
class BehPardakhtService extends generic_rest_provider_1.GenericRestProviderService {
    providerCode = 'beh_pardakht';
    supportedOperations = ['connection_test', 'purchase', 'verify', 'reverse', 'inquiry', 'health_check'];
    endpoints = { production: 'https://www.behpardakht.com', sandbox: 'https://www.behpardakht.com' };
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
        // Beh Pardakht full implementation requires SOAP integration similar to Mellat
        (0, generic_rest_provider_1.markRunning)(steps, 'connect');
        (0, generic_rest_provider_1.markDone)(steps, 'connect');
        (0, generic_rest_provider_1.markRunning)(steps, 'call');
        (0, generic_rest_provider_1.markDone)(steps, 'call');
        (0, generic_rest_provider_1.markDone)(steps, 'wait');
        (0, generic_rest_provider_1.markRunning)(steps, 'receive');
        (0, generic_rest_provider_1.markDone)(steps, 'receive');
        (0, generic_rest_provider_1.markRunning)(steps, 'parse');
        (0, generic_rest_provider_1.markDone)(steps, 'parse');
        (0, generic_rest_provider_1.markDone)(steps, 'finish');
        return { result: { status: 'failed', providerMessage: 'Beh Pardakht: پیاده‌سازی کامل در حال توسعه است. لطفاً از Mellat استفاده کنید.', providerStatusCode: 'NOT_IMPLEMENTED' }, steps };
    }
    async verify(_ctx, _params) {
        const steps = (0, generic_rest_provider_1.buildSteps)();
        (0, generic_rest_provider_1.markRunning)(steps, 'prepare');
        (0, generic_rest_provider_1.markDone)(steps, 'prepare');
        (0, generic_rest_provider_1.markRunning)(steps, 'validate');
        (0, generic_rest_provider_1.markDone)(steps, 'validate');
        (0, generic_rest_provider_1.markRunning)(steps, 'connect');
        (0, generic_rest_provider_1.markDone)(steps, 'connect');
        (0, generic_rest_provider_1.markRunning)(steps, 'call');
        (0, generic_rest_provider_1.markDone)(steps, 'call');
        (0, generic_rest_provider_1.markDone)(steps, 'wait');
        (0, generic_rest_provider_1.markRunning)(steps, 'receive');
        (0, generic_rest_provider_1.markDone)(steps, 'receive');
        (0, generic_rest_provider_1.markRunning)(steps, 'parse');
        (0, generic_rest_provider_1.markDone)(steps, 'parse');
        (0, generic_rest_provider_1.markDone)(steps, 'finish');
        return { result: { status: 'failed', providerMessage: 'Beh Pardakht: پیاده‌سازی کامل در حال توسعه است.', providerStatusCode: 'NOT_IMPLEMENTED' }, steps };
    }
    async inquiry(_ctx, _params) {
        const steps = (0, generic_rest_provider_1.buildSteps)();
        (0, generic_rest_provider_1.markRunning)(steps, 'prepare');
        (0, generic_rest_provider_1.markDone)(steps, 'prepare');
        (0, generic_rest_provider_1.markRunning)(steps, 'validate');
        (0, generic_rest_provider_1.markDone)(steps, 'validate');
        (0, generic_rest_provider_1.markRunning)(steps, 'connect');
        (0, generic_rest_provider_1.markDone)(steps, 'connect');
        (0, generic_rest_provider_1.markRunning)(steps, 'call');
        (0, generic_rest_provider_1.markDone)(steps, 'call');
        (0, generic_rest_provider_1.markDone)(steps, 'wait');
        (0, generic_rest_provider_1.markRunning)(steps, 'receive');
        (0, generic_rest_provider_1.markDone)(steps, 'receive');
        (0, generic_rest_provider_1.markRunning)(steps, 'parse');
        (0, generic_rest_provider_1.markDone)(steps, 'parse');
        (0, generic_rest_provider_1.markDone)(steps, 'finish');
        return { result: { status: 'failed', providerMessage: 'Beh Pardakht: پیاده‌سازی کامل در حال توسعه است.', providerStatusCode: 'NOT_IMPLEMENTED' }, steps };
    }
}
exports.BehPardakhtService = BehPardakhtService;
exports.behPardakhtService = new BehPardakhtService();
