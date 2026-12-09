"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.bootstrapService = exports.BootstrapService = void 0;
const argon2_1 = __importDefault(require("argon2"));
const audit_service_1 = require("../audit/audit.service");
const role_model_1 = require("../roles/role.model");
const user_model_1 = require("../users/user.model");
const password_policy_1 = require("../security/password-policy");
const auth_service_1 = require("./auth.service");
const bootstrap_state_model_1 = require("./bootstrap-state.model");
class BootstrapService {
    async isInitialized() {
        const role = await role_model_1.RoleModel.findOne({ key: 'super_admin' });
        if (!role) {
            return false;
        }
        return Boolean(await user_model_1.UserModel.exists({ role: role._id }));
    }
    async createInitialSuperAdmin(input) {
        if (input.password !== input.passwordConfirmation) {
            throw new auth_service_1.AuthError(422, 'تکرار رمز عبور با رمز عبور مطابقت ندارد.');
        }
        if (!(0, password_policy_1.validatePasswordPolicy)(input.password)) {
            throw new auth_service_1.AuthError(422, 'رمز عبور با سیاست امنیتی مطابقت ندارد.');
        }
        const alreadyInitialized = await this.isInitialized();
        if (alreadyInitialized) {
            throw new auth_service_1.AuthError(409, 'راه‌اندازی اولیه قبلاً انجام شده است.');
        }
        // Acquire a lightweight lock without relying on findOneAndUpdate return typing
        const now = new Date();
        await bootstrap_state_model_1.BootstrapStateModel.updateOne({ key: 'initial_setup', initialized: false, $or: [{ lockedAt: { $exists: false } }, { lockedAt: { $lt: new Date(now.getTime() - 10_000) } }] }, { $setOnInsert: { key: 'initial_setup', initialized: false }, $set: { lockedAt: now } }, { upsert: true }).exec();
        const state = await bootstrap_state_model_1.BootstrapStateModel.findOne({ key: 'initial_setup' }).lean().exec();
        if (!state || state.initialized) {
            throw new auth_service_1.AuthError(409, 'راه‌اندازی اولیه قبلاً انجام شده است.');
        }
        if (state.lockedAt && state.lockedAt > new Date(now.getTime() - 10_000)) {
            // Lock is fresh (held by this or another process); proceed for this process
        }
        try {
            const superAdminRole = await this.ensureSuperAdminRole();
            const existingSuperAdmin = await user_model_1.UserModel.findOne({ role: superAdminRole._id });
            if (existingSuperAdmin) {
                await bootstrap_state_model_1.BootstrapStateModel.updateOne({ key: 'initial_setup' }, { initialized: true, initializedAt: new Date(), $unset: { lockedAt: 1 } });
                throw new auth_service_1.AuthError(409, 'راه‌اندازی اولیه قبلاً انجام شده است.');
            }
            const duplicate = await user_model_1.UserModel.findOne({
                $or: [
                    { email: input.email.toLowerCase().trim() },
                    { username: input.username.toLowerCase().trim() },
                    { mobile: input.mobile.trim() },
                ],
            });
            if (duplicate) {
                throw new auth_service_1.AuthError(409, 'کاربری با این مشخصات وجود دارد.');
            }
            const user = await user_model_1.UserModel.create({
                fullName: input.fullName.trim(),
                email: input.email.toLowerCase().trim(),
                mobile: input.mobile.trim(),
                username: input.username.toLowerCase().trim(),
                passwordHash: await argon2_1.default.hash(input.password),
                role: superAdminRole._id,
                status: 'active',
                emailVerified: true,
                mobileVerified: true,
                twoFactorEnabled: false,
                failedLoginCount: 0,
                passwordChangedAt: new Date(),
            });
            await bootstrap_state_model_1.BootstrapStateModel.updateOne({ key: 'initial_setup' }, { initialized: true, initializedAt: new Date(), $unset: { lockedAt: 1 } });
            await audit_service_1.auditService.record({
                action: 'security_event',
                actor: user._id,
                target: user._id,
                ip: input.context.ip,
                userAgent: input.context.userAgent,
                metadata: { event: 'initial_super_admin_created' },
                success: true,
            });
        }
        catch (error) {
            if (!(error instanceof auth_service_1.AuthError && error.statusCode === 409)) {
                await bootstrap_state_model_1.BootstrapStateModel.updateOne({ key: 'initial_setup', initialized: false }, { $unset: { lockedAt: 1 } });
            }
            throw error;
        }
    }
    async ensureSuperAdminRole() {
        const existing = await role_model_1.RoleModel.findOne({ key: 'super_admin' });
        if (existing) {
            return existing;
        }
        const role = await role_model_1.RoleModel.create({
            key: 'super_admin',
            name: 'Super Admin',
            description: 'Initial system owner with full administrative authority.',
            permissions: [],
            isSystem: true,
            isActive: true,
        });
        return role;
    }
}
exports.BootstrapService = BootstrapService;
exports.bootstrapService = new BootstrapService();
