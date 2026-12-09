"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const argon2_1 = __importDefault(require("argon2"));
const merchant_model_1 = require("./merchant.model");
const merchant_service_1 = require("./merchant.service");
jest.mock('./merchant.model', () => ({
    MerchantModel: {
        exists: jest.fn(),
        findOne: jest.fn(),
    },
}));
jest.mock('../audit/audit.service', () => ({
    auditService: { record: jest.fn().mockResolvedValue(undefined) },
}));
jest.mock('./merchant-counter.model', () => ({ MerchantCounterModel: {} }));
jest.mock('../../platform/config/config', () => ({
    getConfig: jest.fn().mockReturnValue({ merchant: { codePrefix: 'NKP-', codePadLength: 8 } }),
}));
const mockExists = merchant_model_1.MerchantModel.exists;
const mockFindOne = merchant_model_1.MerchantModel.findOne;
describe('merchant API credentials', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockExists.mockResolvedValue(null);
    });
    it('generates credentials without storing the secret in plaintext', async () => {
        const merchant = {
            _id: '507f1f77bcf86cd799439011',
            merchantId: 'merchant-1',
            businessName: 'فروشگاه نمونه',
            apiKeyCount: 0,
            save: jest.fn().mockResolvedValue(undefined),
        };
        mockFindOne.mockResolvedValue(merchant);
        const result = await merchant_service_1.merchantService.generateApiCredentials(merchant._id, '507f1f77bcf86cd799439012');
        expect(result?.apiSecret).toBeTruthy();
        expect(result?.merchant.apiKey).toMatch(/^nkp_/);
        expect(merchant.apiSecretHash).not.toBe(result?.apiSecret);
        await expect(argon2_1.default.verify(merchant.apiSecretHash, result.apiSecret)).resolves.toBe(true);
        expect(merchant.apiKeyActive).toBe(true);
        expect(merchant.save).toHaveBeenCalled();
    });
    it('invalidates the previous secret when regenerating', async () => {
        const merchant = {
            _id: '507f1f77bcf86cd799439011',
            merchantId: 'merchant-1',
            businessName: 'فروشگاه نمونه',
            apiKeyCount: 1,
            save: jest.fn().mockResolvedValue(undefined),
        };
        mockFindOne.mockResolvedValue(merchant);
        const first = await merchant_service_1.merchantService.generateApiCredentials(merchant._id, '507f1f77bcf86cd799439012');
        const firstSecret = first.apiSecret;
        const firstKey = first.merchant.apiKey;
        const second = await merchant_service_1.merchantService.generateApiCredentials(merchant._id, '507f1f77bcf86cd799439012');
        expect(second.merchant.apiKey).not.toBe(firstKey);
        expect(second.apiSecret).not.toBe(firstSecret);
        await expect(argon2_1.default.verify(merchant.apiSecretHash, firstSecret)).resolves.toBe(false);
        await expect(argon2_1.default.verify(merchant.apiSecretHash, second.apiSecret)).resolves.toBe(true);
        expect(merchant.apiKeyCount).toBe(3);
    });
});
