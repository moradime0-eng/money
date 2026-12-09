"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MerchantModel = void 0;
const mongoose_1 = require("mongoose");
const noteSchema = new mongoose_1.Schema({
    title: { type: String, required: true },
    content: { type: String, required: true },
    author: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User', required: true },
    deleted: { type: Boolean, default: false },
}, { timestamps: true, _id: true });
const merchantSchema = new mongoose_1.Schema({
    merchantId: { type: String, required: true, unique: true, index: true },
    code: { type: String, required: true, unique: true, index: true },
    businessName: { type: String, required: true, index: true },
    legalName: { type: String, default: '' },
    ownerFullName: { type: String, required: true },
    nationalId: { type: String, index: true, sparse: true },
    registrationNumber: { type: String, default: '' },
    economicCode: { type: String },
    contactPerson: { type: String, required: true },
    mobile: { type: String, required: true, index: true },
    email: { type: String, index: true, sparse: true },
    website: { type: String },
    description: { type: String },
    logo: {
        key: String,
        url: String,
        size: Number,
        contentType: String,
        width: Number,
        height: Number,
    },
    status: { type: String, enum: ['pending', 'kyc_pending', 'active', 'suspended', 'rejected', 'archived'], default: 'pending', index: true },
    riskLevel: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'low', index: true },
    isSandboxEnabled: { type: Boolean, default: false },
    isActive: { type: Boolean, default: false, index: true },
    apiKey: { type: String, unique: true, sparse: true, index: true },
    apiSecretHash: { type: String, select: false },
    apiKeyCreatedAt: { type: Date },
    apiKeyLastUsedAt: { type: Date },
    apiKeyActive: { type: Boolean, default: false, index: true },
    feeProfile: { type: mongoose_1.Schema.Types.ObjectId, ref: 'FeeProfile' },
    settlementProfile: { type: mongoose_1.Schema.Types.ObjectId, ref: 'SettlementProfile' },
    settlementIban: { type: String, trim: true },
    settlementBankName: { type: String, trim: true },
    settlementAccountHolder: { type: String, trim: true },
    defaultGatewayId: { type: String },
    defaultTerminalId: { type: String },
    assignedTerminals: { type: [String], default: [] },
    terminalRoutingMode: { type: String, enum: ['all', 'assigned'], default: 'all' },
    apiKeyCount: { type: Number, default: 0 },
    webhookCount: { type: Number, default: 0 },
    notes: { type: [noteSchema], default: [] },
    tags: { type: [String], default: [] },
    metadata: { type: mongoose_1.Schema.Types.Mixed },
    createdBy: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    updatedBy: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User' },
    deletedAt: { type: Date, index: true },
}, { timestamps: true });
merchantSchema.index({ businessName: 1, nationalId: 1 });
merchantSchema.index({ tags: 1 });
merchantSchema.index({ createdAt: -1 });
merchantSchema.index({ deletedAt: 1 });
exports.MerchantModel = (0, mongoose_1.model)('Merchant', merchantSchema);
