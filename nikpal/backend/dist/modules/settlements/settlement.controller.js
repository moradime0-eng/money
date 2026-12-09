"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.settlementController = exports.SettlementController = void 0;
const api_response_1 = require("../../shared/api-response");
const settlement_service_1 = require("./settlement.service");
const settlement_batch_model_1 = require("./settlement-batch.model");
const transaction_model_1 = require("../payment/transaction.model");
class SettlementController {
    async list(req, res) {
        try {
            const page = req.query.page ? Number(req.query.page) : 1;
            const pageSize = req.query.pageSize ? Number(req.query.pageSize) : 20;
            const filter = {};
            if (req.query.merchantId)
                filter.merchantId = String(req.query.merchantId);
            if (req.query.status)
                filter.status = String(req.query.status);
            if (req.query.dateFrom)
                filter.dateFrom = String(req.query.dateFrom);
            if (req.query.dateTo)
                filter.dateTo = String(req.query.dateTo);
            if (req.query.amountMin !== undefined)
                filter.amountMin = Number(req.query.amountMin);
            if (req.query.amountMax !== undefined)
                filter.amountMax = Number(req.query.amountMax);
            const data = await (0, settlement_service_1.listSettlements)(filter, page, pageSize);
            return (0, api_response_1.sendSuccess)(res, 200, 'دسته‌های تسویه دریافت شدند.', data);
        }
        catch (err) {
            return (0, api_response_1.sendError)(res, 500, 'خطای داخلی سرور.');
        }
    }
    async getById(req, res) {
        try {
            const batch = await settlement_batch_model_1.SettlementBatchModel.findById(req.params.id).lean();
            if (!batch)
                return (0, api_response_1.sendError)(res, 404, 'دسته تسویه یافت نشد.');
            return (0, api_response_1.sendSuccess)(res, 200, 'دسته تسویه دریافت شد.', batch);
        }
        catch (err) {
            return (0, api_response_1.sendError)(res, 500, 'خطای داخلی سرور.');
        }
    }
    async getTransactions(req, res) {
        try {
            const batch = await settlement_batch_model_1.SettlementBatchModel.findById(req.params.id).lean();
            if (!batch)
                return (0, api_response_1.sendError)(res, 404, 'دسته تسویه یافت نشد.');
            // First try exact match via settlementBatchId (set during preparation)
            let txs = await transaction_model_1.TransactionModel.find({
                settlementBatchId: String(batch._id),
            }).select('authority amount fee status settlementStatus createdAt paidAt referenceNumber').sort({ createdAt: -1 }).lean();
            // Fallback for older batches that may not have settlementBatchId linked
            if (txs.length === 0) {
                txs = await transaction_model_1.TransactionModel.find({
                    merchantId: batch.merchantId,
                    status: { $in: ['SUCCESS', 'VERIFIED'] },
                    createdAt: {
                        $gte: new Date(batch.businessDate + 'T00:00:00'),
                        $lt: new Date(batch.businessDate + 'T23:59:59'),
                    },
                }).select('authority amount fee status settlementStatus createdAt paidAt referenceNumber').sort({ createdAt: -1 }).lean();
            }
            const totalAmount = txs.reduce((sum, tx) => sum + (tx.amount || 0), 0);
            const totalFee = txs.reduce((sum, tx) => sum + Math.min(tx.fee || 0, tx.amount || 0), 0);
            return (0, api_response_1.sendSuccess)(res, 200, 'تراکنش‌های تسویه دریافت شدند.', {
                transactions: txs,
                totalAmount,
                totalFee,
                totalNet: totalAmount - totalFee,
                count: txs.length,
            });
        }
        catch (err) {
            return (0, api_response_1.sendError)(res, 500, 'خطای داخلی سرور.');
        }
    }
    async summary(req, res) {
        try {
            const data = await (0, settlement_service_1.getSettlementSummary)();
            return (0, api_response_1.sendSuccess)(res, 200, 'خلاصه تسویه دریافت شد.', data);
        }
        catch (err) {
            return (0, api_response_1.sendError)(res, 500, 'خطای داخلی سرور.');
        }
    }
    async runNow(req, res) {
        try {
            const result = await (0, settlement_service_1.runSettlementPreparation)();
            if (result.skipped) {
                return (0, api_response_1.sendSuccess)(res, 200, 'تسویه قبلاً برای این تاریخ آماده شده است.', result);
            }
            return (0, api_response_1.sendSuccess)(res, 200, 'آماده‌سازی تسویه انجام شد.', result);
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : 'Unknown error';
            return (0, api_response_1.sendError)(res, 500, `خطا در اجرای تسویه: ${msg}`);
        }
    }
    async confirm(req, res) {
        try {
            const { referenceNumber, actualSettledAmount } = req.body;
            const result = await (0, settlement_service_1.confirmSettlement)(String(req.params.id), referenceNumber, actualSettledAmount, req.user?.id);
            if (!result.success)
                return (0, api_response_1.sendError)(res, 400, result.message);
            return (0, api_response_1.sendSuccess)(res, 200, result.message);
        }
        catch (err) {
            return (0, api_response_1.sendError)(res, 500, 'خطای داخلی سرور.');
        }
    }
    async reconciliationList(req, res) {
        const data = await (0, settlement_service_1.listReconciliations)({
            merchantId: req.query.merchantId ? String(req.query.merchantId) : undefined,
            status: req.query.status ? String(req.query.status) : undefined,
            dateFrom: req.query.dateFrom ? String(req.query.dateFrom) : undefined,
            dateTo: req.query.dateTo ? String(req.query.dateTo) : undefined,
        }, req.query.page ? Number(req.query.page) : 1, req.query.pageSize ? Number(req.query.pageSize) : 20);
        return (0, api_response_1.sendSuccess)(res, 200, 'فهرست مغایرت‌های تسویه دریافت شد.', data);
    }
    async reconciliationDetails(req, res) {
        const data = await (0, settlement_service_1.getReconciliationDetails)(String(req.params.id));
        if (!data)
            return (0, api_response_1.sendError)(res, 404, 'دسته تسویه یافت نشد.');
        return (0, api_response_1.sendSuccess)(res, 200, 'جزئیات مغایرت تسویه دریافت شد.', data);
    }
    async resolveReconciliation(req, res) {
        const reviewerId = req.user?.id;
        if (!reviewerId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        const result = await (0, settlement_service_1.resolveReconciliation)(String(req.params.id), req.body, reviewerId);
        if (!result.success)
            return (0, api_response_1.sendError)(res, 400, result.message);
        return (0, api_response_1.sendSuccess)(res, 200, result.message);
    }
    async fail(req, res) {
        try {
            const { reason } = req.body;
            const result = await (0, settlement_service_1.failSettlement)(String(req.params.id), reason || 'عدم موفقیت تسویه');
            if (!result.success)
                return (0, api_response_1.sendError)(res, 400, result.message);
            return (0, api_response_1.sendSuccess)(res, 200, result.message);
        }
        catch (err) {
            return (0, api_response_1.sendError)(res, 500, 'خطای داخلی سرور.');
        }
    }
}
exports.SettlementController = SettlementController;
exports.settlementController = new SettlementController();
