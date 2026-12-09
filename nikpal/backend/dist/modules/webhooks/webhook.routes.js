"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.webhookRouter = void 0;
const express_1 = require("express");
const express_validator_1 = require("express-validator");
const async_handler_1 = require("../../shared/async-handler");
const validation_1 = require("../../shared/validation");
const webhook_model_1 = require("./webhook.model");
const webhook_service_1 = require("./webhook.service");
const api_response_1 = require("../../shared/api-response");
exports.webhookRouter = (0, express_1.Router)();
// List webhooks
exports.webhookRouter.get('/', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId)
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    const webhooks = await webhook_model_1.WebhookModel.find({ merchantId, deletedAt: { $exists: false } })
        .select('-secret')
        .sort({ createdAt: -1 })
        .lean();
    return (0, api_response_1.sendSuccess)(res, 200, 'وب‌هوک‌ها دریافت شدند.', { webhooks });
}));
// Get single webhook
exports.webhookRouter.get('/:webhookId', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId)
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    const webhook = await webhook_model_1.WebhookModel.findOne({ _id: req.params.webhookId, merchantId, deletedAt: { $exists: false } })
        .select('-secret')
        .lean();
    if (!webhook)
        return (0, api_response_1.sendError)(res, 404, 'وب‌هوک یافت نشد.');
    return (0, api_response_1.sendSuccess)(res, 200, 'وب‌هوک دریافت شد.', { webhook });
}));
// Create webhook
exports.webhookRouter.post('/', [
    (0, express_validator_1.body)('url').isURL({ require_tld: false }).withMessage('آدرس وب‌هوک معتبر نیست.'),
    (0, express_validator_1.body)('events').isArray({ min: 1 }).withMessage('حداقل یک رویداد الزامی است.'),
    (0, express_validator_1.body)('events.*').isIn(['payment.success', 'payment.failed', 'payment.pending', 'settlement.completed']).withMessage('رویداد نامعتبر.'),
    (0, express_validator_1.body)('description').optional().isString().trim(),
], validation_1.validateRequest, (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId)
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    // Limit: max 5 webhooks per merchant
    const count = await webhook_model_1.WebhookModel.countDocuments({ merchantId, deletedAt: { $exists: false } });
    if (count >= 5)
        return (0, api_response_1.sendError)(res, 422, 'حداکثر ۵ وب‌هوک مجاز است.');
    const secret = webhook_service_1.webhookService.generateSecret();
    const webhook = await webhook_model_1.WebhookModel.create({
        merchantId,
        url: req.body.url,
        secret,
        events: req.body.events,
        description: req.body.description,
        status: 'active',
        failureCount: 0,
    });
    return (0, api_response_1.sendSuccess)(res, 201, 'وب‌هوک ایجاد شد.', {
        webhook: {
            _id: webhook._id,
            url: webhook.url,
            events: webhook.events,
            status: webhook.status,
            description: webhook.description,
            createdAt: webhook.createdAt,
        },
        secret, // Only shown once!
    });
}));
// Update webhook
exports.webhookRouter.put('/:webhookId', [
    (0, express_validator_1.body)('url').optional().isURL({ require_tld: false }).withMessage('آدرس وب‌هوک معتبر نیست.'),
    (0, express_validator_1.body)('events').optional().isArray({ min: 1 }).withMessage('حداقل یک رویداد الزامی است.'),
    (0, express_validator_1.body)('events.*').optional().isIn(['payment.success', 'payment.failed', 'payment.pending', 'settlement.completed']).withMessage('رویداد نامعتبر.'),
    (0, express_validator_1.body)('status').optional().isIn(['active', 'inactive']),
    (0, express_validator_1.body)('description').optional().isString().trim(),
], validation_1.validateRequest, (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId)
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    const webhook = await webhook_model_1.WebhookModel.findOne({ _id: req.params.webhookId, merchantId, deletedAt: { $exists: false } });
    if (!webhook)
        return (0, api_response_1.sendError)(res, 404, 'وب‌هوک یافت نشد.');
    if (req.body.url !== undefined)
        webhook.url = req.body.url;
    if (req.body.events !== undefined)
        webhook.events = req.body.events;
    if (req.body.status !== undefined)
        webhook.status = req.body.status;
    if (req.body.description !== undefined)
        webhook.description = req.body.description;
    await webhook.save();
    return (0, api_response_1.sendSuccess)(res, 200, 'وب‌هوک بروزرسانی شد.', {
        webhook: {
            _id: webhook._id,
            url: webhook.url,
            events: webhook.events,
            status: webhook.status,
            description: webhook.description,
            failureCount: webhook.failureCount,
            lastTriggeredAt: webhook.lastTriggeredAt,
            lastSuccessAt: webhook.lastSuccessAt,
            lastFailureAt: webhook.lastFailureAt,
            lastFailureReason: webhook.lastFailureReason,
        },
    });
}));
// Delete webhook
exports.webhookRouter.delete('/:webhookId', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId)
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    const webhook = await webhook_model_1.WebhookModel.findOneAndUpdate({ _id: req.params.webhookId, merchantId, deletedAt: { $exists: false } }, { $set: { deletedAt: new Date() } }, { new: true });
    if (!webhook)
        return (0, api_response_1.sendError)(res, 404, 'وب‌هوک یافت نشد.');
    return (0, api_response_1.sendSuccess)(res, 200, 'وب‌هوک حذف شد.');
}));
// Rotate webhook secret
exports.webhookRouter.post('/:webhookId/rotate-secret', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId)
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    const webhook = await webhook_model_1.WebhookModel.findOne({ _id: req.params.webhookId, merchantId, deletedAt: { $exists: false } });
    if (!webhook)
        return (0, api_response_1.sendError)(res, 404, 'وب‌هوک یافت نشد.');
    const newSecret = webhook_service_1.webhookService.generateSecret();
    webhook.secret = newSecret;
    await webhook.save();
    return (0, api_response_1.sendSuccess)(res, 200, 'رمز وب‌هوک تغییر کرد.', { secret: newSecret });
}));
// List delivery logs
exports.webhookRouter.get('/:webhookId/deliveries', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId)
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    const webhook = await webhook_model_1.WebhookModel.findOne({ _id: req.params.webhookId, merchantId, deletedAt: { $exists: false } });
    if (!webhook)
        return (0, api_response_1.sendError)(res, 404, 'وب‌هوک یافت نشد.');
    const page = Number(req.query.page || 1);
    const pageSize = Math.min(Number(req.query.pageSize || 20), 100);
    const [items, total] = await Promise.all([
        webhook_model_1.WebhookDeliveryModel.find({ webhookId: webhook._id })
            .sort({ createdAt: -1 })
            .skip((page - 1) * pageSize)
            .limit(pageSize)
            .lean(),
        webhook_model_1.WebhookDeliveryModel.countDocuments({ webhookId: webhook._id }),
    ]);
    return (0, api_response_1.sendSuccess)(res, 200, 'لاگ ارسال‌ها دریافت شد.', { items, total, page, pageSize });
}));
// Test webhook
exports.webhookRouter.post('/:webhookId/test', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId)
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    const webhook = await webhook_model_1.WebhookModel.findOne({ _id: req.params.webhookId, merchantId, deletedAt: { $exists: false } });
    if (!webhook)
        return (0, api_response_1.sendError)(res, 404, 'وب‌هوک یافت نشد.');
    await webhook_service_1.webhookService.trigger(merchantId, 'payment.success', {
        test: true,
        message: 'This is a test webhook from NikPal',
    });
    return (0, api_response_1.sendSuccess)(res, 200, 'وب‌هوک آزمایشی ارسال شد.');
}));
