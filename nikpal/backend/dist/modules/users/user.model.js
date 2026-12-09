"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UserModel = void 0;
const mongoose_1 = require("mongoose");
const userSchema = new mongoose_1.Schema({
    fullName: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
    mobile: { type: String, required: true, trim: true, unique: true },
    username: { type: String, required: true, trim: true, lowercase: true, unique: true },
    merchantId: { type: String, index: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Role', required: true, index: true },
    status: { type: String, enum: ['active', 'inactive', 'locked', 'suspended'], default: 'active', index: true },
    avatar: { type: String, trim: true },
    twoFactorEnabled: { type: Boolean, default: false },
    totpSecret: { type: String, select: false },
    emailVerified: { type: Boolean, default: false },
    mobileVerified: { type: Boolean, default: false },
    lastLogin: { type: Date },
    lastLoginIp: { type: String },
    lastLoginDevice: { type: String },
    lastLoginBrowser: { type: String },
    failedLoginCount: { type: Number, default: 0 },
    accountLockedUntil: { type: Date, index: true },
    refreshTokenHash: { type: String, select: false },
    passwordChangedAt: { type: Date },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpiresAt: { type: Date },
    emailVerificationTokenHash: { type: String, select: false },
    mobileVerificationTokenHash: { type: String, select: false },
}, { timestamps: true });
userSchema.index({ email: 1, status: 1 });
userSchema.index({ username: 1, status: 1 });
userSchema.index({ mobile: 1, status: 1 });
userSchema.index({ role: 1, status: 1 });
userSchema.methods.toJSON = function toJSON() {
    const obj = this.toObject();
    delete obj.passwordHash;
    delete obj.refreshTokenHash;
    delete obj.passwordResetTokenHash;
    delete obj.emailVerificationTokenHash;
    delete obj.mobileVerificationTokenHash;
    delete obj.totpSecret;
    return obj;
};
exports.UserModel = (0, mongoose_1.model)('User', userSchema);
