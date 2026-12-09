"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PaymentEventModel = void 0;
const mongoose_1 = require("mongoose");
const paymentEventSchema = new mongoose_1.Schema({
    transactionId: { type: String, required: true, index: true },
    merchantId: { type: String, index: true },
    terminalId: { type: String },
    provider: { type: String },
    eventType: {
        type: String,
        enum: [
            'PAYMENT_CREATED',
            'PAYMENT_REQUEST_SENT',
            'PAYMENT_REQUEST_SUCCESS',
            'PAYMENT_REQUEST_FAILED',
            'REDIRECT_STARTED',
            'CALLBACK_RECEIVED',
            'CALLBACK_FAILED',
            'CALLBACK_INVALID',
            'VERIFY_REQUEST_SENT',
            'VERIFY_SUCCESS',
            'VERIFY_FAILED',
            'PAYMENT_SUCCESS',
            'PAYMENT_FAILED',
            'PAYMENT_CANCELLED',
            'PAYMENT_EXPIRED',
        ],
        required: true,
        index: true,
    },
    status: {
        type: String,
        enum: ['CREATED', 'PAYMENT_REQUESTED', 'REDIRECTED_TO_BANK', 'CALLBACK_RECEIVED', 'VERIFYING', 'VERIFIED', 'SUCCESS', 'REQUEST_FAILED', 'CALLBACK_FAILED', 'VERIFY_FAILED', 'CANCELLED', 'EXPIRED', 'UNKNOWN'],
        index: true,
    },
    providerCode: { type: String },
    providerMessage: { type: String },
    errorType: { type: String },
    errorMessage: { type: String },
    metadata: { type: mongoose_1.Schema.Types.Mixed },
    durationMs: { type: Number },
}, { timestamps: { createdAt: true, updatedAt: false } });
paymentEventSchema.index({ transactionId: 1, createdAt: 1 });
exports.PaymentEventModel = (0, mongoose_1.model)('PaymentEvent', paymentEventSchema);
