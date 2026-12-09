"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.operationsController = exports.OperationsController = void 0;
const api_response_1 = require("../../../shared/api-response");
const operations_service_1 = require("./operations.service");
const gateway_model_1 = require("../gateway.model");
const payment_debug_service_1 = require("../../../modules/payment-debug/payment-debug.service");
class OperationsController {
    async catalog(req, res) {
        try {
            const data = await operations_service_1.operationsService.catalog(String(req.params.id));
            return (0, api_response_1.sendSuccess)(res, 200, 'کاتالوگ عملیات دریافت شد.', data);
        }
        catch (err) {
            return this.handle(err, res);
        }
    }
    async execute(req, res) {
        const operation = String(req.params.operation);
        const terminalId = String(req.body.terminalId ?? req.body.terminal_id ?? '');
        if (!terminalId)
            return (0, api_response_1.sendError)(res, 400, 'شناسه پایانه الزامی است.');
        const operator = req.user?.username ?? req.user?.id ?? 'system';
        const actorId = req.user?.id;
        try {
            const data = await operations_service_1.operationsService.execute(String(req.params.id), terminalId, operation, req.body ?? {}, String(operator));
            // Enrich purchase operations with payment debug info
            // Payment link is shown even if the operation failed, as long as a token exists
            if (operation === 'purchase' && data.result.token && actorId) {
                const gateway = await gateway_model_1.GatewayModel.findOne({ _id: req.params.id, deletedAt: { $exists: false } });
                if (gateway) {
                    const debugContext = {
                        gatewayId: String(gateway._id),
                        gatewayName: gateway.displayName,
                        providerCode: gateway.providerCode,
                        terminalId: String(req.body.terminalId ?? ''),
                        merchantCode: String(gateway.merchantAssignment?.[0] ?? ''),
                        amount: Number(req.body.amount ?? 0),
                        orderId: String(req.body.orderId ?? ''),
                        callbackUrl: String(req.body.callbackUrl ?? ''),
                        description: String(req.body.description ?? ''),
                        environment: gateway.environment,
                    };
                    const enriched = await payment_debug_service_1.paymentDebugService.enrichPaymentResponse(data, debugContext, actorId);
                    console.log(`[DEBUG_RESPONSE] Has debugResponse: ${!!enriched.debugResponse}, paymentUrl: ${enriched.debugResponse?.paymentUrl}`);
                    if (enriched.debugResponse) {
                        return (0, api_response_1.sendSuccess)(res, 200, 'عملیات اجرا شد.', {
                            ...data,
                            paymentDebug: enriched.debugResponse,
                        });
                    }
                }
            }
            return (0, api_response_1.sendSuccess)(res, 200, 'عملیات اجرا شد.', data);
        }
        catch (err) {
            return this.handle(err, res);
        }
    }
    async history(req, res) {
        try {
            const data = await operations_service_1.operationsService.history({
                gatewayId: String(req.params.id),
                terminalId: req.query.terminalId ? String(req.query.terminalId) : undefined,
                operation: req.query.operation ? String(req.query.operation) : undefined,
                result: req.query.result ? String(req.query.result) : undefined,
                q: req.query.q ? String(req.query.q) : undefined,
                page: req.query.page ? Number(req.query.page) : undefined,
                pageSize: req.query.pageSize ? Number(req.query.pageSize) : undefined
            });
            return (0, api_response_1.sendSuccess)(res, 200, 'تاریخچه دریافت شد.', data);
        }
        catch (err) {
            return this.handle(err, res);
        }
    }
    async health(req, res) {
        try {
            const data = await operations_service_1.operationsService.health(String(req.params.id));
            return (0, api_response_1.sendSuccess)(res, 200, 'سلامت دریافت شد.', data);
        }
        catch (err) {
            return this.handle(err, res);
        }
    }
    async logs(req, res) {
        try {
            const data = await operations_service_1.operationsService.logs();
            return (0, api_response_1.sendSuccess)(res, 200, 'لاگ‌ها دریافت شدند.', { logs: data });
        }
        catch (err) {
            return this.handle(err, res);
        }
    }
    handle(err, res) {
        const msg = err.message;
        switch (msg) {
            case 'GATEWAY_NOT_FOUND':
                return (0, api_response_1.sendError)(res, 404, 'درگاه یافت نشد.');
            case 'TERMINAL_NOT_FOUND':
                return (0, api_response_1.sendError)(res, 404, 'پایانه یافت نشد.');
            case 'PROVIDER_NOT_SUPPORTED':
                return (0, api_response_1.sendError)(res, 400, 'این ارائه‌دهنده پشتیبانی نمی‌شود.');
            case 'OPERATION_NOT_SUPPORTED':
                return (0, api_response_1.sendError)(res, 400, 'عملیات پشتیبانی نمی‌شود.');
            default:
                return (0, api_response_1.sendError)(res, 500, 'خطای داخلی در اجرای عملیات.');
        }
    }
}
exports.OperationsController = OperationsController;
exports.operationsController = new OperationsController();
