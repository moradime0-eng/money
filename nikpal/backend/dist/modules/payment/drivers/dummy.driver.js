"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DummyDriver = void 0;
/**
 * Dummy (Sandbox) Driver
 * Built-in test bank that doesn't connect to any real provider.
 * The sandbox page allows the developer to simulate success, failure, or cancel.
 */
class DummyDriver {
    baseUrl;
    constructor(baseUrl = 'http://localhost:3000') {
        this.baseUrl = baseUrl;
    }
    async createPayment(input) {
        const paymentUrl = `${this.baseUrl}/sandbox/pay?authority=${input.authority}&amount=${input.amount}`;
        return {
            success: true,
            paymentUrl,
            token: input.authority,
            message: 'درخواست پرداخت آزمایشی ایجاد شد.',
        };
    }
    async verifyPayment(input) {
        // In dummy mode, verification always succeeds
        return {
            success: true,
            referenceNumber: `DUMMY-${input.authority}`,
            gatewayTrackingCode: `GW-${Date.now()}`,
            message: 'تایید آزمایشی موفق.',
        };
    }
}
exports.DummyDriver = DummyDriver;
