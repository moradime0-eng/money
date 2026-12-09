"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationModel = void 0;
const mongoose_1 = require("mongoose");
const notificationSchema = new mongoose_1.Schema({
    merchantId: { type: String, required: true, index: true },
    userId: { type: String },
    type: { type: String, enum: ['payment.success', 'payment.failed', 'settlement.completed', 'system', 'info'], required: true },
    title: { type: String, required: true },
    body: { type: String, required: true },
    metadata: { type: mongoose_1.Schema.Types.Mixed },
    status: { type: String, enum: ['unread', 'read'], default: 'unread', index: true },
    readAt: { type: Date },
}, { timestamps: true });
notificationSchema.index({ merchantId: 1, status: 1, createdAt: -1 });
exports.NotificationModel = (0, mongoose_1.model)('Notification', notificationSchema);
