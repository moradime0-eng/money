"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runSettlementPreparation = runSettlementPreparation;
exports.confirmSettlement = confirmSettlement;
exports.getReconciliationDetails = getReconciliationDetails;
exports.listReconciliations = listReconciliations;
exports.resolveReconciliation = resolveReconciliation;
exports.failSettlement = failSettlement;
exports.listSettlements = listSettlements;
exports.getSettlementSummary = getSettlementSummary;
const mongoose_1 = require("mongoose");
const transaction_model_1 = require("../payment/transaction.model");
const merchant_model_1 = require("../merchants/merchant.model");
const settlement_batch_model_1 = require("./settlement-batch.model");
const config_1 = require("../../platform/config/config");
const logger_1 = require("../../platform/logging/logger");
/**
 * Returns today's business date string (YYYY-MM-DD) in the configured timezone.
 */
function getBusinessDate(timezone) {
    const tz = timezone ?? (0, config_1.getConfig)().settlement.timezone;
    const now = new Date();
    return now.toLocaleDateString('en-CA', { timeZone: tz }); // en-CA gives YYYY-MM-DD
}
/**
 * Returns start/end Date objects for the given business date in the configured timezone.
 */
function getBusinessDateRange(businessDate, timezone) {
    const tz = timezone ?? (0, config_1.getConfig)().settlement.timezone;
    const start = new Date(`${businessDate}T00:00:00.000`);
    const end = new Date(`${businessDate}T23:59:59.999`);
    // Adjust for timezone offset
    const offset = getTimezoneOffset(tz, start);
    start.setTime(start.getTime() + offset);
    end.setTime(end.getTime() + offset);
    return { start, end };
}
function getTimezoneOffset(tz, date) {
    const utcStr = date.toLocaleString('en-US', { timeZone: 'UTC' });
    const tzStr = date.toLocaleString('en-US', { timeZone: tz });
    return new Date(tzStr).getTime() - new Date(utcStr).getTime();
}
/**
 * Core settlement preparation service.
 * Both the scheduled job and the manual run call this method.
 */
async function runSettlementPreparation(overrideDate) {
    const cfg = (0, config_1.getConfig)();
    const businessDate = overrideDate ?? getBusinessDate(cfg.settlement.timezone);
    logger_1.appLog.info('Settlement preparation started', {
        job: 'prepare_daily_settlements',
        businessDate,
    });
    // Include all historical unsettled transactions. The batch date identifies
    // this run; it must not prevent older successful payments from settling.
    const eligibleTransactions = await transaction_model_1.TransactionModel.find({
        status: { $in: ['SUCCESS', 'VERIFIED'] },
        settlementStatus: 'UNSETTLED',
    }).lean();
    logger_1.appLog.info('Eligible transactions found', {
        job: 'prepare_daily_settlements',
        businessDate,
        count: eligibleTransactions.length,
    });
    if (eligibleTransactions.length === 0) {
        logger_1.appLog.info('No eligible transactions for settlement', {
            job: 'prepare_daily_settlements',
            businessDate,
        });
        return {
            businessDate,
            eligibleCount: 0,
            merchantCount: 0,
            batches: [],
            skipped: false,
        };
    }
    // Group by merchantId
    // amount = sum of transaction amounts (what customers paid = gross)
    // totalFee = sum of gateway fees deducted by the bank
    const merchantMap = new Map();
    for (const tx of eligibleTransactions) {
        const existing = merchantMap.get(tx.merchantId) ?? {
            amount: 0,
            totalFee: 0,
            count: 0,
            txIds: [],
        };
        existing.amount += tx.amount;
        existing.totalFee += tx.fee || 0;
        existing.count += 1;
        existing.txIds.push(String(tx._id));
        merchantMap.set(tx.merchantId, existing);
    }
    logger_1.appLog.info('Merchants found for settlement', {
        job: 'prepare_daily_settlements',
        businessDate,
        merchantCount: merchantMap.size,
    });
    // Resolve merchant business names
    const merchantIds = Array.from(merchantMap.keys());
    const merchants = await merchant_model_1.MerchantModel.find({
        merchantId: { $in: merchantIds },
    })
        .select('merchantId businessName')
        .lean();
    const merchantNameMap = new Map(merchants.map((m) => [m.merchantId, m.businessName]));
    const batches = [];
    // Create one batch per merchant
    for (const [merchantId, data] of merchantMap) {
        const businessName = merchantNameMap.get(merchantId) ?? merchantId;
        logger_1.appLog.info('Creating settlement batch', {
            job: 'prepare_daily_settlements',
            businessDate,
            merchantId,
            businessName,
            transactionCount: data.count,
            amount: data.amount,
        });
        // Create batch
        const batch = await settlement_batch_model_1.SettlementBatchModel.create({
            merchantId,
            businessDate,
            amount: data.amount,
            totalTransactionFee: data.totalFee,
            expectedAmount: data.amount,
            transactionCount: data.count,
            status: 'PREPARED',
        });
        // Update transactions to SETTLING and link to batch
        await transaction_model_1.TransactionModel.updateMany({ _id: { $in: data.txIds.map((id) => new mongoose_1.Types.ObjectId(id)) } }, {
            $set: {
                settlementStatus: 'SETTLING',
                settlementBatchId: String(batch._id),
            },
        });
        batches.push({
            merchantId,
            businessName,
            transactionCount: data.count,
            amount: data.amount,
        });
    }
    logger_1.appLog.info('Settlement preparation completed', {
        job: 'prepare_daily_settlements',
        businessDate,
        batchesCreated: batches.length,
    });
    return {
        businessDate,
        eligibleCount: eligibleTransactions.length,
        merchantCount: merchantMap.size,
        batches,
        skipped: false,
    };
}
/**
 * Confirm a settlement batch (operator confirms manual bank transfer).
 */
async function confirmSettlement(batchId, referenceNumber, actualSettledAmount, actorId) {
    const batch = await settlement_batch_model_1.SettlementBatchModel.findById(batchId);
    if (!batch) {
        return { success: false, message: 'دسته تسویه یافت نشد.' };
    }
    if (batch.status !== 'PREPARED' && batch.status !== 'PROCESSING') {
        return {
            success: false,
            message: 'این دسته تسویه قابل تایید نیست.',
        };
    }
    // Update batch
    batch.status = 'SETTLED';
    batch.settledAt = new Date();
    batch.settledBy = actorId ? new mongoose_1.Types.ObjectId(actorId) : undefined;
    if (referenceNumber)
        batch.referenceNumber = referenceNumber;
    const actualAmount = actualSettledAmount ?? batch.expectedAmount ?? batch.amount;
    const discrepancyAmount = actualAmount - batch.amount;
    const reconciliationStatus = discrepancyAmount === 0 ? 'MATCHED' : 'PENDING_REVIEW';
    batch.expectedAmount = batch.amount;
    batch.actualSettledAmount = actualAmount;
    batch.discrepancyAmount = discrepancyAmount;
    batch.reconciliationStatus = reconciliationStatus;
    if (actorId) {
        batch.reconciliationHistory = [
            ...(batch.reconciliationHistory ?? []),
            {
                action: 'SETTLEMENT_CONFIRMED',
                actorId: new mongoose_1.Types.ObjectId(actorId),
                status: reconciliationStatus,
                discrepancyAmount,
                createdAt: new Date(),
            },
        ];
    }
    await batch.save();
    // Update transactions
    await transaction_model_1.TransactionModel.updateMany({ settlementBatchId: String(batch._id) }, { $set: { settlementStatus: 'SETTLED' } });
    logger_1.appLog.info('Settlement confirmed', {
        batchId,
        merchantId: batch.merchantId,
        businessDate: batch.businessDate,
        amount: batch.amount,
    });
    return { success: true, message: 'تسویه با موفقیت تایید شد.' };
}
async function getReconciliationDetails(batchId) {
    const batch = await settlement_batch_model_1.SettlementBatchModel.findById(batchId).lean();
    if (!batch)
        return null;
    const transactions = await transaction_model_1.TransactionModel.find({ settlementBatchId: batchId }).lean();
    return { batch, transactions };
}
async function listReconciliations(filter, page = 1, pageSize = 20) {
    const query = { status: 'SETTLED' };
    if (filter.merchantId)
        query.merchantId = { $in: String(filter.merchantId).split(',').map((id) => id.trim()).filter(Boolean) };
    if (filter.status)
        query.reconciliationStatus = filter.status;
    if (filter.dateFrom || filter.dateTo) {
        query.businessDate = {
            ...(filter.dateFrom ? { $gte: filter.dateFrom } : {}),
            ...(filter.dateTo ? { $lte: filter.dateTo } : {}),
        };
    }
    const [items, total] = await Promise.all([
        settlement_batch_model_1.SettlementBatchModel.find(query).sort({ settledAt: -1, createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
        settlement_batch_model_1.SettlementBatchModel.countDocuments(query),
    ]);
    return { items, total, page, pageSize };
}
async function resolveReconciliation(batchId, input, reviewerId) {
    const batch = await settlement_batch_model_1.SettlementBatchModel.findById(batchId);
    if (!batch)
        return { success: false, message: 'دسته تسویه یافت نشد.' };
    if (batch.status !== 'SETTLED' || batch.reconciliationStatus !== 'PENDING_REVIEW') {
        return { success: false, message: 'این مغایرت در انتظار بررسی نیست.' };
    }
    batch.mismatchReason = input.mismatchReason;
    batch.reviewerNotes = input.reviewerNotes;
    batch.reviewResult = input.reviewResult;
    batch.reviewedBy = new mongoose_1.Types.ObjectId(reviewerId);
    batch.reviewedAt = new Date();
    batch.reconciliationStatus = 'RESOLVED';
    batch.reconciliationHistory = [
        ...(batch.reconciliationHistory ?? []),
        {
            action: 'REVIEW_RESOLVED',
            actorId: new mongoose_1.Types.ObjectId(reviewerId),
            status: 'RESOLVED',
            discrepancyAmount: batch.discrepancyAmount ?? 0,
            note: input.reviewResult,
            createdAt: new Date(),
        },
    ];
    await batch.save();
    logger_1.appLog.info('Settlement reconciliation resolved', { batchId, reviewerId });
    return { success: true, message: 'مغایرت با موفقیت تعیین تکلیف شد.' };
}
/**
 * Mark a settlement batch as failed/cancelled.
 * Returns transactions to UNSETTLED.
 */
async function failSettlement(batchId, reason) {
    const batch = await settlement_batch_model_1.SettlementBatchModel.findById(batchId);
    if (!batch) {
        return { success: false, message: 'دسته تسویه یافت نشد.' };
    }
    if (batch.status === 'SETTLED' || batch.status === 'CANCELLED') {
        return {
            success: false,
            message: 'این دسته تسویه قابل لغو نیست.',
        };
    }
    // Update batch
    batch.status = 'FAILED';
    batch.failureReason = reason;
    await batch.save();
    // Return transactions to UNSETTLED
    await transaction_model_1.TransactionModel.updateMany({ settlementBatchId: String(batch._id) }, {
        $set: { settlementStatus: 'UNSETTLED' },
        $unset: { settlementBatchId: '' },
    });
    logger_1.appLog.info('Settlement failed', {
        batchId,
        merchantId: batch.merchantId,
        businessDate: batch.businessDate,
        reason,
    });
    return { success: true, message: 'تسویه ناموفق ثبت شد.' };
}
/**
 * List settlement batches with filters.
 */
async function listSettlements(filter, page = 1, pageSize = 20) {
    const query = {};
    if (filter.merchantId) {
        const ids = String(filter.merchantId)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        query.merchantId = ids.length === 1 ? ids[0] : { $in: ids };
    }
    if (filter.status)
        query.status = filter.status;
    if (filter.dateFrom)
        query.businessDate = { ...query.businessDate, $gte: filter.dateFrom };
    if (filter.dateTo)
        query.businessDate = { ...query.businessDate, $lte: filter.dateTo };
    if (filter.amountMin !== undefined)
        query.amount = { ...query.amount, $gte: filter.amountMin };
    if (filter.amountMax !== undefined)
        query.amount = { ...query.amount, $lte: filter.amountMax };
    const [items, total] = await Promise.all([
        settlement_batch_model_1.SettlementBatchModel.find(query)
            .sort({ createdAt: -1 })
            .skip((page - 1) * pageSize)
            .limit(pageSize)
            .lean(),
        settlement_batch_model_1.SettlementBatchModel.countDocuments(query),
    ]);
    return { items, total, page, pageSize };
}
/**
 * Get settlement summary counts.
 */
async function getSettlementSummary(businessDate) {
    const date = businessDate ?? getBusinessDate();
    const [prepared, processing, settledToday, pendingAmount] = await Promise.all([
        settlement_batch_model_1.SettlementBatchModel.countDocuments({ status: 'PREPARED', businessDate: date }),
        settlement_batch_model_1.SettlementBatchModel.countDocuments({ status: 'PROCESSING', businessDate: date }),
        settlement_batch_model_1.SettlementBatchModel.countDocuments({ status: 'SETTLED', businessDate: date }),
        transaction_model_1.TransactionModel.aggregate([
            { $match: { settlementStatus: 'UNSETTLED', status: { $in: ['SUCCESS', 'VERIFIED'] } } },
            { $group: { _id: null, total: { $sum: '$amount' } } },
        ]),
    ]);
    return {
        prepared,
        processing,
        settledToday,
        pendingAmount: pendingAmount[0]?.total ?? 0,
    };
}
