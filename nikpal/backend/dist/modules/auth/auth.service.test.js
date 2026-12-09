"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const argon2_1 = __importDefault(require("argon2"));
const password_policy_1 = require("../security/password-policy");
const token_service_1 = require("./token.service");
describe('Phase 3 auth foundation', () => {
    it('enforces enterprise password policy', () => {
        expect((0, password_policy_1.validatePasswordPolicy)('Weakpass1')).toBe(false);
        expect((0, password_policy_1.validatePasswordPolicy)('StrongPass1!')).toBe(true);
    });
    it('hashes passwords with argon2 without storing plaintext', async () => {
        const password = 'StrongPass1!';
        const hash = await argon2_1.default.hash(password);
        expect(hash).not.toContain(password);
        await expect(argon2_1.default.verify(hash, password)).resolves.toBe(true);
    });
    it('signs and verifies JWT access tokens', () => {
        const token = token_service_1.tokenService.signAccessToken({ sub: '507f1f77bcf86cd799439011', role: 'admin' });
        const payload = token_service_1.tokenService.verifyAccessToken(token);
        expect(payload.sub).toBe('507f1f77bcf86cd799439011');
        expect(payload.role).toBe('admin');
    });
});
