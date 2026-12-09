"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const supertest_1 = __importDefault(require("supertest"));
const express_1 = __importDefault(require("express"));
const merchant_routes_1 = require("./merchant.routes");
const token_service_1 = require("../auth/token.service");
const user_model_1 = require("../users/user.model");
const merchant_model_1 = require("./merchant.model");
const audit_service_1 = require("../audit/audit.service");
jest.mock('../users/user.model', () => ({
    UserModel: {
        findById: jest.fn(),
        exists: jest.fn(),
        findOne: jest.fn(),
        create: jest.fn(),
        findByIdAndUpdate: jest.fn(),
        findOneAndUpdate: jest.fn(),
    },
}));
jest.mock('./merchant.model', () => ({
    MerchantModel: {
        findOne: jest.fn(),
        exists: jest.fn(),
    },
}));
jest.mock('../roles/role.model', () => ({
    RoleModel: {
        findOne: jest.fn().mockResolvedValue({ _id: 'role-merchant', key: 'merchant', permissions: [] }),
    },
}));
jest.mock('../audit/audit.service', () => ({
    auditService: {
        record: jest.fn().mockResolvedValue(undefined),
    },
}));
describe('merchant account management', () => {
    const app = (0, express_1.default)();
    app.use(express_1.default.json());
    app.use('/api/merchants', merchant_routes_1.merchantsRouter);
    beforeEach(() => {
        jest.clearAllMocks();
        jest.spyOn(token_service_1.tokenService, 'verifyAccessToken').mockReturnValue({ sub: '507f1f77bcf86cd799439011', role: 'admin' });
        user_model_1.UserModel.findById.mockReturnValue({
            populate: jest.fn().mockReturnThis(),
            _id: '507f1f77bcf86cd799439011',
            id: '507f1f77bcf86cd799439011',
            merchantId: undefined,
            status: 'active',
            role: { key: 'admin', permissions: [{ key: 'merchant.update' }, { key: 'merchant.view' }] },
        });
        merchant_model_1.MerchantModel.findOne.mockResolvedValue({
            _id: '507f1f77bcf86cd799439012',
            merchantId: 'merchant-1',
            businessName: 'Alpha Merchant',
            ownerFullName: 'Ali Rezaei',
            email: 'merchant@example.com',
            mobile: '09120000000',
        });
        audit_service_1.auditService.record.mockResolvedValue(undefined);
    });
    it('creates a merchant panel account with a hashed password and unique username', async () => {
        user_model_1.UserModel.exists.mockResolvedValueOnce(false);
        user_model_1.UserModel.create.mockResolvedValueOnce({
            _id: 'user-merchant-1',
            username: 'merchant-a',
            merchantId: 'merchant-1',
            status: 'active',
        });
        const response = await (0, supertest_1.default)(app)
            .post('/api/merchants/merchant-1/account')
            .set('Authorization', 'Bearer valid-token')
            .send({ username: 'merchant-a', password: 'StrongPass1!', confirmPassword: 'StrongPass1!' });
        expect(response.status).toBe(201);
        expect(response.body.success).toBe(true);
        expect(response.body.data.account.username).toBe('merchant-a');
        expect(response.body.data.account.passwordHash).toBeUndefined();
        expect(user_model_1.UserModel.create).toHaveBeenCalled();
    });
    it('rejects duplicate merchant usernames', async () => {
        user_model_1.UserModel.exists.mockResolvedValueOnce(true);
        const response = await (0, supertest_1.default)(app)
            .post('/api/merchants/merchant-1/account')
            .set('Authorization', 'Bearer valid-token')
            .send({ username: 'duplicate-user', password: 'StrongPass1!', confirmPassword: 'StrongPass1!' });
        expect(response.status).toBe(409);
        expect(response.body.success).toBe(false);
    });
});
