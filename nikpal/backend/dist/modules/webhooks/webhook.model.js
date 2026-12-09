"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WebhookDeliveryModel = exports.WebhookModel = void 0;
const mongoose_1 = require("mongoose");
const webhookSchema = new mongoose_1.Schema({
    merchantId: { type: String, required: true, index: true },
    url: { type: String, required: true, trim: true },
    secret: { type: String, required: true },
    events: [{ type: String, enum: ['payment.success', 'payment.failed', 'payment.pending', 'settlement.completed'], required: true }],
    status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
    description: { type: String, trim: true },
    failureCount: { type: Number, default: 0 },
    lastTriggeredAt: { type: Date },
    lastSuccessAt: { type: Date },
    lastFailureAt: { type: Date },
    lastFailureReason: { type: String },
    createdBy: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User' },
    deletedAt: { type: Date, index: true },
}, { timestamps: true });
webhookSchema.index({ merchantId: 1, status: 1 });
webhookSchema.index({ merchantId: 1, events: 1 });
exports.WebhookModel = (0, mongoose_1.model)('Webhook', webhookSchema);
const webhookDeliverySchema = new mongoose_1.Schema({
    webhookId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Webhook', required: true, index: true },
    merchantId: { type: String, required: true, index: true },
    event: { type: String, required: true },
    url: { type: String, required: true },
    payload: { type: mongoose_1.Schema.Types.Mixed, required: true },
    statusCode: { type: Number },
    responseBody: { type: String },
    error: { type: String },
    durationMs: { type: Number },
    attempt: { type: Number, default: 1 },
    success: { type: Boolean, default: false },
}, { timestamps: true });
webhookDeliverySchema.index({ webhookId: 1, createdAt: -1 });
webhookDeliverySchema.index({ merchantId: 1, createdAt: -1 });
exports.WebhookDeliveryModel = (0, mongoose_1.model)('WebhookDelivery', webhookDeliverySchema);
