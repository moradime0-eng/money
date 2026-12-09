"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const supertest_1 = __importDefault(require("supertest"));
const express_1 = __importDefault(require("express"));
const merchant_portal_routes_1 = require("./merchant-portal.routes");
const token_service_1 = require("../auth/token.service");
const user_model_1 = require("../users/user.model");
const transaction_model_1 = require("../payment/transaction.model");
const settlement_batch_model_1 = require("../settlements/settlement-batch.model");
jest.mock('../users/user.model', () => ({
    UserModel: {
        findById: jest.fn(),
    },
}));
jest.mock('../payment/transaction.model', () => ({
    TransactionModel: {
        find: jest.fn(),
        countDocuments: jest.fn(),
        findOne: jest.fn(),
        aggregate: jest.fn(),
    },
}));
jest.mock('../settlements/settlement-batch.model', () => ({
    SettlementBatchModel: {
        find: jest.fn(),
        countDocuments: jest.fn(),
        findOne: jest.fn(),
    },
}));
describe('merchant portal routes', () => {
    const app = (0, express_1.default)();
    app.use(express_1.default.json());
    app.use('/api/v1/merchant', merchant_portal_routes_1.merchantPortalRouter);
    beforeEach(() => {
        jest.clearAllMocks();
        jest.spyOn(token_service_1.tokenService, 'verifyAccessToken').mockReturnValue({ sub: 'user-1', role: 'merchant' });
        user_model_1.UserModel.findById.mockReturnValue({
            populate: jest.fn().mockReturnThis(),
            _id: 'user-1',
            id: 'user-1',
            merchantId: 'merchant-a',
            status: 'active',
            role: { key: 'merchant', permissions: [] },
        });
    });
    it('returns dashboard data scoped to the authenticated merchant only', async () => {
        const queryChain = {
            sort: jest.fn().mockReturnThis(),
            limit: jest.fn().mockReturnThis(),
            lean: jest.fn().mockResolvedValue([
                { _id: 't-1', merchantId: 'merchant-a', authority: 'AUTH-1', merchantOrderId: 'ORD-1', amount: 150000, status: 'SUCCESS', settlementStatus: 'SETTLED', gatewayId: 'gw-1', createdAt: new Date('2024-01-05T12:00:00Z') },
                { _id: 't-2', merchantId: 'merchant-a', authority: 'AUTH-2', merchantOrderId: 'ORD-2', amount: 250000, status: 'FAILED', settlementStatus: 'UNSETTLED', gatewayId: 'gw-2', createdAt: new Date('2024-01-05T13:00:00Z') },
            ]),
        };
        transaction_model_1.TransactionModel.aggregate
            .mockResolvedValueOnce([{ _id: null, total: 2000000 }])
            .mockResolvedValueOnce([{ _id: null, total: 500000 }]);
        transaction_model_1.TransactionModel.countDocuments
            .mockResolvedValueOnce(2)
            .mockResolvedValueOnce(1);
        transaction_model_1.TransactionModel.find.mockReturnValue(queryChain);
        const response = await (0, supertest_1.default)(app)
            .get('/api/v1/merchant/dashboard')
            .set('Authorization', 'Bearer valid-token');
        expect(response.status).toBe(200);
        expect(response.body.data.summary.availableForSettlement).toBe(2000000);
        expect(response.body.data.summary.settledAmount).toBe(500000);
        expect(response.body.data.transactions).toHaveLength(2);
        expect(response.body.data.transactions.every((tx) => tx.merchantId === 'merchant-a')).toBe(true);
    });
    it('ignores merchantId query and returns only the authenticated merchant transactions', async () => {
        const queryChain = {
            sort: jest.fn().mockReturnThis(),
            skip: jest.fn().mockReturnThis(),
            limit: jest.fn().mockReturnThis(),
            lean: jest.fn().mockResolvedValue([
                { _id: 't-1', merchantId: 'merchant-a', authority: 'AUTH-1', merchantOrderId: 'ORD-1', amount: 150000, status: 'SUCCESS', settlementStatus: 'SETTLED', gatewayId: 'gw-1', terminalId: 'term-1', createdAt: new Date('2024-01-05T12:00:00Z') },
            ]),
        };
        transaction_model_1.TransactionModel.find.mockReturnValue(queryChain);
        transaction_model_1.TransactionModel.countDocuments.mockResolvedValueOnce(1);
        const response = await (0, supertest_1.default)(app)
            .get('/api/v1/merchant/transactions')
            .query({ merchantId: 'merchant-b', page: 1, pageSize: 10 })
            .set('Authorization', 'Bearer valid-token');
        expect(response.status).toBe(200);
        expect(response.body.data.items.every((tx) => tx.merchantId === 'merchant-a')).toBe(true);
        expect(response.body.data.total).toBe(1);
    });
    it('returns a 404 when a merchant requests another merchant transaction detail', async () => {
        transaction_model_1.TransactionModel.findOne.mockReturnValue({
            lean: jest.fn().mockResolvedValue(null),
        });
        const response = await (0, supertest_1.default)(app)
            .get('/api/v1/merchant/transactions/AUTH-BAD')
            .set('Authorization', 'Bearer valid-token');
        expect(response.status).toBe(404);
        expect(response.body.success).toBe(false);
    });
    it('returns only the authenticated merchant settlements', async () => {
        const queryChain = {
            sort: jest.fn().mockReturnThis(),
            skip: jest.fn().mockReturnThis(),
            limit: jest.fn().mockReturnThis(),
            lean: jest.fn().mockResolvedValue([
                { _id: 'batch-1', merchantId: 'merchant-a', businessDate: '2024-01-05', amount: 750000, transactionCount: 2, status: 'SETTLED', createdAt: new Date('2024-01-05T12:00:00Z'), settledAt: new Date('2024-01-05T14:00:00Z') },
            ]),
        };
        settlement_batch_model_1.SettlementBatchModel.find.mockReturnValue(queryChain);
        settlement_batch_model_1.SettlementBatchModel.countDocuments.mockResolvedValueOnce(1);
        const response = await (0, supertest_1.default)(app)
            .get('/api/v1/merchant/settlements')
            .query({ merchantId: 'merchant-b' })
            .set('Authorization', 'Bearer valid-token');
        expect(response.status).toBe(200);
        expect(response.body.data.items.every((entry) => entry.merchantId === 'merchant-a')).toBe(true);
    });
    it('returns a 404 for non-owned settlement detail requests', async () => {
        settlement_batch_model_1.SettlementBatchModel.findOne.mockReturnValue({
            lean: jest.fn().mockResolvedValue(null),
        });
        const response = await (0, supertest_1.default)(app)
            .get('/api/v1/merchant/settlements/batch-foreign')
            .set('Authorization', 'Bearer valid-token');
        expect(response.status).toBe(404);
    });
});
