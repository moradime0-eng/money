"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SettlementBatchModel = void 0;
const mongoose_1 = require("mongoose");
const settlementBatchSchema = new mongoose_1.Schema({
    merchantId: { type: String, required: true, index: true },
    businessDate: { type: String, required: true }, // 'YYYY-MM-DD'
    amount: { type: Number, required: true, min: 0 },
    totalTransactionFee: { type: Number, default: 0, min: 0 },
    transactionCount: { type: Number, required: true, min: 0 },
    status: {
        type: String,
        enum: ['PREPARED', 'PROCESSING', 'SETTLED', 'FAILED', 'CANCELLED'],
        default: 'PREPARED',
        index: true,
    },
    referenceNumber: { type: String },
    failureReason: { type: String },
    expectedAmount: { type: Number, required: true, min: 0 },
    actualSettledAmount: { type: Number, min: 0 },
    discrepancyAmount: { type: Number },
    reconciliationStatus: {
        type: String,
        enum: ['MATCHED', 'MISMATCH', 'PENDING_REVIEW', 'RESOLVED'],
        index: true,
    },
    mismatchReason: { type: String, trim: true },
    reviewerNotes: { type: String, trim: true },
    reviewResult: { type: String, trim: true },
    reviewedBy: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    settledBy: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User' },
    reconciliationHistory: [
        {
            action: { type: String, enum: ['SETTLEMENT_CONFIRMED', 'REVIEW_RESOLVED'], required: true },
            actorId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User', required: true },
            status: { type: String, enum: ['MATCHED', 'MISMATCH', 'PENDING_REVIEW', 'RESOLVED'], required: true },
            discrepancyAmount: { type: Number, required: true },
            note: { type: String, trim: true },
            createdAt: { type: Date, required: true },
        },
    ],
    processingStartedAt: { type: Date },
    settledAt: { type: Date },
}, { timestamps: true });
settlementBatchSchema.pre('validate', function setExpectedAmount() {
    if (this.isNew || this.isModified('amount'))
        this.expectedAmount = this.amount;
});
// Multiple runs per business day are valid when new or previously failed
// transactions become eligible.
settlementBatchSchema.index({ merchantId: 1, businessDate: 1 });
settlementBatchSchema.index({ status: 1, createdAt: 1 });
exports.SettlementBatchModel = (0, mongoose_1.model)('SettlementBatch', settlementBatchSchema);
