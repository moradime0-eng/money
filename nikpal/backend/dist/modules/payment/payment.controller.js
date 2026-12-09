"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.paymentController = exports.PaymentController = void 0;
const api_response_1 = require("../../shared/api-response");
const payment_service_1 = require("./payment.service");
const logger_1 = require("../../platform/logging/logger");
const config_1 = require("../../platform/config/config");
class PaymentController {
    async requestPayment(req, res) {
        try {
            const { merchantId, amount, callbackUrl, description, terminalId, sandbox, idempotencyKey, resultRedirectUrl } = req.body;
            const cfg = (0, config_1.getConfig)();
            const isDev = cfg.nodeEnv === 'development';
            logger_1.appLog.info('Payment request received', { merchantId, amount, callbackUrl, terminalId, sandbox });
            const result = await payment_service_1.paymentService.requestPayment({ merchantId, amount, callbackUrl, description, terminalId, sandbox, idempotencyKey, resultRedirectUrl });
            if (result.success) {
                return (0, api_response_1.sendSuccess)(res, 201, 'درخواست پرداخت ایجاد شد.', {
                    authority: result.authority,
                    paymentUrl: result.paymentUrl,
                });
            }
            logger_1.appLog.warn('Payment request failed', { message: result.message, details: result.details });
            const errorDetails = isDev ? { details: result.details } : undefined;
            return (0, api_response_1.sendError)(res, 400, result.message ?? 'خطا در ایجاد درخواست پرداخت.', errorDetails);
        }
        catch (err) {
            const errorMsg = err instanceof Error ? err.message : 'Unknown error';
            const stack = err instanceof Error ? err.stack : undefined;
            logger_1.appLog.error('Payment request threw exception', { error: errorMsg, stack });
            const errorDetails = process.env.NODE_ENV === 'development' ? { error: errorMsg, stack } : undefined;
            return (0, api_response_1.sendError)(res, 500, 'خطای داخلی سرور.', errorDetails);
        }
    }
    async handleCallback(req, res) {
        try {
            // Banks may send params as query (GET) or body (POST), with different names
            const src = { ...req.query, ...req.body };
            // Authority: try Authority, authority, RefId, refId
            // Mellat returns SaleOrderId and SaleReferenceId, not our internal authority.
            // Resolve the provider order ID before processing the callback.
            const suppliedAuthority = String(src.Authority ?? src.authority ?? '').trim();
            const legacyAuthority = String(src.RefId ?? src.refId ?? '').trim();
            const orderId = String(src.SaleOrderId ?? src.saleOrderId ?? src.OrderId ?? src.orderId ?? '').trim();
            const transactionByOrderId = orderId ? await payment_service_1.paymentService.getByOrderId(orderId) : null;
            const authority = suppliedAuthority || transactionByOrderId?.authority || legacyAuthority;
            // Status: try Status, status, ResCode, resCode
            // Mellat sends ResCode (0 = success), others send Status (OK = success)
            const rawStatus = String(src.Status ?? src.status ?? src.ResCode ?? src.resCode ?? '').trim();
            // Normalize status: Mellat ResCode "0" means success
            const status = rawStatus === '0' ? 'OK' : rawStatus;
            // Mellat's SaleReferenceId is the value required by bpVerifyRequest.
            const referenceNumber = String(src.saleReferenceId ?? src.SaleReferenceId ?? src.saleRefId ?? src.RefId ?? src.refId ?? '').trim() || undefined;
            if (!authority) {
                logger_1.appLog.warn('Callback received without authority', {
                    method: req.method,
                    url: req.originalUrl,
                });
                return (0, api_response_1.sendError)(res, 400, 'شناسه پرداخت (Authority) یافت نشد.', { code: 'INVALID_CALLBACK' });
            }
            const result = await payment_service_1.paymentService.handleCallback({
                authority,
                status: status || 'OK',
                referenceNumber,
                orderId,
            });
            const transaction = (result.transaction ?? await payment_service_1.paymentService.getByAuthority(authority));
            if (transaction?.resultRedirectUrl) {
                const base = transaction.resultRedirectUrl;
                const sep = base.includes('?') ? '&' : '?';
                const params = new URLSearchParams();
                params.set('paymentId', transaction.authority ?? authority);
                if (transaction.merchantOrderId ?? orderId)
                    params.set('orderId', transaction.merchantOrderId ?? orderId);
                params.set('status', transaction.status === 'SUCCESS' ? 'PAID' : status.toLowerCase() === 'cancel' ? 'CANCELED' : 'FAILED');
                if (referenceNumber)
                    params.set('refId', referenceNumber);
                res.redirect(303, `${base}${sep}${params.toString()}`);
                return res;
            }
            if (result.success) {
                return (0, api_response_1.sendSuccess)(res, 200, result.message, { status: 'PAID', paymentId: authority });
            }
            return (0, api_response_1.sendError)(res, result.code === 'PAYMENT_NOT_FOUND' ? 404 : 400, result.message, { code: result.code ?? 'CALLBACK_FAILED' });
        }
        catch (err) {
            logger_1.appLog.error('Callback handler error', { error: err instanceof Error ? err.message : String(err) });
            return (0, api_response_1.sendError)(res, 500, 'خطای داخلی سرور.');
        }
    }
    async verify(req, res) {
        try {
            const { authority } = req.body;
            logger_1.paymentsLog.info('PAYMENT VERIFY API REQUEST', {
                authority: String(authority ?? '').trim(),
                path: req.originalUrl,
            });
            const result = await payment_service_1.paymentService.verifyPayment(authority);
            logger_1.paymentsLog.info('PAYMENT VERIFY API RESULT', {
                authority: String(authority ?? '').trim(),
                success: result.success,
                message: result.message,
                status: result.transaction?.status,
                orderId: result.transaction?.orderId,
                gatewayId: result.transaction?.gatewayId,
            });
            if (result.success) {
                return (0, api_response_1.sendSuccess)(res, 200, result.message, { transaction: result.transaction });
            }
            return (0, api_response_1.sendError)(res, 400, result.message);
        }
        catch (err) {
            logger_1.paymentsLog.error('PAYMENT VERIFY API EXCEPTION', {
                authority: req.body?.authority,
                error: err instanceof Error ? err.message : String(err),
                stack: err instanceof Error ? err.stack : undefined,
            });
            return (0, api_response_1.sendError)(res, 500, 'خطای داخلی سرور.');
        }
    }
    async listMerchants(req, res) {
        try {
            const merchants = await payment_service_1.paymentService.listMerchants();
            return (0, api_response_1.sendSuccess)(res, 200, 'پذیرندگان دریافت شدند.', merchants);
        }
        catch (err) {
            return (0, api_response_1.sendError)(res, 500, 'خطای داخلی سرور.');
        }
    }
    async listGateways(req, res) {
        try {
            const gateways = await payment_service_1.paymentService.listGatewaysWithTerminals();
            return (0, api_response_1.sendSuccess)(res, 200, 'درگاه‌ها دریافت شدند.', gateways);
        }
        catch (err) {
            return (0, api_response_1.sendError)(res, 500, 'خطای داخلی سرور.');
        }
    }
    async list(req, res) {
        try {
            const page = req.query.page ? Number(req.query.page) : 1;
            const pageSize = req.query.pageSize ? Number(req.query.pageSize) : 20;
            const filter = {};
            if (req.query.merchantId)
                filter.merchantId = String(req.query.merchantId);
            if (req.query.gatewayId)
                filter.gatewayId = String(req.query.gatewayId);
            if (req.query.terminalId)
                filter.terminalId = String(req.query.terminalId);
            if (req.query.status)
                filter.status = String(req.query.status);
            if (req.query.authority)
                filter.authority = String(req.query.authority);
            if (req.query.amountMin !== undefined)
                filter.amountMin = String(req.query.amountMin);
            if (req.query.amountMax !== undefined)
                filter.amountMax = String(req.query.amountMax);
            if (req.query.from)
                filter.from = String(req.query.from);
            if (req.query.to)
                filter.to = String(req.query.to);
            const data = await payment_service_1.paymentService.list(filter, page, pageSize);
            return (0, api_response_1.sendSuccess)(res, 200, 'تراکنش‌ها دریافت شدند.', data);
        }
        catch (err) {
            return (0, api_response_1.sendError)(res, 500, 'خطای داخلی سرور.');
        }
    }
    async getByAuthority(req, res) {
        try {
            const tx = await payment_service_1.paymentService.getByAuthority(String(req.params.authority));
            if (!tx)
                return (0, api_response_1.sendError)(res, 404, 'تراکنش یافت نشد.');
            return (0, api_response_1.sendSuccess)(res, 200, 'تراکنش دریافت شد.', tx);
        }
        catch (err) {
            return (0, api_response_1.sendError)(res, 500, 'خطای داخلی سرور.');
        }
    }
    async listEventsByTransactionId(req, res) {
        try {
            const transactionId = String(req.params.transactionId);
            const events = await payment_service_1.paymentService.listPaymentEventsByTransactionId(transactionId);
            return (0, api_response_1.sendSuccess)(res, 200, 'رویدادهای تراکنش دریافت شدند.', events);
        }
        catch (err) {
            return (0, api_response_1.sendError)(res, 500, 'خطای داخلی سرور.');
        }
    }
}
exports.PaymentController = PaymentController;
exports.paymentController = new PaymentController();
