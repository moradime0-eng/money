"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authService = exports.AuthService = exports.AuthError = void 0;
const merchant_model_1 = require("../merchants/merchant.model");
const role_model_1 = require("../roles/role.model");
const merchant_counter_model_1 = require("../merchants/merchant-counter.model");
const crypto_1 = __importDefault(require("crypto"));
const argon2_1 = __importDefault(require("argon2"));
const ua_parser_js_1 = require("ua-parser-js");
const mongoose_1 = require("mongoose");
const config_1 = require("../../platform/config/config");
const audit_service_1 = require("../audit/audit.service");
const user_model_1 = require("../users/user.model");
const mail_service_1 = require("../mail/mail.service");
const password_policy_1 = require("../security/password-policy");
const token_service_1 = require("./token.service");
class AuthError extends Error {
    statusCode;
    constructor(statusCode, message) {
        super(message);
        this.statusCode = statusCode;
    }
}
exports.AuthError = AuthError;
class AuthService {
    async login(input) {
        const identifier = input.identifier.toLowerCase().trim();
        const user = await user_model_1.UserModel.findOne({
            $or: [{ email: identifier }, { username: identifier }, { mobile: input.identifier.trim() }],
        }).select('+passwordHash +refreshTokenHash +totpSecret');
        if (!user) {
            await audit_service_1.auditService.record({ action: 'failed_login', ip: input.context.ip, userAgent: input.context.userAgent, success: false });
            throw new AuthError(401, 'نام کاربری یا رمز عبور اشتباه است.');
        }
        if (this.isLocked(user)) {
            await audit_service_1.auditService.record({ action: 'account_lock', target: user._id, ip: input.context.ip, userAgent: input.context.userAgent, success: false });
            throw new AuthError(423, 'حساب کاربری به صورت موقت قفل شده است.');
        }
        if (user.status !== 'active') {
            throw new AuthError(403, 'حساب کاربری فعال نیست.');
        }
        const passwordValid = await argon2_1.default.verify(user.passwordHash, input.password);
        if (!passwordValid) {
            await this.registerFailedLogin(user, input.context);
            throw new AuthError(401, 'نام کاربری یا رمز عبور اشتباه است.');
        }
        const cfg = (0, config_1.getConfig)();
        if (cfg.security.enableTotp && user.twoFactorEnabled && user.totpSecret) {
            const { totpProvider } = await import('../otp/otp.service.js');
            if (!input.totpCode || !totpProvider.verify(input.totpCode, user.totpSecret)) {
                await audit_service_1.auditService.record({ action: 'security_event', actor: user._id, target: user._id, ip: input.context.ip, userAgent: input.context.userAgent, metadata: { reason: 'invalid_totp' }, success: false });
                throw new AuthError(401, 'کد امنیتی معتبر نیست.');
            }
        }
        const roleId = user.role.toString();
        const tokens = token_service_1.tokenService.signTokenPair({ sub: user.id, role: roleId });
        user.refreshTokenHash = await argon2_1.default.hash(tokens.refreshToken);
        user.failedLoginCount = 0;
        user.accountLockedUntil = undefined;
        user.lastLogin = new Date();
        user.lastLoginIp = input.context.ip;
        user.lastLoginBrowser = this.parseBrowser(input.context.userAgent);
        user.lastLoginDevice = this.parseDevice(input.context.userAgent);
        await user.save();
        await audit_service_1.auditService.record({ action: 'login', actor: user._id, target: user._id, ip: input.context.ip, userAgent: input.context.userAgent, success: true });
        return { user, tokens };
    }
    async logout(userId, context) {
        await user_model_1.UserModel.findByIdAndUpdate(userId, { $unset: { refreshTokenHash: 1 } });
        await audit_service_1.auditService.record({ action: 'logout', actor: new mongoose_1.Types.ObjectId(userId), target: new mongoose_1.Types.ObjectId(userId), ip: context.ip, userAgent: context.userAgent, success: true });
    }
    async refresh(refreshToken, context) {
        const payload = token_service_1.tokenService.verifyRefreshToken(refreshToken);
        const user = await user_model_1.UserModel.findById(payload.sub).select('+refreshTokenHash');
        if (!user || !user.refreshTokenHash || user.status !== 'active') {
            throw new AuthError(401, 'نشست معتبر نیست.');
        }
        const valid = await argon2_1.default.verify(user.refreshTokenHash, refreshToken);
        if (!valid) {
            await audit_service_1.auditService.record({ action: 'security_event', actor: user._id, target: user._id, ip: context.ip, userAgent: context.userAgent, metadata: { reason: 'refresh_reuse_or_invalid' }, success: false });
            throw new AuthError(401, 'نشست معتبر نیست.');
        }
        const tokens = token_service_1.tokenService.signTokenPair({ sub: user.id, role: user.role.toString() });
        user.refreshTokenHash = await argon2_1.default.hash(tokens.refreshToken);
        await user.save();
        await audit_service_1.auditService.record({ action: 'refresh_token', actor: user._id, target: user._id, ip: context.ip, userAgent: context.userAgent, success: true });
        return tokens;
    }
    async changePassword(userId, currentPassword, nextPassword, context) {
        if (!(0, password_policy_1.validatePasswordPolicy)(nextPassword)) {
            throw new AuthError(422, 'رمز عبور جدید با سیاست امنیتی مطابقت ندارد.');
        }
        const user = await user_model_1.UserModel.findById(userId).select('+passwordHash');
        if (!user) {
            throw new AuthError(404, 'کاربر یافت نشد.');
        }
        const valid = await argon2_1.default.verify(user.passwordHash, currentPassword);
        if (!valid) {
            throw new AuthError(401, 'رمز عبور فعلی اشتباه است.');
        }
        user.passwordHash = await argon2_1.default.hash(nextPassword);
        user.passwordChangedAt = new Date();
        user.refreshTokenHash = undefined;
        await user.save();
        await audit_service_1.auditService.record({ action: 'password_change', actor: user._id, target: user._id, ip: context.ip, userAgent: context.userAgent, success: true });
    }
    async forgotPassword(identifier, context) {
        const normalized = identifier.toLowerCase().trim();
        const user = await user_model_1.UserModel.findOne({ $or: [{ email: normalized }, { username: normalized }, { mobile: identifier.trim() }] }).select('+passwordResetTokenHash');
        if (!user) {
            return;
        }
        const rawToken = crypto_1.default.randomBytes(32).toString('hex');
        user.passwordResetTokenHash = await argon2_1.default.hash(rawToken);
        const cfg = (0, config_1.getConfig)();
        user.passwordResetExpiresAt = new Date(Date.now() + cfg.security.passwordResetMinutes * 60 * 1000);
        await user.save();
        await mail_service_1.mailService.send({ to: user.email, subject: 'بازیابی رمز عبور نیک‌پال', body: `کد بازیابی: ${rawToken}` });
        await audit_service_1.auditService.record({ action: 'forgot_password', target: user._id, ip: context.ip, userAgent: context.userAgent, success: true });
    }
    async resetPassword(identifier, token, nextPassword, context) {
        if (!(0, password_policy_1.validatePasswordPolicy)(nextPassword)) {
            throw new AuthError(422, 'رمز عبور جدید با سیاست امنیتی مطابقت ندارد.');
        }
        const normalized = identifier.toLowerCase().trim();
        const user = await user_model_1.UserModel.findOne({ $or: [{ email: normalized }, { username: normalized }, { mobile: identifier.trim() }] }).select('+passwordResetTokenHash +passwordHash');
        if (!user || !user.passwordResetTokenHash || !user.passwordResetExpiresAt || user.passwordResetExpiresAt < new Date()) {
            throw new AuthError(400, 'درخواست بازیابی معتبر نیست.');
        }
        const valid = await argon2_1.default.verify(user.passwordResetTokenHash, token);
        if (!valid) {
            throw new AuthError(400, 'درخواست بازیابی معتبر نیست.');
        }
        user.passwordHash = await argon2_1.default.hash(nextPassword);
        user.passwordChangedAt = new Date();
        user.passwordResetTokenHash = undefined;
        user.passwordResetExpiresAt = undefined;
        user.refreshTokenHash = undefined;
        await user.save();
        await audit_service_1.auditService.record({ action: 'reset_password', target: user._id, ip: context.ip, userAgent: context.userAgent, success: true });
    }
    async getMe(userId) {
        const user = await user_model_1.UserModel.findById(userId).populate('role');
        if (!user) {
            throw new AuthError(404, 'کاربر یافت نشد.');
        }
        return user;
    }
    async registerFailedLogin(user, context) {
        user.failedLoginCount += 1;
        const cfg = (0, config_1.getConfig)();
        if (user.failedLoginCount >= cfg.security.maxFailedLogins) {
            user.accountLockedUntil = new Date(Date.now() + cfg.security.accountLockMinutes * 60 * 1000);
            user.status = 'locked';
            await audit_service_1.auditService.record({ action: 'account_lock', target: user._id, ip: context.ip, userAgent: context.userAgent, success: true });
        }
        await user.save();
        await audit_service_1.auditService.record({ action: 'failed_login', target: user._id, ip: context.ip, userAgent: context.userAgent, success: false });
    }
    isLocked(user) {
        if (!user.accountLockedUntil) {
            return false;
        }
        if (user.accountLockedUntil <= new Date()) {
            user.status = 'active';
            user.accountLockedUntil = undefined;
            user.failedLoginCount = 0;
            void user.save();
            return false;
        }
        return true;
    }
    parseBrowser(userAgent) {
        if (!userAgent)
            return undefined;
        const parser = new ua_parser_js_1.UAParser(userAgent);
        const browser = parser.getBrowser();
        return [browser.name, browser.version].filter(Boolean).join(' ');
    }
    parseDevice(userAgent) {
        if (!userAgent)
            return undefined;
        const parser = new ua_parser_js_1.UAParser(userAgent);
        const device = parser.getDevice();
        return [device.vendor, device.model, device.type || 'desktop'].filter(Boolean).join(' ');
    }
    async merchantRegister(input) {
        const normalizedUsername = input.username.trim().toLowerCase();
        // Check unique username
        const exists = await user_model_1.UserModel.exists({ username: normalizedUsername });
        if (exists)
            throw new AuthError(409, 'این نام کاربری قبلاً ثبت شده است.');
        // Check unique mobile
        const mobileExists = await user_model_1.UserModel.exists({ mobile: input.mobile.trim() });
        if (mobileExists)
            throw new AuthError(409, 'این شماره موبایل قبلاً ثبت شده است.');
        // Generate merchant code
        const cfg = (0, config_1.getConfig)();
        const counter = await merchant_counter_model_1.MerchantCounterModel.findOneAndUpdate({ key: 'merchant_code' }, { $inc: { seq: 1 }, $setOnInsert: { key: 'merchant_code' } }, { upsert: true, new: true });
        const pad = (n, w) => { const s = n.toString(); return s.length >= w ? s : '0'.repeat(w - s.length) + s; };
        const code = `${cfg.merchant.codePrefix}${pad(counter.seq, cfg.merchant.codePadLength)}`;
        const merchantId = new mongoose_1.Types.ObjectId().toString();
        // Create merchant
        const merchant = await merchant_model_1.MerchantModel.create({
            merchantId,
            code,
            businessName: input.businessName.trim(),
            ownerFullName: input.ownerFullName.trim(),
            nationalId: input.nationalId?.trim(),
            mobile: input.mobile.trim(),
            email: input.email?.trim(),
            contactPerson: input.ownerFullName.trim(),
            status: 'pending',
            riskLevel: 'low',
            isActive: false,
            isSandboxEnabled: true,
            tags: [],
            metadata: { source: 'self-registration' },
            apiKeyCount: 0,
            webhookCount: 0,
            createdBy: new mongoose_1.Types.ObjectId(),
        });
        // Ensure merchant role exists
        let merchantRole = await role_model_1.RoleModel.findOne({ key: 'merchant' });
        if (!merchantRole) {
            merchantRole = await role_model_1.RoleModel.create({
                key: 'merchant',
                name: 'Merchant',
                description: 'Merchant portal account',
                permissions: [],
                isSystem: true,
                isActive: true,
            });
        }
        // Create user account
        const user = await user_model_1.UserModel.create({
            fullName: input.ownerFullName.trim(),
            email: input.email?.trim(),
            mobile: input.mobile.trim(),
            username: normalizedUsername,
            passwordHash: await argon2_1.default.hash(input.password),
            merchantId,
            role: merchantRole._id,
            status: 'active',
            twoFactorEnabled: false,
            emailVerified: false,
            mobileVerified: false,
            failedLoginCount: 0,
        });
        // Audit
        await audit_service_1.auditService.record({
            action: 'security_event',
            target: merchant._id,
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            metadata: { event: 'merchant_self_registered', username: normalizedUsername, businessName: input.businessName },
            success: true,
        });
        const safeUser = user.toObject ? user.toObject() : user;
        delete safeUser.passwordHash;
        delete safeUser.refreshTokenHash;
        return { user: safeUser, merchant: { _id: merchant._id, merchantId: merchant.merchantId, code: merchant.code, businessName: merchant.businessName, status: merchant.status } };
    }
}
exports.AuthService = AuthService;
exports.authService = new AuthService();
