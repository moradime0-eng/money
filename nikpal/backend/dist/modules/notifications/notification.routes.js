"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.notificationRouter = void 0;
const express_1 = require("express");
const async_handler_1 = require("../../shared/async-handler");
const notification_service_1 = require("./notification.service");
const api_response_1 = require("../../shared/api-response");
exports.notificationRouter = (0, express_1.Router)();
// SSE endpoint for real-time notifications
exports.notificationRouter.get('/stream', (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId) {
        (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
        return;
    }
    notification_service_1.notificationService.subscribe(merchantId, res);
});
// List notifications
exports.notificationRouter.get('/', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId)
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    const page = Number(req.query.page || 1);
    const pageSize = Math.min(Number(req.query.pageSize || 20), 100);
    const data = await notification_service_1.notificationService.list(merchantId, page, pageSize);
    return (0, api_response_1.sendSuccess)(res, 200, 'اعلان‌ها دریافت شدند.', data);
}));
// Unread count
exports.notificationRouter.get('/unread-count', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId)
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    const count = await notification_service_1.notificationService.getUnreadCount(merchantId);
    return (0, api_response_1.sendSuccess)(res, 200, 'تعداد اعلان‌های خوانده‌نشده.', { count });
}));
// Mark one as read
exports.notificationRouter.patch('/:notificationId/read', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId)
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    const success = await notification_service_1.notificationService.markAsRead(String(req.params.notificationId), merchantId);
    if (!success)
        return (0, api_response_1.sendError)(res, 404, 'اعلان یافت نشد.');
    return (0, api_response_1.sendSuccess)(res, 200, 'اعلان خوانده شد.');
}));
// Mark all as read
exports.notificationRouter.patch('/read-all', (0, async_handler_1.asyncHandler)(async (req, res) => {
    const merchantId = req.user?.merchantId;
    if (!merchantId)
        return (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
    const count = await notification_service_1.notificationService.markAllAsRead(merchantId);
    return (0, api_response_1.sendSuccess)(res, 200, `${count} اعلان خوانده شد.`, { count });
}));
