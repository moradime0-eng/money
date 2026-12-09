"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TransactionModel = void 0;
const mongoose_1 = require("mongoose");
const transactionSchema = new mongoose_1.Schema({
    merchantId: { type: String, required: true, index: true },
    gatewayId: { type: String, required: true, index: true },
    terminalId: { type: String, index: true },
    authority: { type: String, required: true, unique: true, index: true },
    merchantOrderId: { type: String, index: true },
    orderId: { type: String, index: true },
    idempotencyKey: { type: String, index: true },
    amount: { type: Number, required: true, min: 0 },
    fee: { type: Number, default: 0, min: 0 },
    status: {
        type: String,
        enum: [
            'CREATED',
            'PAYMENT_REQUESTED',
            'REDIRECTED_TO_BANK',
            'CALLBACK_RECEIVED',
            'VERIFYING',
            'VERIFIED',
            'SUCCESS',
            'REQUEST_FAILED',
            'CALLBACK_FAILED',
            'VERIFY_FAILED',
            'CANCELLED',
            'CANCELED',
            'EXPIRED',
            'UNKNOWN',
            'PENDING',
            'FAILED',
        ],
        default: 'CREATED',
        index: true,
    },
    settlementStatus: {
        type: String,
        enum: ['UNSETTLED', 'SETTLING', 'SETTLED'],
        default: 'UNSETTLED',
        index: true,
    },
    settlementBatchId: { type: String, index: true },
    paymentUrl: { type: String },
    callbackUrl: { type: String, required: true },
    resultRedirectUrl: { type: String },
    description: { type: String },
    referenceNumber: { type: String, index: true },
    gatewayTrackingCode: { type: String },
    paidAt: { type: Date },
}, { timestamps: true });
// Compound indexes for settlement queries
transactionSchema.index({ settlementStatus: 1, createdAt: 1 });
transactionSchema.index({ merchantId: 1, settlementStatus: 1 });
transactionSchema.index({ settlementBatchId: 1 });
transactionSchema.index({ orderId: 1 }, { unique: true, sparse: true });
transactionSchema.index({ merchantId: 1, idempotencyKey: 1 }, { unique: true, sparse: true });
exports.TransactionModel = (0, mongoose_1.model)('Transaction', transactionSchema);
