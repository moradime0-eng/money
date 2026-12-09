"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.settlementRouter = void 0;
const express_1 = require("express");
const express_validator_1 = require("express-validator");
const validation_1 = require("../../shared/validation");
const async_handler_1 = require("../../shared/async-handler");
const settlement_controller_1 = require("./settlement.controller");
const scheduler_1 = require("../../platform/scheduler/scheduler");
const api_response_1 = require("../../shared/api-response");
const auth_middleware_1 = require("../auth/auth.middleware");
const config_1 = require("../../platform/config/config");
const settings_model_1 = require("../settings/settings.model");
exports.settlementRouter = (0, express_1.Router)();
// GET /api/v1/settlements — list settlement batches
exports.settlementRouter.get('/', [
    (0, express_validator_1.query)('page').optional().isInt({ min: 1 }),
    (0, express_validator_1.query)('pageSize').optional().isInt({ min: 1, max: 100 }),
    (0, express_validator_1.query)('merchantId').optional().isString(),
    (0, express_validator_1.query)('status').optional().isIn(['PREPARED', 'PROCESSING', 'SETTLED', 'FAILED', 'CANCELLED']),
    (0, express_validator_1.query)('dateFrom').optional().isString(),
    (0, express_validator_1.query)('dateTo').optional().isString(),
], validation_1.validateRequest, (0, async_handler_1.asyncHandler)((req, res) => settlement_controller_1.settlementController.list(req, res)));
// GET /api/v1/settlements/summary — summary counts
exports.settlementRouter.get('/summary', (0, async_handler_1.asyncHandler)((req, res) => settlement_controller_1.settlementController.summary(req, res)));
// GET /api/v1/settlements/fee-settings — get fee percentage from settings
exports.settlementRouter.get('/fee-settings', (0, async_handler_1.asyncHandler)(async (_req, res) => {
    const settings = await settings_model_1.SettingsModel.findOne().lean();
    const feePercent = settings?.feePercent ?? (0, config_1.getConfig)().settlement?.feePercent ?? 1.5;
    const feeFixed = settings?.feeFixed ?? (0, config_1.getConfig)().settlement?.feeFixed ?? 0;
    return (0, api_response_1.sendSuccess)(res, 200, 'تنظیمات کارمزد دریافت شد.', { feePercent, feeFixed });
}));
// GET /api/v1/settlements/schedule — diagnostic: show registered jobs
exports.settlementRouter.get('/schedule', (0, async_handler_1.asyncHandler)(async (_req, res) => {
    const jobs = scheduler_1.scheduler.getRegisteredJobs();
    return (0, api_response_1.sendSuccess)(res, 200, 'برنامه زمان‌بندی دریافت شد.', { jobs });
}));
exports.settlementRouter.get('/reconciliation', auth_middleware_1.authGuard, (0, auth_middleware_1.permissionGuard)(['settlement.reconciliation.view']), [
    (0, express_validator_1.query)('page').optional().isInt({ min: 1 }),
    (0, express_validator_1.query)('pageSize').optional().isInt({ min: 1, max: 100 }),
    (0, express_validator_1.query)('merchantId').optional().isString(),
    (0, express_validator_1.query)('status').optional().isIn(['MATCHED', 'MISMATCH', 'PENDING_REVIEW', 'RESOLVED']),
    (0, express_validator_1.query)('dateFrom').optional().isISO8601(),
    (0, express_validator_1.query)('dateTo').optional().isISO8601(),
], validation_1.validateRequest, (0, async_handler_1.asyncHandler)((req, res) => settlement_controller_1.settlementController.reconciliationList(req, res)));
exports.settlementRouter.get('/reconciliation/:id', auth_middleware_1.authGuard, (0, auth_middleware_1.permissionGuard)(['settlement.reconciliation.view']), (0, async_handler_1.asyncHandler)((req, res) => settlement_controller_1.settlementController.reconciliationDetails(req, res)));
exports.settlementRouter.post('/reconciliation/:id/resolve', auth_middleware_1.authGuard, (0, auth_middleware_1.permissionGuard)(['settlement.reconciliation.review']), [
    (0, express_validator_1.body)('mismatchReason').optional().isString().trim().isLength({ max: 2000 }),
    (0, express_validator_1.body)('reviewerNotes').optional().isString().trim().isLength({ max: 5000 }),
    (0, express_validator_1.body)('reviewResult').isString().trim().isLength({ min: 1, max: 5000 }),
], validation_1.validateRequest, (0, async_handler_1.asyncHandler)((req, res) => settlement_controller_1.settlementController.resolveReconciliation(req, res)));
// GET /api/v1/settlements/:id — get batch details
exports.settlementRouter.get('/:id', (0, async_handler_1.asyncHandler)((req, res) => settlement_controller_1.settlementController.getById(req, res)));
// GET /api/v1/settlements/:id/transactions — get transactions for a batch
exports.settlementRouter.get('/:id/transactions', (0, async_handler_1.asyncHandler)((req, res) => settlement_controller_1.settlementController.getTransactions(req, res)));
// POST /api/v1/settlements/run — manually trigger settlement
exports.settlementRouter.post('/run', (0, async_handler_1.asyncHandler)((req, res) => settlement_controller_1.settlementController.runNow(req, res)));
// POST /api/v1/settlements/:id/confirm — confirm settlement
exports.settlementRouter.post('/:id/confirm', auth_middleware_1.authGuard, (0, auth_middleware_1.permissionGuard)(['settlement.confirm']), [
    (0, express_validator_1.body)('referenceNumber').optional().isString().trim(),
    (0, express_validator_1.body)('actualSettledAmount').optional().isFloat({ min: 0 }).toFloat(),
], validation_1.validateRequest, (0, async_handler_1.asyncHandler)((req, res) => settlement_controller_1.settlementController.confirm(req, res)));
// POST /api/v1/settlements/:id/fail — mark as failed
exports.settlementRouter.post('/:id/fail', [
    (0, express_validator_1.body)('reason').optional().isString().trim(),
], validation_1.validateRequest, (0, async_handler_1.asyncHandler)((req, res) => settlement_controller_1.settlementController.fail(req, res)));
