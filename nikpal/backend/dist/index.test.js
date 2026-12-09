"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const supertest_1 = __importDefault(require("supertest"));
const index_1 = require("./index");
const bootstrap_service_1 = require("./modules/auth/bootstrap.service");
const payment_service_1 = require("./modules/payment/payment.service");
const token_service_1 = require("./modules/auth/token.service");
const user_model_1 = require("./modules/users/user.model");
jest.mock('./modules/users/user.model', () => ({
    UserModel: {
        findById: jest.fn(),
        exists: jest.fn(),
        findOne: jest.fn(),
    },
}));
describe('NikPal backend API', () => {
    it('returns ok for health check', async () => {
        const response = await (0, supertest_1.default)(index_1.app).get('/health');
        expect(response.status).toBe(200);
        expect(response.body).toHaveProperty('status', 'ok');
    });
    it('allows the E-namad seal image through the content security policy', async () => {
        const response = await (0, supertest_1.default)(index_1.app).get('/health');
        expect(response.headers['content-security-policy']).toContain('img-src \'self\' data: blob: https://trustseal.enamad.ir');
    });
    it('rejects invalid login input consistently', async () => {
        const response = await (0, supertest_1.default)(index_1.app).post('/api/auth/login').send({ identifier: '', password: '' });
        expect(response.status).toBe(422);
        expect(response.body).toHaveProperty('success', false);
    });
    it('exposes initial setup status', async () => {
        jest.spyOn(bootstrap_service_1.bootstrapService, 'isInitialized').mockResolvedValueOnce(false);
        const response = await (0, supertest_1.default)(index_1.app).get('/api/auth/setup/status');
        expect(response.status).toBe(200);
        expect(response.body.data).toHaveProperty('setupRequired');
    });
    it('protects the merchant API identity endpoint', async () => {
        const response = await (0, supertest_1.default)(index_1.app).get('/api/v1/auth/me');
        expect(response.status).toBe(401);
        expect(response.body).toEqual(expect.objectContaining({ success: false }));
    });
    it('validates initial setup input', async () => {
        const response = await (0, supertest_1.default)(index_1.app).post('/api/auth/setup').send({ username: 'root' });
        expect(response.status).toBe(422);
        expect(response.body).toHaveProperty('success', false);
    });
    it('covers the payment lifecycle HTTP contract and retained provider diagnostics', async () => {
        // Mock auth for authenticated endpoints
        jest.spyOn(token_service_1.tokenService, 'verifyAccessToken').mockReturnValue({ sub: 'admin-user-1', role: 'admin' });
        user_model_1.UserModel.findById.mockReturnValue({
            populate: jest.fn().mockReturnThis(),
            _id: 'admin-user-1',
            id: 'admin-user-1',
            status: 'active',
            merchantId: undefined,
            role: { key: 'admin', permissions: [{ key: 'payment.create' }, { key: 'payment.view' }] },
        });
        const transaction = {
            _id: 'tx-phase-8',
            authority: 'AUTH-PHASE-8',
            merchantId: 'merchant-1',
            gatewayId: 'gateway-mellat',
            amount: 1000,
            status: 'SUCCESS',
            settlementStatus: 'UNSETTLED',
            callbackUrl: 'https://merchant.example/callback',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        };
        const event = {
            transactionId: transaction._id,
            eventType: 'PAYMENT_REQUEST_FAILED',
            provider: 'mellat',
            providerCode: '421',
            providerMessage: 'شناسه پایانه نامعتبر است.',
            errorType: 'PROVIDER_ERROR',
            metadata: {
                providerStatusCode: '421',
                rawResponse: '<soap:Envelope><return>421</return></soap:Envelope>',
            },
            createdAt: new Date().toISOString(),
        };
        const requestSpy = jest.spyOn(payment_service_1.paymentService, 'requestPayment').mockResolvedValue({
            success: true,
            authority: transaction.authority,
            paymentUrl: 'https://bpm.shaparak.ir/startpay?RefId=ref-1',
        });
        const callbackSpy = jest.spyOn(payment_service_1.paymentService, 'handleCallback')
            .mockResolvedValueOnce({ success: true, message: 'پرداخت موفق.' })
            .mockResolvedValueOnce({ success: false, message: 'callback تکراری است و نادیده گرفته شد.' });
        const verifySpy = jest.spyOn(payment_service_1.paymentService, 'verifyPayment').mockResolvedValue({
            success: true,
            transaction,
            message: 'تراکنش تایید شد.',
        });
        const detailSpy = jest.spyOn(payment_service_1.paymentService, 'getByAuthority').mockResolvedValue(transaction);
        const eventsSpy = jest.spyOn(payment_service_1.paymentService, 'listPaymentEventsByTransactionId').mockResolvedValue([event]);
        try {
            const created = await (0, supertest_1.default)(index_1.app).post('/api/v1/payment/request')
                .set('Authorization', 'Bearer valid-admin-token')
                .send({
                merchantId: 'merchant-1', amount: 1000, callbackUrl: transaction.callbackUrl, idempotencyKey: 'phase-8-key',
            });
            expect(created.status).toBe(201);
            expect(requestSpy).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: 'phase-8-key' }));
            const callback = await (0, supertest_1.default)(index_1.app).get('/api/v1/payment/callback').query({ Authority: transaction.authority, Status: 'OK' });
            const duplicate = await (0, supertest_1.default)(index_1.app).get('/api/v1/payment/callback').query({ Authority: transaction.authority, Status: 'OK' });
            const verified = await (0, supertest_1.default)(index_1.app).post('/api/v1/payment/verify')
                .set('Authorization', 'Bearer valid-admin-token')
                .send({ authority: transaction.authority });
            const details = await (0, supertest_1.default)(index_1.app).get(`/api/v1/payment/transactions/${transaction.authority}`)
                .set('Authorization', 'Bearer valid-admin-token');
            const events = await (0, supertest_1.default)(index_1.app).get(`/api/v1/payment/events/${transaction._id}`)
                .set('Authorization', 'Bearer valid-admin-token');
            expect(callback.status).toBe(200);
            expect(duplicate.status).toBe(400);
            expect(verified.body.data.transaction.settlementStatus).toBe('UNSETTLED');
            expect(details.body.data.status).toBe('SUCCESS');
            expect(details.body.data.settlementStatus).toBe('UNSETTLED');
            expect(events.body.data[0]).toEqual(expect.objectContaining({ providerCode: '421' }));
            expect(events.body.data[0].metadata.rawResponse).toContain('<return>421</return>');
        }
        finally {
            requestSpy.mockRestore();
            callbackSpy.mockRestore();
            verifySpy.mockRestore();
            detailSpy.mockRestore();
            eventsSpy.mockRestore();
        }
    });
});
