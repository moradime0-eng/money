"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const supertest_1 = __importDefault(require("supertest"));
const merchant_model_1 = require("../merchants/merchant.model");
const merchant_api_middleware_1 = require("./merchant-api.middleware");
jest.mock('../merchants/merchant.model', () => ({
    MerchantModel: {
        findOne: jest.fn(),
        updateOne: jest.fn(),
    },
}));
const mockFindOne = merchant_model_1.MerchantModel.findOne;
const mockUpdateOne = merchant_model_1.MerchantModel.updateOne;
function createApp() {
    const app = (0, express_1.default)();
    app.get('/me', merchant_api_middleware_1.merchantApiKeyGuard, (req, res) => {
        const merchant = req.merchant;
        res.json({ success: true, merchant: { merchantId: merchant.merchantId, name: merchant.businessName } });
    });
    return app;
}
describe('merchant API key middleware', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockUpdateOne.mockResolvedValue({ acknowledged: true });
    });
    it('returns 401 without Authorization', async () => {
        const response = await (0, supertest_1.default)(createApp()).get('/me');
        expect(response.status).toBe(401);
        expect(response.body.success).toBe(false);
        expect(mockFindOne).not.toHaveBeenCalled();
    });
    it('returns 401 for an invalid or inactive API key', async () => {
        mockFindOne.mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });
        const response = await (0, supertest_1.default)(createApp()).get('/me').set('Authorization', 'Bearer invalid-key');
        expect(response.status).toBe(401);
        expect(response.body.success).toBe(false);
        expect(mockFindOne).toHaveBeenCalledWith(expect.objectContaining({ apiKey: 'invalid-key', apiKeyActive: true }));
    });
    it('attaches the merchant and updates last-used time for a valid key', async () => {
        mockFindOne.mockReturnValue({
            lean: jest.fn().mockResolvedValue({
                _id: 'merchant-db-id',
                merchantId: 'merchant-1',
                businessName: 'فروشگاه نمونه',
                apiKey: 'nkp_test',
                apiKeyActive: true,
            }),
        });
        const response = await (0, supertest_1.default)(createApp()).get('/me').set('Authorization', 'Bearer nkp_test');
        expect(response.status).toBe(200);
        expect(response.body).toEqual({
            success: true,
            merchant: { merchantId: 'merchant-1', name: 'فروشگاه نمونه' },
        });
        expect(mockUpdateOne).toHaveBeenCalledWith({ _id: 'merchant-db-id' }, { $set: { apiKeyLastUsedAt: expect.any(Date) } });
    });
});
