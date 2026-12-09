"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MerchantMongoRepository = void 0;
const mongoose_1 = require("mongoose");
const schema = new mongoose_1.Schema({
    merchantCode: { type: String, required: true, unique: true, index: true },
    businessName: { type: String, required: true, index: true },
    legalName: { type: String, required: true },
    ownerFullName: { type: String, required: true },
    nationalId: { type: String, required: true, index: true },
    registrationNumber: { type: String },
    economicCode: { type: String },
    email: { type: String, required: true, index: true },
    mobile: { type: String, required: true, index: true },
    contactPerson: { type: String, required: true },
    website: { type: String },
    description: { type: String },
    logo: { key: String, url: String, size: Number, contentType: String, width: Number, height: Number },
    status: { type: String, enum: ['pending', 'kyc_pending', 'active', 'suspended', 'rejected', 'archived'], default: 'pending', index: true },
    riskLevel: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'low', index: true },
    isSandboxEnabled: { type: Boolean, default: false },
    isActive: { type: Boolean, default: false },
    tags: { type: [String], default: [] },
    metadata: { type: mongoose_1.Schema.Types.Mixed },
    createdBy: { type: String, required: true },
    updatedBy: { type: String },
    createdAt: { type: Date, default: Date.now, index: true },
    updatedAt: { type: Date },
    deletedAt: { type: Date, index: true, default: null },
}, { timestamps: false });
schema.index({ createdAt: -1 });
const MerchantMongoModel = (0, mongoose_1.model)('MerchantDomain', schema);
function toSnapshot(doc) {
    const { _id, ...rest } = doc.toObject();
    return { id: String(_id), ...rest };
}
class MerchantMongoRepository {
    async create(data) {
        const created = await MerchantMongoModel.create({ ...data, createdAt: new Date(), deletedAt: null });
        return toSnapshot(created);
    }
    async update(id, changes) {
        const updated = await MerchantMongoModel.findByIdAndUpdate(id, { $set: changes }, { new: true });
        return updated ? toSnapshot(updated) : null;
    }
    async findById(id) {
        const doc = await MerchantMongoModel.findById(id);
        return doc ? toSnapshot(doc) : null;
    }
    async findByCode(code) {
        const doc = await MerchantMongoModel.findOne({ merchantCode: code, deletedAt: null });
        return doc ? toSnapshot(doc) : null;
    }
    async findByEmail(email) {
        const doc = await MerchantMongoModel.findOne({ email, deletedAt: null });
        return doc ? toSnapshot(doc) : null;
    }
    async findByNationalId(nationalId) {
        const doc = await MerchantMongoModel.findOne({ nationalId, deletedAt: null });
        return doc ? toSnapshot(doc) : null;
    }
    async list(filter, options) {
        const q = { ...(options.includeDeleted ? {} : { deletedAt: null }) };
        if (filter.q)
            q.businessName = { $regex: filter.q, $options: 'i' };
        if (filter.status)
            q.status = filter.status;
        const [items, total] = await Promise.all([
            MerchantMongoModel.find(q).skip((options.page - 1) * options.pageSize).limit(options.pageSize),
            MerchantMongoModel.countDocuments(q),
        ]);
        return { items: items.map(toSnapshot), total };
    }
    async softDelete(id) {
        const res = await MerchantMongoModel.findByIdAndUpdate(id, { $set: { deletedAt: new Date() } });
        return !!res;
    }
    async restore(id) {
        const res = await MerchantMongoModel.findByIdAndUpdate(id, { $set: { deletedAt: null } });
        return !!res;
    }
    async exists(filter) {
        const doc = await MerchantMongoModel.exists(filter);
        return !!doc;
    }
}
exports.MerchantMongoRepository = MerchantMongoRepository;
