"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.publicPaymentRouter = void 0;
const express_1 = require("express");
const api_response_1 = require("../../shared/api-response");
const async_handler_1 = require("../../shared/async-handler");
const merchant_api_middleware_1 = require("../auth/merchant-api.middleware");
const public_payment_controller_1 = require("./public-payment.controller");
function validateCreatePayment(req, res, next) {
    const amount = Number(req.body.amount);
    const orderId = typeof req.body.orderId === 'string' ? req.body.orderId.trim() : '';
    const callbackUrl = typeof req.body.callbackUrl === 'string' ? req.body.callbackUrl.trim() : '';
    if (!Number.isFinite(amount) || amount <= 0) {
        (0, api_response_1.sendError)(res, 422, 'مبلغ پرداخت نامعتبر است.', { code: 'INVALID_AMOUNT' });
        return;
    }
    if (!orderId) {
        (0, api_response_1.sendError)(res, 422, 'شناسه سفارش الزامی است.', { code: 'INVALID_ORDER_ID' });
        return;
    }
    try {
        const url = new URL(callbackUrl);
        if (!['http:', 'https:'].includes(url.protocol))
            throw new Error('invalid protocol');
    }
    catch {
        (0, api_response_1.sendError)(res, 422, 'آدرس بازگشت نامعتبر است.', { code: 'INVALID_CALLBACK_URL' });
        return;
    }
    next();
}
exports.publicPaymentRouter = (0, express_1.Router)();
exports.publicPaymentRouter.post('/', merchant_api_middleware_1.merchantApiKeyGuard, validateCreatePayment, (0, async_handler_1.asyncHandler)((req, res) => public_payment_controller_1.publicPaymentController.create(req, res)));
exports.publicPaymentRouter.post('/:paymentId/verify', merchant_api_middleware_1.merchantApiKeyGuard, (0, async_handler_1.asyncHandler)((req, res) => public_payment_controller_1.publicPaymentController.verify(req, res)));
exports.publicPaymentRouter.get('/:paymentId/redirect', (0, async_handler_1.asyncHandler)((req, res) => public_payment_controller_1.publicPaymentController.redirect(req, res)));
exports.publicPaymentRouter.get('/:paymentId', merchant_api_middleware_1.merchantApiKeyGuard, (0, async_handler_1.asyncHandler)((req, res) => public_payment_controller_1.publicPaymentController.status(req, res)));
