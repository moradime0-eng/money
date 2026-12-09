"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.merchantPortalRouter = void 0;
const express_1 = require("express");
const express_validator_1 = require("express-validator");
const exceljs_1 = __importDefault(require("exceljs"));
const async_handler_1 = require("../../shared/async-handler");
const validation_1 = require("../../shared/validation");
const auth_middleware_1 = require("../auth/auth.middleware");
const transaction_model_1 = require("../payment/transaction.model");
const settlement_batch_model_1 = require("../settlements/settlement-batch.model");
const merchant_model_1 = require("../merchants/merchant.model");
const gateway_model_1 = require("../gateways/gateway.model");
const terminal_routing_service_1 = require("../gateways/terminal-routing.service");
const merchant_service_1 = require("../merchants/merchant.service");
const payment_service_1 = require("../payment/payment.service");
const api_response_1 = require("../../shared/api-response");
exports.merchantPortalRouter = (0, express_1.Router)();
exports.merchantPortalRouter.use(auth_middleware_1.authGuard);
exports.merchantPortalRouter.use(auth_middleware_1.merchantGuard);
exports.merchantPortalRouter.get('/dashboard', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId) {
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    }
    const period = String(req.query.period || 'all');
    let dateFilter = {};
    const now = new Date();
    if (period === 'today') {
        const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        dateFilter = { createdAt: { $gte: startOfDay } };
    }
    else if (period === 'week') {
        const startOfWeek = new Date(now);
        startOfWeek.setDate(now.getDate() - 7);
        dateFilter = { createdAt: { $gte: startOfWeek } };
    }
    else if (period === 'month') {
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        dateFilter = { createdAt: { $gte: startOfMonth } };
    }
    else if (period === 'year') {
        const startOfYear = new Date(now.getFullYear(), 0, 1);
        dateFilter = { createdAt: { $gte: startOfYear } };
    }
    const baseMatch = { merchantId };
    const periodMatch = { ...baseMatch, ...dateFilter };
    const [availableForSettlementAgg, settledAmountAgg, successfulTransactions, failedTransactions, recent,] = await Promise.all([
        transaction_model_1.TransactionModel.aggregate([
            { $match: { ...periodMatch, status: { $in: ['SUCCESS', 'VERIFIED'] }, settlementStatus: { $in: ['UNSETTLED', 'SETTLING'] } } },
            { $group: { _id: null, total: { $sum: '$amount' } } },
        ]),
        transaction_model_1.TransactionModel.aggregate([
            { $match: { ...periodMatch, settlementStatus: 'SETTLED' } },
            { $group: { _id: null, total: { $sum: '$amount' } } },
        ]),
        transaction_model_1.TransactionModel.countDocuments({ ...periodMatch, status: 'SUCCESS' }),
        transaction_model_1.TransactionModel.countDocuments({ ...periodMatch, status: { $in: ['FAILED', 'CANCELED', 'CANCELLED', 'VERIFY_FAILED', 'REQUEST_FAILED'] } }),
        transaction_model_1.TransactionModel.find(baseMatch).sort({ createdAt: -1 }).limit(10).lean(),
    ]);
    const dashboardSummary = {
        availableForSettlement: availableForSettlementAgg[0]?.total ?? 0,
        settledAmount: settledAmountAgg[0]?.total ?? 0,
        successfulTransactions: successfulTransactions ?? 0,
        failedTransactions: failedTransactions ?? 0,
    };
    return (0, api_response_1.sendSuccess)(res, 200, 'داشبورد پذیرنده دریافت شد.', {
        summary: dashboardSummary,
        transactions: recent,
        period,
    });
}));
exports.merchantPortalRouter.get('/transactions', [
    (0, express_validator_1.query)('page').optional().isInt({ min: 1 }),
    (0, express_validator_1.query)('pageSize').optional().isInt({ min: 1, max: 100 }),
    (0, express_validator_1.query)('status').optional().isString(),
    (0, express_validator_1.query)('settlementStatus').optional().isString(),
    (0, express_validator_1.query)('amountMin').optional().isFloat({ min: 0 }),
    (0, express_validator_1.query)('amountMax').optional().isFloat({ min: 0 }),
    (0, express_validator_1.query)('from').optional().isISO8601(),
    (0, express_validator_1.query)('to').optional().isISO8601(),
    (0, express_validator_1.query)('orderId').optional().isString(),
    (0, express_validator_1.query)('paymentId').optional().isString(),
], validation_1.validateRequest, (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId) {
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    }
    const page = Number(req.query.page ?? 1);
    const pageSize = Number(req.query.pageSize ?? 20);
    const queryFilters = { merchantId };
    if (req.query.status)
        queryFilters.status = String(req.query.status);
    if (req.query.settlementStatus)
        queryFilters.settlementStatus = String(req.query.settlementStatus);
    if (req.query.amountMin !== undefined)
        queryFilters.amount = { ...queryFilters.amount, $gte: Number(req.query.amountMin) };
    if (req.query.amountMax !== undefined)
        queryFilters.amount = { ...queryFilters.amount, $lte: Number(req.query.amountMax) };
    if (req.query.from || req.query.to) {
        queryFilters.createdAt = {
            ...(req.query.from ? { $gte: new Date(String(req.query.from)) } : {}),
            ...(req.query.to ? { $lte: new Date(String(req.query.to)) } : {}),
        };
    }
    if (req.query.orderId) {
        queryFilters.$or = [
            { merchantOrderId: { $regex: String(req.query.orderId), $options: 'i' } },
            { orderId: { $regex: String(req.query.orderId), $options: 'i' } },
        ];
    }
    if (req.query.paymentId) {
        queryFilters.authority = { $regex: String(req.query.paymentId), $options: 'i' };
    }
    const [items, total] = await Promise.all([
        transaction_model_1.TransactionModel.find(queryFilters).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
        transaction_model_1.TransactionModel.countDocuments(queryFilters),
    ]);
    return (0, api_response_1.sendSuccess)(res, 200, 'تراکنش‌های پذیرنده دریافت شدند.', { items, total, page, pageSize });
}));
exports.merchantPortalRouter.get('/transactions/:paymentId', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId) {
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    }
    const transaction = await transaction_model_1.TransactionModel.findOne({ authority: String(req.params.paymentId), merchantId }).lean();
    if (!transaction) {
        return (0, api_response_1.sendError)(res, 404, 'تراکنش مورد نظر یافت نشد.');
    }
    return (0, api_response_1.sendSuccess)(res, 200, 'جزئیات تراکنش دریافت شد.', {
        ...transaction,
        referenceNumber: transaction.referenceNumber ?? undefined,
        gatewayTrackingCode: transaction.gatewayTrackingCode ?? undefined,
    });
}));
exports.merchantPortalRouter.get('/settlements', [
    (0, express_validator_1.query)('page').optional().isInt({ min: 1 }),
    (0, express_validator_1.query)('pageSize').optional().isInt({ min: 1, max: 100 }),
    (0, express_validator_1.query)('status').optional().isString(),
    (0, express_validator_1.query)('dateFrom').optional().isString(),
    (0, express_validator_1.query)('dateTo').optional().isString(),
    (0, express_validator_1.query)('amountMin').optional().isFloat({ min: 0 }),
    (0, express_validator_1.query)('amountMax').optional().isFloat({ min: 0 }),
], validation_1.validateRequest, (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId) {
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    }
    const page = Number(req.query.page ?? 1);
    const pageSize = Number(req.query.pageSize ?? 20);
    const filters = { merchantId };
    if (req.query.status)
        filters.status = String(req.query.status);
    if (req.query.dateFrom || req.query.dateTo) {
        filters.businessDate = {
            ...(req.query.dateFrom ? { $gte: String(req.query.dateFrom) } : {}),
            ...(req.query.dateTo ? { $lte: String(req.query.dateTo) } : {}),
        };
    }
    if (req.query.amountMin !== undefined)
        filters.amount = { ...filters.amount, $gte: Number(req.query.amountMin) };
    if (req.query.amountMax !== undefined)
        filters.amount = { ...filters.amount, $lte: Number(req.query.amountMax) };
    const [items, total] = await Promise.all([
        settlement_batch_model_1.SettlementBatchModel.find(filters).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
        settlement_batch_model_1.SettlementBatchModel.countDocuments(filters),
    ]);
    return (0, api_response_1.sendSuccess)(res, 200, 'تسویه‌های پذیرنده دریافت شدند.', { items, total, page, pageSize });
}));
// Export helper: async job storage
const exportJobs = new Map();
// Cleanup old jobs every 10 minutes
setInterval(() => {
    const cutoff = Date.now() - 10 * 60 * 1000;
    for (const [key, job] of exportJobs) {
        if (job.createdAt < cutoff)
            exportJobs.delete(key);
    }
}, 10 * 60 * 1000);
function buildTransactionExcel(items) {
    const wb = new exceljs_1.default.Workbook();
    wb.creator = 'NikPal';
    const ws = wb.addWorksheet('تراکنش‌ها');
    ws.columns = [
        { header: 'شناسه پرداخت', key: 'authority', width: 30 },
        { header: 'شماره سفارش', key: 'orderId', width: 18 },
        { header: 'مبلغ (ریال)', key: 'amount', width: 16 },
        { header: 'وضعیت', key: 'status', width: 14 },
        { header: 'وضعیت تسویه', key: 'settlementStatus', width: 16 },
        { header: 'درگاه', key: 'gatewayId', width: 16 },
        { header: 'تاریخ ایجاد', key: 'createdAt', width: 22 },
        { header: 'شماره مرجع', key: 'referenceNumber', width: 20 },
        { header: 'کد پیگیری', key: 'trackingCode', width: 20 },
    ];
    ws.getRow(1).font = { bold: true };
    for (const tx of items) {
        ws.addRow({
            authority: tx.authority,
            orderId: tx.merchantOrderId || tx.orderId || '',
            amount: tx.amount,
            status: tx.status,
            settlementStatus: tx.settlementStatus,
            gatewayId: tx.gatewayId,
            createdAt: tx.createdAt ? new Date(tx.createdAt).toLocaleDateString('fa-IR') : '',
            referenceNumber: tx.referenceNumber || '',
            trackingCode: tx.gatewayTrackingCode || '',
        });
    }
    return wb;
}
function buildSettlementExcel(items) {
    const wb = new exceljs_1.default.Workbook();
    wb.creator = 'NikPal';
    const ws = wb.addWorksheet('تسویه‌ها');
    ws.columns = [
        { header: 'شناسه تسویه', key: 'id', width: 26 },
        { header: 'تاریخ تسویه', key: 'businessDate', width: 14 },
        { header: 'مبلغ (ریال)', key: 'amount', width: 16 },
        { header: 'تعداد تراکنش', key: 'count', width: 14 },
        { header: 'وضعیت', key: 'status', width: 14 },
        { header: 'تاریخ ایجاد', key: 'createdAt', width: 22 },
        { header: 'تاریخ انجام', key: 'settledAt', width: 22 },
    ];
    ws.getRow(1).font = { bold: true };
    for (const s of items) {
        ws.addRow({
            id: String(s._id),
            businessDate: s.businessDate,
            amount: s.amount,
            count: s.transactionCount,
            status: s.status,
            createdAt: s.createdAt ? new Date(s.createdAt).toLocaleDateString('fa-IR') : '',
            settledAt: s.settledAt ? new Date(s.settledAt).toLocaleDateString('fa-IR') : '',
        });
    }
    return wb;
}
function buildCsv(items, columns) {
    const escape = (v) => {
        if (v == null)
            return '';
        const s = String(v);
        return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = columns.map(c => c.header).join(',');
    const rows = items.map(item => columns.map(c => escape(item[c.key])).join(',')).join('\n');
    return '\uFEFF' + header + '\n' + rows;
}
// POST: start async export job
exports.merchantPortalRouter.post('/export/transactions', [
    (0, express_validator_1.body)('format').optional().isIn(['xlsx', 'csv']),
    (0, express_validator_1.body)('status').optional().isString(),
    (0, express_validator_1.body)('settlementStatus').optional().isString(),
    (0, express_validator_1.body)('from').optional().isISO8601(),
    (0, express_validator_1.body)('to').optional().isISO8601(),
], validation_1.validateRequest, (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId)
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    const jobId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const format = req.body.format || 'xlsx';
    exportJobs.set(jobId, { status: 'pending', createdAt: Date.now() });
    // Generate async
    setImmediate(async () => {
        try {
            const filters = { merchantId };
            if (req.body.status)
                filters.status = req.body.status;
            if (req.body.settlementStatus)
                filters.settlementStatus = req.body.settlementStatus;
            if (req.body.from || req.body.to) {
                filters.createdAt = {
                    ...(req.body.from ? { $gte: new Date(req.body.from) } : {}),
                    ...(req.body.to ? { $lte: new Date(req.body.to) } : {}),
                };
            }
            const items = await transaction_model_1.TransactionModel.find(filters).sort({ createdAt: -1 }).limit(10000).lean();
            if (format === 'csv') {
                const csv = buildCsv(items, [
                    { header: 'شناسه پرداخت', key: 'authority' },
                    { header: 'شماره سفارش', key: 'merchantOrderId' },
                    { header: 'مبلغ', key: 'amount' },
                    { header: 'وضعیت', key: 'status' },
                    { header: 'وضعیت تسویه', key: 'settlementStatus' },
                    { header: 'درگاه', key: 'gatewayId' },
                    { header: 'تاریخ', key: 'createdAt' },
                    { header: 'شماره مرجع', key: 'referenceNumber' },
                ]);
                exportJobs.set(jobId, { status: 'done', file: Buffer.from(csv, 'utf-8'), filename: 'transactions.csv', contentType: 'text/csv; charset=utf-8', createdAt: Date.now() });
            }
            else {
                const wb = buildTransactionExcel(items);
                const buf = await wb.xlsx.writeBuffer();
                exportJobs.set(jobId, { status: 'done', file: Buffer.from(buf), filename: 'transactions.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', createdAt: Date.now() });
            }
        }
        catch (err) {
            exportJobs.set(jobId, { status: 'error', error: err.message, createdAt: Date.now() });
        }
    });
    return (0, api_response_1.sendSuccess)(res, 202, 'درخواست خروجی ثبت شد.', { jobId });
}));
exports.merchantPortalRouter.post('/export/settlements', [
    (0, express_validator_1.body)('format').optional().isIn(['xlsx', 'csv']),
    (0, express_validator_1.body)('status').optional().isString(),
    (0, express_validator_1.body)('dateFrom').optional().isString(),
    (0, express_validator_1.body)('dateTo').optional().isString(),
], validation_1.validateRequest, (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId)
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    const jobId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const format = req.body.format || 'xlsx';
    exportJobs.set(jobId, { status: 'pending', createdAt: Date.now() });
    setImmediate(async () => {
        try {
            const filters = { merchantId };
            if (req.body.status)
                filters.status = req.body.status;
            if (req.body.dateFrom || req.body.dateTo) {
                filters.businessDate = {
                    ...(req.body.dateFrom ? { $gte: req.body.dateFrom } : {}),
                    ...(req.body.dateTo ? { $lte: req.body.dateTo } : {}),
                };
            }
            const items = await settlement_batch_model_1.SettlementBatchModel.find(filters).sort({ createdAt: -1 }).limit(10000).lean();
            if (format === 'csv') {
                const csv = buildCsv(items, [
                    { header: 'شناسه تسویه', key: '_id' },
                    { header: 'تاریخ تسویه', key: 'businessDate' },
                    { header: 'مبلغ', key: 'amount' },
                    { header: 'تعداد تراکنش', key: 'transactionCount' },
                    { header: 'وضعیت', key: 'status' },
                    { header: 'تاریخ ایجاد', key: 'createdAt' },
                ]);
                exportJobs.set(jobId, { status: 'done', file: Buffer.from(csv, 'utf-8'), filename: 'settlements.csv', contentType: 'text/csv; charset=utf-8', createdAt: Date.now() });
            }
            else {
                const wb = buildSettlementExcel(items);
                const buf = await wb.xlsx.writeBuffer();
                exportJobs.set(jobId, { status: 'done', file: Buffer.from(buf), filename: 'settlements.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', createdAt: Date.now() });
            }
        }
        catch (err) {
            exportJobs.set(jobId, { status: 'error', error: err.message, createdAt: Date.now() });
        }
    });
    return (0, api_response_1.sendSuccess)(res, 202, 'درخواست خروجی ثبت شد.', { jobId });
}));
// GET: check export job status
exports.merchantPortalRouter.get('/export/:jobId/status', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const jobId = String(req.params.jobId);
    const job = exportJobs.get(jobId);
    if (!job)
        return (0, api_response_1.sendError)(res, 404, 'درخواست خروجی یافت نشد.');
    if (job.status === 'done')
        return (0, api_response_1.sendSuccess)(res, 200, 'آماده دانلود.', { status: 'done', filename: job.filename });
    if (job.status === 'error')
        return (0, api_response_1.sendError)(res, 500, job.error || 'خطا در ایجاد فایل.');
    return (0, api_response_1.sendSuccess)(res, 200, 'در حال ایجاد...', { status: 'pending' });
}));
// GET: download export file
exports.merchantPortalRouter.get('/export/:jobId/download', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const jobId = String(req.params.jobId);
    const job = exportJobs.get(jobId);
    if (!job || job.status !== 'done' || !job.file)
        return (0, api_response_1.sendError)(res, 404, 'فایل آماده نیست.');
    res.setHeader('Content-Type', job.contentType);
    res.setHeader('Content-Disposition', `attachment; filename=${job.filename}`);
    res.send(job.file);
    exportJobs.delete(jobId); // one-time download
}));
// Legacy quick-export (CSV only, for small datasets)
exports.merchantPortalRouter.get('/transactions/export', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId)
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    const filters = { merchantId };
    if (req.query.status)
        filters.status = String(req.query.status);
    if (req.query.settlementStatus)
        filters.settlementStatus = String(req.query.settlementStatus);
    if (req.query.from || req.query.to) {
        filters.createdAt = {
            ...(req.query.from ? { $gte: new Date(String(req.query.from)) } : {}),
            ...(req.query.to ? { $lte: new Date(String(req.query.to)) } : {}),
        };
    }
    const items = await transaction_model_1.TransactionModel.find(filters).sort({ createdAt: -1 }).limit(5000).lean();
    const csv = buildCsv(items, [
        { header: 'شناسه پرداخت', key: 'authority' },
        { header: 'شماره سفارش', key: 'merchantOrderId' },
        { header: 'مبلغ', key: 'amount' },
        { header: 'وضعیت', key: 'status' },
        { header: 'وضعیت تسویه', key: 'settlementStatus' },
        { header: 'درگاه', key: 'gatewayId' },
        { header: 'تاریخ', key: 'createdAt' },
        { header: 'شماره مرجع', key: 'referenceNumber' },
    ]);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename=transactions.csv');
    res.send(csv);
}));
exports.merchantPortalRouter.get('/settlements/export', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId)
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    const filters = { merchantId };
    if (req.query.status)
        filters.status = String(req.query.status);
    if (req.query.dateFrom || req.query.dateTo) {
        filters.businessDate = {
            ...(req.query.dateFrom ? { $gte: String(req.query.dateFrom) } : {}),
            ...(req.query.dateTo ? { $lte: String(req.query.dateTo) } : {}),
        };
    }
    const items = await settlement_batch_model_1.SettlementBatchModel.find(filters).sort({ createdAt: -1 }).limit(5000).lean();
    const csv = buildCsv(items, [
        { header: 'شناسه تسویه', key: '_id' },
        { header: 'تاریخ تسویه', key: 'businessDate' },
        { header: 'مبلغ', key: 'amount' },
        { header: 'تعداد تراکنش', key: 'transactionCount' },
        { header: 'وضعیت', key: 'status' },
        { header: 'تاریخ ایجاد', key: 'createdAt' },
    ]);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename=settlements.csv');
    res.send(csv);
}));
exports.merchantPortalRouter.get('/settlements/:settlementId', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId) {
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    }
    const settlement = await settlement_batch_model_1.SettlementBatchModel.findOne({ _id: req.params.settlementId, merchantId }).lean();
    if (!settlement) {
        return (0, api_response_1.sendError)(res, 404, 'دسته تسویه مورد نظر یافت نشد.');
    }
    const relatedTransactions = await transaction_model_1.TransactionModel.find({ settlementBatchId: String(settlement._id), merchantId })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean();
    return (0, api_response_1.sendSuccess)(res, 200, 'جزئیات تسویه دریافت شد.', {
        settlement,
        transactions: relatedTransactions,
    });
}));
exports.merchantPortalRouter.get('/profile', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId) {
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    }
    const merchant = await merchant_model_1.MerchantModel.findOne({ merchantId, deletedAt: { $exists: false } })
        .select('-apiSecretHash -notes -metadata -createdBy -updatedBy -deletedAt')
        .lean();
    if (!merchant) {
        return (0, api_response_1.sendError)(res, 404, 'پذیرنده یافت نشد.');
    }
    return (0, api_response_1.sendSuccess)(res, 200, 'پروفایل پذیرنده دریافت شد.', { merchant });
}));
exports.merchantPortalRouter.get('/settlement-account', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId) {
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    }
    const merchant = await merchant_model_1.MerchantModel.findOne({ merchantId, deletedAt: { $exists: false } })
        .select('settlementIban settlementBankName settlementAccountHolder')
        .lean();
    if (!merchant) {
        return (0, api_response_1.sendError)(res, 404, 'پذیرنده یافت نشد.');
    }
    return (0, api_response_1.sendSuccess)(res, 200, 'اطلاعات حساب تسویه دریافت شد.', {
        settlementIban: merchant.settlementIban || '',
        settlementBankName: merchant.settlementBankName || '',
        settlementAccountHolder: merchant.settlementAccountHolder || '',
    });
}));
exports.merchantPortalRouter.put('/settlement-account', [
    (0, express_validator_1.body)('settlementIban').optional().isString().trim(),
    (0, express_validator_1.body)('settlementBankName').optional().isString().trim(),
    (0, express_validator_1.body)('settlementAccountHolder').optional().isString().trim(),
], validation_1.validateRequest, (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId) {
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    }
    const merchant = await merchant_model_1.MerchantModel.findOne({ merchantId, deletedAt: { $exists: false } });
    if (!merchant) {
        return (0, api_response_1.sendError)(res, 404, 'پذیرنده یافت نشد.');
    }
    if (req.body.settlementIban !== undefined)
        merchant.settlementIban = String(req.body.settlementIban).trim();
    if (req.body.settlementBankName !== undefined)
        merchant.settlementBankName = String(req.body.settlementBankName).trim();
    if (req.body.settlementAccountHolder !== undefined)
        merchant.settlementAccountHolder = String(req.body.settlementAccountHolder).trim();
    await merchant.save();
    return (0, api_response_1.sendSuccess)(res, 200, 'اطلاعات حساب تسویه بروزرسانی شد.', {
        settlementIban: merchant.settlementIban || '',
        settlementBankName: merchant.settlementBankName || '',
        settlementAccountHolder: merchant.settlementAccountHolder || '',
    });
}));
exports.merchantPortalRouter.post('/api-credentials', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId) {
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    }
    const merchant = await merchant_model_1.MerchantModel.findOne({ merchantId, deletedAt: { $exists: false } });
    if (!merchant) {
        return (0, api_response_1.sendError)(res, 404, 'پذیرنده یافت نشد.');
    }
    // If already has active credentials, require confirmRegenerate flag
    if (merchant.apiKey && merchant.apiKeyActive && !req.body.confirmRegenerate) {
        return (0, api_response_1.sendError)(res, 409, 'کلید API فعال موجود است. برای تولید مجدد، تأیید کنید.');
    }
    const result = await merchant_service_1.merchantService.generateApiCredentials(String(merchant._id), req.user.id);
    if (!result) {
        return (0, api_response_1.sendError)(res, 404, 'پذیرنده یافت نشد.');
    }
    return (0, api_response_1.sendSuccess)(res, 201, 'کلید دسترسی API ایجاد شد.', result);
}));
exports.merchantPortalRouter.post('/payment', [
    (0, express_validator_1.body)('amount').isNumeric().withMessage('مبلغ باید عدد باشد.'),
    (0, express_validator_1.body)('callbackUrl').isURL({ require_tld: false }).withMessage('آدرس callback معتبر نیست.'),
    (0, express_validator_1.body)('description').optional().isString(),
    (0, express_validator_1.body)('sandbox').optional().isBoolean(),
    (0, express_validator_1.body)('resultRedirectUrl').optional().isURL({ require_tld: false }),
], validation_1.validateRequest, (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId) {
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    }
    const merchant = await merchant_model_1.MerchantModel.findOne({ merchantId, deletedAt: { $exists: false } });
    if (!merchant) {
        return (0, api_response_1.sendError)(res, 404, 'پذیرنده یافت نشد.');
    }
    if (!merchant.isActive || merchant.status !== 'active') {
        return (0, api_response_1.sendError)(res, 403, 'پذیرنده فعال نیست.');
    }
    // Auto-select terminal (same logic as public payment)
    const merchantRefs = [merchant.merchantId, String(merchant._id)].filter(Boolean);
    let selectedTerminal = null;
    // 1. defaultTerminalId
    if (merchant.defaultTerminalId) {
        const t = await gateway_model_1.GatewayTerminalModel.findOne({ _id: merchant.defaultTerminalId, status: 'active', deletedAt: { $exists: false } }).lean();
        if (t) {
            const g = await gateway_model_1.GatewayModel.findOne({ _id: t.gatewayId, status: 'online', deletedAt: { $exists: false } }).lean();
            if (g)
                selectedTerminal = t;
        }
    }
    // 2. defaultGatewayId
    if (!selectedTerminal && merchant.defaultGatewayId) {
        const g = await gateway_model_1.GatewayModel.findOne({ _id: merchant.defaultGatewayId, status: 'online', deletedAt: { $exists: false } }).lean();
        if (g) {
            let candidates = await gateway_model_1.GatewayTerminalModel.find({ gatewayId: String(g._id), status: 'active', deletedAt: { $exists: false } }).lean();
            // Filter by assignedTerminals if mode is 'assigned'
            if (merchant.terminalRoutingMode === 'assigned' && merchant.assignedTerminals?.length) {
                candidates = candidates.filter((t) => merchant.assignedTerminals.includes(String(t._id)));
            }
            if (candidates.length > 0) {
                selectedTerminal = (0, terminal_routing_service_1.selectTerminal)(candidates, g.routingStrategy || 'priority', String(g._id));
            }
        }
    }
    // 3. Fallback: assigned or global gateways — use routing service
    if (!selectedTerminal) {
        // If merchant has assignedTerminals in 'assigned' mode, use those directly
        if (merchant.terminalRoutingMode === 'assigned' && merchant.assignedTerminals?.length) {
            const assignedIds = merchant.assignedTerminals.map((id) => String(id));
            const candidates = await gateway_model_1.GatewayTerminalModel.find({
                _id: { $in: assignedIds },
                status: 'active',
                deletedAt: { $exists: false },
            }).lean();
            if (candidates.length > 0) {
                // Group by gateway to apply per-gateway routing strategy
                const byGateway = new Map();
                for (const t of candidates) {
                    const gid = String(t.gatewayId);
                    if (!byGateway.has(gid))
                        byGateway.set(gid, []);
                    byGateway.get(gid).push(t);
                }
                // Pick the gateway with highest priority, then route within it
                const gateways = await gateway_model_1.GatewayModel.find({
                    _id: { $in: [...byGateway.keys()] },
                    status: 'online',
                    deletedAt: { $exists: false },
                }).sort({ priority: 1 }).lean();
                for (const gw of gateways) {
                    const gwTerminals = byGateway.get(String(gw._id));
                    if (gwTerminals?.length) {
                        selectedTerminal = (0, terminal_routing_service_1.selectTerminal)(gwTerminals, gw.routingStrategy || 'priority', String(gw._id));
                        break;
                    }
                }
            }
        }
        // Standard fallback: all active terminals from assigned/global gateways
        if (!selectedTerminal) {
            const gateways = await gateway_model_1.GatewayModel.find({
                $or: [{ merchantAssignment: { $in: merchantRefs } }, { merchantAssignment: { $size: 0 } }],
                status: 'online',
                providerCode: { $ne: 'dummy' },
                environment: { $ne: 'sandbox' },
                deletedAt: { $exists: false },
            }).sort({ priority: 1 }).lean();
            for (const gw of gateways) {
                const allTerminals = await gateway_model_1.GatewayTerminalModel.find({ gatewayId: String(gw._id), status: 'active', deletedAt: { $exists: false } }).lean();
                if (allTerminals.length > 0) {
                    selectedTerminal = (0, terminal_routing_service_1.selectTerminal)(allTerminals, gw.routingStrategy || 'priority', String(gw._id));
                    break;
                }
            }
        }
    }
    if (!selectedTerminal) {
        return (0, api_response_1.sendError)(res, 422, 'درگاه پرداخت پیش‌فرضی برای این پذیرنده تنظیم نشده است.');
    }
    const result = await payment_service_1.paymentService.requestPayment({
        merchantId: merchant.merchantId,
        amount: Number(req.body.amount),
        callbackUrl: req.body.callbackUrl,
        resultRedirectUrl: req.body.resultRedirectUrl,
        description: req.body.description,
        terminalId: String(selectedTerminal._id),
        sandbox: req.body.sandbox === true,
    });
    if (!result.success) {
        return (0, api_response_1.sendError)(res, 422, result.message || 'خطا در ایجاد درخواست پرداخت.');
    }
    return (0, api_response_1.sendSuccess)(res, 201, 'درخواست پرداخت ایجاد شد.', {
        authority: result.authority,
        paymentUrl: result.paymentUrl,
    });
}));
exports.default = exports.merchantPortalRouter;
