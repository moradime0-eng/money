"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuditLogModel = void 0;
const mongoose_1 = require("mongoose");
const auditLogSchema = new mongoose_1.Schema({
    action: { type: String, required: true, index: true },
    actor: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User', index: true },
    target: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User', index: true },
    ip: { type: String },
    userAgent: { type: String },
    metadata: { type: mongoose_1.Schema.Types.Mixed },
    success: { type: Boolean, required: true, index: true },
}, { timestamps: true });
auditLogSchema.index({ createdAt: -1, action: 1 });
exports.AuditLogModel = (0, mongoose_1.model)('AuditLog', auditLogSchema);
