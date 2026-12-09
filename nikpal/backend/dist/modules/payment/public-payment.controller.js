"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.publicPaymentController = exports.PublicPaymentController = void 0;
const api_response_1 = require("../../shared/api-response");
const payment_service_1 = require("./payment.service");
function publicBaseUrl(req) {
    return `${req.protocol}://${req.get('host')}`;
}
class PublicPaymentController {
    async create(req, res) {
        const merchant = req.merchant;
        if (!merchant)
            return (0, api_response_1.sendError)(res, 401, 'کلید API معتبر نیست.', { code: 'UNAUTHENTICATED' });
        const result = await payment_service_1.paymentService.requestPublicPayment({
            merchant,
            amount: Number(req.body.amount),
            merchantOrderId: String(req.body.orderId).trim(),
            callbackUrl: String(req.body.callbackUrl).trim(),
            internalCallbackUrl: `${publicBaseUrl(req)}/api/v1/payment/callback`,
        });
        if (!result.success) {
            const status = result.code === 'MERCHANT_INACTIVE' ? 403 : result.code === 'NO_AVAILABLE_GATEWAY' || result.code === 'NO_DEFAULT_GATEWAY' ? 409 : 400;
            return (0, api_response_1.sendError)(res, status, result.message ?? 'خطا در ایجاد پرداخت.', { code: result.code ?? 'PAYMENT_CREATE_FAILED' });
        }
        const paymentUrl = `${publicBaseUrl(req)}/api/v1/payments/${encodeURIComponent(result.authority)}/redirect`;
        return (0, api_response_1.sendSuccess)(res, 201, 'درخواست پرداخت ایجاد شد.', {
            paymentId: result.authority,
            orderId: req.body.orderId,
            paymentUrl,
        });
    }
    async redirect(req, res) {
        const transaction = await payment_service_1.paymentService.getByAuthority(String(req.params.paymentId));
        if (!transaction?.paymentUrl)
            return (0, api_response_1.sendError)(res, 404, 'لینک پرداخت یافت نشد.', { code: 'PAYMENT_NOT_FOUND' });
        res.redirect(303, transaction.paymentUrl);
        return res;
    }
    async status(req, res) {
        const merchant = req.merchant;
        if (!merchant)
            return (0, api_response_1.sendError)(res, 401, 'کلید API معتبر نیست.', { code: 'UNAUTHENTICATED' });
        const paymentId = String(req.params.paymentId ?? '').trim();
        if (!paymentId)
            return (0, api_response_1.sendError)(res, 422, 'شناسه پرداخت الزامی است.', { code: 'INVALID_PAYMENT_ID' });
        const transaction = await payment_service_1.paymentService.getByMerchantAuthority(paymentId, merchant.merchantId);
        if (!transaction) {
            return (0, api_response_1.sendError)(res, 404, 'پرداخت موردنظر پیدا نشد.', { code: 'PAYMENT_NOT_FOUND' });
        }
        return (0, api_response_1.sendSuccess)(res, 200, 'وضعیت پرداخت دریافت شد.', {
            paymentId: transaction.authority,
            orderId: transaction.merchantOrderId ?? transaction.orderId,
            amount: transaction.amount,
            status: transaction.status === 'SUCCESS' ? 'PAID' : transaction.status === 'VERIFY_FAILED' || transaction.status === 'REQUEST_FAILED' || transaction.status === 'CALLBACK_FAILED' ? 'FAILED' : transaction.status,
            ...(transaction.referenceNumber ? { referenceId: transaction.referenceNumber } : {}),
            ...(transaction.createdAt ? { createdAt: transaction.createdAt } : {}),
            ...(transaction.paidAt ? { paidAt: transaction.paidAt } : {}),
        });
    }
    async verify(req, res) {
        const merchant = req.merchant;
        if (!merchant)
            return (0, api_response_1.sendError)(res, 401, 'کلید API معتبر نیست.', { code: 'UNAUTHENTICATED' });
        const paymentId = String(req.params.paymentId ?? '').trim();
        if (!paymentId)
            return (0, api_response_1.sendError)(res, 422, 'شناسه پرداخت الزامی است.', { code: 'INVALID_PAYMENT_ID' });
        const result = await payment_service_1.paymentService.verifyPayment(paymentId, merchant.merchantId);
        const transaction = result.transaction;
        if (!transaction)
            return (0, api_response_1.sendError)(res, 404, result.message, { code: 'PAYMENT_NOT_FOUND' });
        return (0, api_response_1.sendSuccess)(res, 200, result.message, {
            paymentId: transaction.authority,
            orderId: transaction.merchantOrderId ?? transaction.orderId,
            status: transaction.status === 'SUCCESS' ? 'PAID' : transaction.status === 'VERIFY_FAILED' || transaction.status === 'REQUEST_FAILED' || transaction.status === 'CALLBACK_FAILED' ? 'FAILED' : transaction.status,
            amount: transaction.amount,
            ...(transaction.referenceNumber ? { referenceId: transaction.referenceNumber } : {}),
        });
    }
}
exports.PublicPaymentController = PublicPaymentController;
exports.publicPaymentController = new PublicPaymentController();
