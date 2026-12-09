"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.paymentRouter = void 0;
const express_1 = require("express");
const express_validator_1 = require("express-validator");
const validation_1 = require("../../shared/validation");
const async_handler_1 = require("../../shared/async-handler");
const auth_middleware_1 = require("../auth/auth.middleware");
const payment_controller_1 = require("./payment.controller");
const transaction_model_1 = require("./transaction.model");
const api_response_1 = require("../../shared/api-response");
exports.paymentRouter = (0, express_1.Router)();
// GET /api/v1/payment/merchants — admin-only merchant list for payment form
exports.paymentRouter.get('/merchants', auth_middleware_1.authGuard, (0, auth_middleware_1.permissionGuard)(['payment.create']), (0, async_handler_1.asyncHandler)((req, res) => payment_controller_1.paymentController.listMerchants(req, res)));
// GET /api/v1/payment/gateways — admin-only gateways with terminals
exports.paymentRouter.get('/gateways', auth_middleware_1.authGuard, (0, auth_middleware_1.permissionGuard)(['payment.create']), (0, async_handler_1.asyncHandler)((req, res) => payment_controller_1.paymentController.listGateways(req, res)));
// POST /api/v1/payment/request — admin-only payment creation
exports.paymentRouter.post('/request', auth_middleware_1.authGuard, (0, auth_middleware_1.permissionGuard)(['payment.create']), [
    (0, express_validator_1.body)('merchantId').notEmpty().withMessage('شناسه پذیرنده الزامی است.'),
    (0, express_validator_1.body)('amount').isNumeric().withMessage('مبلغ باید عدد باشد.'),
    (0, express_validator_1.body)('callbackUrl').isURL({ require_tld: false }).withMessage('آدرس callback معتبر نیست.'),
    (0, express_validator_1.body)('description').optional().isString(),
    (0, express_validator_1.body)('terminalId').optional().isString().trim(),
    (0, express_validator_1.body)('sandbox').optional().isBoolean(),
    (0, express_validator_1.body)('idempotencyKey').optional().isString().trim().isLength({ min: 8, max: 128 }),
    (0, express_validator_1.body)('resultRedirectUrl').optional().isURL({ require_tld: false }),
], validation_1.validateRequest, (0, async_handler_1.asyncHandler)((req, res) => payment_controller_1.paymentController.requestPayment(req, res)));
// GET+POST /payment/callback — public, no auth; banks use GET or POST
exports.paymentRouter.get('/callback', (req, res) => payment_controller_1.paymentController.handleCallback(req, res));
exports.paymentRouter.post('/callback', (req, res) => payment_controller_1.paymentController.handleCallback(req, res));
// POST /api/v1/payment/verify — auth required, merchants can verify own transactions
exports.paymentRouter.post('/verify', auth_middleware_1.authGuard, [
    (0, express_validator_1.body)('authority').notEmpty().withMessage('شناسه پرداخت الزامی است.'),
], validation_1.validateRequest, (0, async_handler_1.asyncHandler)(async (req, res) => {
    const authority = String(req.body.authority);
    const user = req.user;
    // Admins can verify any transaction
    if (user?.role !== 'merchant' && user?.role !== 'super_admin' && !user?.merchantId) {
        // Non-admin, non-merchant: check permission
        if (!user?.permissions.includes('payment.view') && !user?.permissions.includes('*')) {
            return (0, api_response_1.sendError)(res, 403, 'دسترسی غیرمجاز.');
        }
    }
    // Merchants can only verify their own transactions
    if (user?.merchantId) {
        const tx = await transaction_model_1.TransactionModel.findOne({ authority }).lean();
        if (!tx || tx.merchantId !== user.merchantId) {
            return (0, api_response_1.sendError)(res, 404, 'تراکنش یافت نشد.');
        }
    }
    return payment_controller_1.paymentController.verify(req, res);
}));
// GET /api/v1/payment/transactions — admin-only (lists ALL transactions)
exports.paymentRouter.get('/transactions', auth_middleware_1.authGuard, (0, auth_middleware_1.permissionGuard)(['payment.view']), (0, async_handler_1.asyncHandler)((req, res) => payment_controller_1.paymentController.list(req, res)));
// GET /api/v1/payment/transactions/:authority — auth required, merchants see own only
exports.paymentRouter.get('/transactions/:authority', auth_middleware_1.authGuard, (0, async_handler_1.asyncHandler)(async (req, res) => {
    const authority = String(req.params.authority);
    const user = req.user;
    // Merchants can only view their own transactions
    if (user?.merchantId) {
        const tx = await transaction_model_1.TransactionModel.findOne({ authority, merchantId: user.merchantId }).lean();
        if (!tx) {
            return (0, api_response_1.sendError)(res, 404, 'تراکنش یافت نشد.');
        }
    }
    // Admins can view any transaction (no additional check needed)
    return payment_controller_1.paymentController.getByAuthority(req, res);
}));
// GET /api/v1/payment/events/:transactionId — admin-only
exports.paymentRouter.get('/events/:transactionId', auth_middleware_1.authGuard, (0, auth_middleware_1.permissionGuard)(['payment.view']), (0, async_handler_1.asyncHandler)((req, res) => payment_controller_1.paymentController.listEventsByTransactionId(req, res)));
