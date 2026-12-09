"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.merchantService = exports.MerchantService = void 0;
const mongoose_1 = require("mongoose");
const merchant_model_1 = require("./merchant.model");
const config_1 = require("../../platform/config/config");
const audit_service_1 = require("../audit/audit.service");
const merchant_counter_model_1 = require("./merchant-counter.model");
const role_model_1 = require("../roles/role.model");
const user_model_1 = require("../users/user.model");
const crypto_1 = __importDefault(require("crypto"));
const argon2_1 = __importDefault(require("argon2"));
function pad(n, width) {
    const s = n.toString();
    return s.length >= width ? s : '0'.repeat(width - s.length) + s;
}
class MerchantService {
    async generateApiKey() {
        for (;;) {
            const apiKey = `nkp_${crypto_1.default.randomBytes(24).toString('base64url')}`;
            if (!(await merchant_model_1.MerchantModel.exists({ apiKey })))
                return apiKey;
        }
    }
    async generateCode() {
        const cfg = (0, config_1.getConfig)();
        const counter = await merchant_counter_model_1.MerchantCounterModel.findOneAndUpdate({ key: 'merchant_code' }, { $inc: { seq: 1 }, $setOnInsert: { key: 'merchant_code' } }, { upsert: true, new: true });
        const code = `${cfg.merchant.codePrefix}${pad(counter.seq, cfg.merchant.codePadLength)}`;
        return code;
    }
    async list(filter, page = 1, pageSize = 20, sort = { createdAt: -1 }) {
        const query = { deletedAt: { $exists: false } };
        if (filter.q)
            query.$or = [{ businessName: { $regex: filter.q, $options: 'i' } }, { code: { $regex: filter.q, $options: 'i' } }, { contactPerson: { $regex: filter.q, $options: 'i' } }];
        if (filter.code)
            query.code = filter.code;
        if (filter.status)
            query.status = filter.status;
        if (filter.riskLevel)
            query.riskLevel = filter.riskLevel;
        if (filter.tags)
            query.tags = { $in: Array.isArray(filter.tags) ? filter.tags : String(filter.tags).split(',').map((t) => t.trim()).filter(Boolean) };
        if (filter.createdBy)
            query.createdBy = new mongoose_1.Types.ObjectId(filter.createdBy);
        if (filter.from || filter.to)
            query.createdAt = { ...(filter.from ? { $gte: new Date(filter.from) } : {}), ...(filter.to ? { $lte: new Date(filter.to) } : {}) };
        const [items, total] = await Promise.all([
            merchant_model_1.MerchantModel.find(query).sort(sort).skip((page - 1) * pageSize).limit(pageSize).lean(),
            merchant_model_1.MerchantModel.countDocuments(query),
        ]);
        return { items, total, page, pageSize };
    }
    async getById(id) {
        return merchant_model_1.MerchantModel.findOne({ _id: id, deletedAt: { $exists: false } });
    }
    async resolveMerchant(id) {
        // Try by _id first, then fall back to merchantId (custom field)
        let merchant = await merchant_model_1.MerchantModel.findOne({ _id: id, deletedAt: { $exists: false } });
        if (!merchant) {
            merchant = await merchant_model_1.MerchantModel.findOne({ merchantId: id, deletedAt: { $exists: false } });
        }
        return merchant;
    }
    async getMerchantAccount(id) {
        const merchant = await this.resolveMerchant(id);
        if (!merchant)
            return null;
        return user_model_1.UserModel.findOne({ merchantId: merchant.merchantId }).populate('role').lean();
    }
    async createMerchantAccount(id, input, actorId) {
        const merchant = await this.resolveMerchant(id);
        if (!merchant)
            throw new Error('پذیرنده یافت نشد.');
        if (!input.username || input.username.trim().length < 3)
            throw new Error('نام کاربری باید حداقل ۳ کاراکتر باشد.');
        if (input.password !== input.confirmPassword)
            throw new Error('تأیید رمز عبور مطابقت ندارد.');
        if (input.password.length < 8)
            throw new Error('رمز عبور باید حداقل ۸ کاراکتر باشد.');
        const normalizedUsername = input.username.trim().toLowerCase();
        const exists = await user_model_1.UserModel.exists({ username: normalizedUsername });
        if (exists)
            throw new Error('این نام کاربری قبلاً ثبت شده است.');
        let merchantRole = await role_model_1.RoleModel.findOne({ key: 'merchant' });
        if (!merchantRole) {
            merchantRole = await role_model_1.RoleModel.create({
                key: 'merchant',
                name: 'Merchant',
                description: 'Merchant portal account with access to own transactions and settlements.',
                permissions: [],
                isSystem: true,
                isActive: true,
            });
        }
        const user = await user_model_1.UserModel.create({
            fullName: merchant.ownerFullName || merchant.businessName,
            email: merchant.email,
            mobile: merchant.mobile,
            username: normalizedUsername,
            passwordHash: await argon2_1.default.hash(input.password),
            merchantId: merchant.merchantId,
            role: merchantRole._id,
            status: 'active',
            twoFactorEnabled: false,
            emailVerified: true,
            mobileVerified: true,
            failedLoginCount: 0,
            lastLogin: undefined,
        });
        await audit_service_1.auditService.record({
            action: 'security_event',
            actor: new mongoose_1.Types.ObjectId(actorId),
            target: merchant._id,
            metadata: { event: 'merchant_account_created', username: normalizedUsername },
            success: true,
        });
        const safeUser = user.toObject ? user.toObject() : user;
        delete safeUser.passwordHash;
        delete safeUser.refreshTokenHash;
        return safeUser;
    }
    async changeMerchantAccountPassword(id, input, actorId) {
        const merchant = await this.resolveMerchant(id);
        if (!merchant)
            throw new Error('پذیرنده یافت نشد.');
        const user = await user_model_1.UserModel.findOne({ merchantId: merchant.merchantId }).select('+passwordHash');
        if (!user)
            throw new Error('حساب کاربری پنل پذیرنده یافت نشد.');
        if (input.password !== input.confirmPassword)
            throw new Error('تأیید رمز عبور مطابقت ندارد.');
        if (input.password.length < 8)
            throw new Error('رمز عبور باید حداقل ۸ کاراکتر باشد.');
        user.passwordHash = await argon2_1.default.hash(input.password);
        user.refreshTokenHash = undefined;
        user.passwordChangedAt = new Date();
        await user.save();
        await audit_service_1.auditService.record({
            action: 'security_event',
            actor: new mongoose_1.Types.ObjectId(actorId),
            target: user._id,
            metadata: { event: 'merchant_password_changed' },
            success: true,
        });
        return { success: true };
    }
    async toggleMerchantAccount(id, isActive, actorId) {
        const merchant = await this.resolveMerchant(id);
        if (!merchant)
            throw new Error('پذیرنده یافت نشد.');
        const user = await user_model_1.UserModel.findOne({ merchantId: merchant.merchantId });
        if (!user)
            throw new Error('حساب کاربری پنل پذیرنده یافت نشد.');
        user.status = isActive ? 'active' : 'inactive';
        await user.save();
        await audit_service_1.auditService.record({
            action: 'security_event',
            actor: new mongoose_1.Types.ObjectId(actorId),
            target: user._id,
            metadata: { event: 'merchant_account_status_changed', isActive },
            success: true,
        });
        const safeUser = user.toObject ? user.toObject() : user;
        delete safeUser.passwordHash;
        delete safeUser.refreshTokenHash;
        return safeUser;
    }
    async create(data, actorId) {
        await this.ensureUnique(data);
        const code = await this.generateCode();
        const doc = await merchant_model_1.MerchantModel.create({
            merchantId: new mongoose_1.Types.ObjectId().toString(),
            code,
            businessName: data.businessName,
            legalName: data.legalName,
            ownerFullName: data.ownerFullName || data.contactPerson,
            nationalId: data.nationalId,
            registrationNumber: data.registrationNumber,
            economicCode: data.economicCode,
            contactPerson: data.contactPerson,
            mobile: data.mobile,
            email: data.email,
            website: data.website,
            description: data.description,
            status: 'pending',
            riskLevel: data.riskLevel || 'low',
            isSandboxEnabled: Boolean(data.isSandboxEnabled),
            isActive: false,
            tags: data.tags || [],
            metadata: data.metadata || {},
            apiKeyCount: 0,
            webhookCount: 0,
            createdBy: new mongoose_1.Types.ObjectId(actorId),
        });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: doc._id, metadata: { event: 'merchant_created', code }, success: true });
        return doc;
    }
    async generateApiCredentials(id, actorId) {
        const merchant = await merchant_model_1.MerchantModel.findOne({ _id: id, deletedAt: { $exists: false } });
        if (!merchant)
            return null;
        const apiKey = await this.generateApiKey();
        const apiSecret = crypto_1.default.randomBytes(32).toString('base64url');
        merchant.apiKey = apiKey;
        merchant.apiSecretHash = await argon2_1.default.hash(apiSecret);
        merchant.apiKeyCreatedAt = new Date();
        merchant.apiKeyLastUsedAt = undefined;
        merchant.apiKeyActive = true;
        merchant.apiKeyCount = (merchant.apiKeyCount || 0) + 1;
        merchant.updatedBy = new mongoose_1.Types.ObjectId(actorId);
        await merchant.save();
        await audit_service_1.auditService.record({
            action: 'security_event',
            actor: new mongoose_1.Types.ObjectId(actorId),
            target: merchant._id,
            metadata: { event: 'merchant_api_credentials_generated', apiKey },
            success: true,
        });
        return {
            merchant: {
                _id: merchant._id,
                merchantId: merchant.merchantId,
                businessName: merchant.businessName,
                apiKey: merchant.apiKey,
                apiKeyCreatedAt: merchant.apiKeyCreatedAt,
                apiKeyLastUsedAt: merchant.apiKeyLastUsedAt,
                apiKeyActive: merchant.apiKeyActive,
                apiKeyCount: merchant.apiKeyCount,
            },
            apiSecret,
        };
    }
    async update(id, data, actorId) {
        const before = await merchant_model_1.MerchantModel.findOne({ _id: id, deletedAt: { $exists: false } });
        if (!before)
            return null;
        await this.ensureUnique(data, id);
        delete data.code;
        delete data.merchantId;
        delete data.apiKey;
        delete data.apiSecretHash;
        delete data.apiKeyCreatedAt;
        delete data.apiKeyLastUsedAt;
        delete data.apiKeyActive;
        delete data.apiKeyCount;
        const updated = await merchant_model_1.MerchantModel.findByIdAndUpdate(id, { $set: { ...data, updatedBy: new mongoose_1.Types.ObjectId(actorId) } }, { new: true });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: new mongoose_1.Types.ObjectId(id), metadata: { event: 'merchant_updated' }, success: true });
        return updated;
    }
    async patchStatus(id, status, reason, actorId) {
        const current = await merchant_model_1.MerchantModel.findOne({ _id: id, deletedAt: { $exists: false } });
        if (!current)
            return null;
        if (current.status === 'archived' && status === 'active') {
            throw new Error('پذیرنده آرشیو شده نمی‌تواند مستقیم فعال شود.');
        }
        if (current.status === 'rejected' && status === 'active') {
            throw new Error('پذیرنده رد شده برای فعال‌سازی نیاز به بازبینی دستی دارد.');
        }
        const updated = await merchant_model_1.MerchantModel.findByIdAndUpdate(id, { $set: { status, isActive: status === 'active', updatedBy: new mongoose_1.Types.ObjectId(actorId) } }, { new: true });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: new mongoose_1.Types.ObjectId(id), metadata: { event: 'merchant_status_changed', status, reason }, success: true });
        return updated;
    }
    async softDelete(id, actorId) {
        const updated = await merchant_model_1.MerchantModel.findOneAndUpdate({ _id: id, deletedAt: { $exists: false } }, { $set: { deletedAt: new Date(), isActive: false, updatedBy: new mongoose_1.Types.ObjectId(actorId) } }, { new: true });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: new mongoose_1.Types.ObjectId(id), metadata: { event: 'merchant_deleted' }, success: true });
        return updated;
    }
    async listNotes(id) {
        const doc = await merchant_model_1.MerchantModel.findOne({ _id: id, deletedAt: { $exists: false } }, { notes: 1 });
        return doc?.notes?.filter((n) => !n.deleted) ?? [];
    }
    async addNote(id, note) {
        const _id = new mongoose_1.Types.ObjectId();
        await merchant_model_1.MerchantModel.findByIdAndUpdate(id, { $push: { notes: { _id, title: note.title, content: note.content, author: new mongoose_1.Types.ObjectId(note.author) } } });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(note.author), target: new mongoose_1.Types.ObjectId(id), metadata: { event: 'merchant_note_added' }, success: true });
        return _id.toString();
    }
    async updateNote(id, noteId, changes, actorId) {
        await merchant_model_1.MerchantModel.updateOne({ _id: id, 'notes._id': noteId }, { $set: { 'notes.$.title': changes.title, 'notes.$.content': changes.content } });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: new mongoose_1.Types.ObjectId(id), metadata: { event: 'merchant_note_updated' }, success: true });
    }
    async removeNote(id, noteId, actorId) {
        await merchant_model_1.MerchantModel.updateOne({ _id: id, 'notes._id': noteId }, { $set: { 'notes.$.deleted': true } });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: new mongoose_1.Types.ObjectId(id), metadata: { event: 'merchant_note_deleted' }, success: true });
    }
    async getTimeline(id) {
        const logs = await audit_service_1.auditService.query({ target: new mongoose_1.Types.ObjectId(id), limit: 50 });
        const eventLabels = {
            merchant_created: 'ایجاد پذیرنده',
            merchant_updated: 'بروزرسانی اطلاعات',
            merchant_status_changed: 'تغییر وضعیت',
            merchant_deleted: 'حذف پذیرنده',
            merchant_note_added: 'افزودن یادداشت',
            merchant_note_updated: 'بروزرسانی یادداشت',
            merchant_note_deleted: 'حذف یادداشت',
        };
        return logs.map((log) => ({
            type: log.metadata?.event ?? log.action,
            title: eventLabels[log.metadata?.event] ?? log.action,
            at: log.createdAt,
            actor: String(log.actor ?? 'system'),
            metadata: log.metadata,
        }));
    }
    async ensureUnique(data, excludeId) {
        const cfg = (0, config_1.getConfig)();
        const base = excludeId ? { _id: { $ne: new mongoose_1.Types.ObjectId(excludeId) }, deletedAt: { $exists: false } } : { deletedAt: { $exists: false } };
        if (data.nationalId && await merchant_model_1.MerchantModel.exists({ ...base, nationalId: data.nationalId })) {
            throw new Error('شناسه ملی تکراری است.');
        }
        if (!cfg.merchant.allowDuplicateEmail && data.email && await merchant_model_1.MerchantModel.exists({ ...base, email: data.email })) {
            throw new Error('ایمیل پذیرنده تکراری است.');
        }
        if (data.businessName && await merchant_model_1.MerchantModel.exists({ ...base, businessName: data.businessName })) {
            throw new Error('نام کسب و کار تکراری است.');
        }
    }
}
exports.MerchantService = MerchantService;
exports.merchantService = new MerchantService();
