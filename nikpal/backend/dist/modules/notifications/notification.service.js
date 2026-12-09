"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.notificationService = void 0;
const notification_model_1 = require("./notification.model");
const logger_1 = require("../../platform/logging/logger");
class NotificationService {
    clients = new Map();
    /**
     * Register an SSE connection for a merchant.
     */
    subscribe(merchantId, res) {
        // Set SSE headers
        res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            'Connection': 'keep-alive',
            'X-Accel-Buffering': 'no',
        });
        // Send initial keepalive
        res.write('event: connected\ndata: {"status":"ok"}\n\n');
        const client = { merchantId, res, connectedAt: new Date() };
        const existing = this.clients.get(merchantId) || [];
        existing.push(client);
        this.clients.set(merchantId, existing);
        // Heartbeat every 30s to keep connection alive
        const heartbeat = setInterval(() => {
            try {
                res.write(': heartbeat\n\n');
            }
            catch {
                clearInterval(heartbeat);
                this.removeClient(merchantId, res);
            }
        }, 30000);
        // Cleanup on disconnect
        res.on('close', () => {
            clearInterval(heartbeat);
            this.removeClient(merchantId, res);
        });
        logger_1.notificationLog.info('SSE client connected', { merchantId, totalClients: this.getClientCount(merchantId) });
    }
    /**
     * Remove a disconnected SSE client.
     */
    removeClient(merchantId, res) {
        const clients = this.clients.get(merchantId);
        if (!clients)
            return;
        const filtered = clients.filter(c => c.res !== res);
        if (filtered.length === 0) {
            this.clients.delete(merchantId);
        }
        else {
            this.clients.set(merchantId, filtered);
        }
        logger_1.notificationLog.info('SSE client disconnected', { merchantId, remainingClients: filtered.length });
    }
    /**
     * Send an event to all connected clients for a merchant.
     */
    broadcast(merchantId, event, data) {
        const clients = this.clients.get(merchantId);
        if (!clients || clients.length === 0)
            return;
        const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
        for (const client of clients) {
            try {
                client.res.write(payload);
            }
            catch {
                this.removeClient(merchantId, client.res);
            }
        }
    }
    /**
     * Get number of connected clients for a merchant.
     */
    getClientCount(merchantId) {
        return this.clients.get(merchantId)?.length ?? 0;
    }
    /**
     * Create a notification and broadcast it via SSE.
     */
    async notify(merchantId, type, title, body, metadata) {
        const notification = await notification_model_1.NotificationModel.create({
            merchantId,
            type,
            title,
            body,
            metadata,
            status: 'unread',
        });
        const payload = {
            _id: notification._id,
            type: notification.type,
            title: notification.title,
            body: notification.body,
            metadata: notification.metadata,
            status: notification.status,
            createdAt: notification.createdAt,
        };
        // Broadcast via SSE
        this.broadcast(merchantId, 'notification', payload);
        logger_1.notificationLog.info('Notification created', { merchantId, type, title });
        return notification;
    }
    /**
     * Get unread count for a merchant.
     */
    async getUnreadCount(merchantId) {
        return notification_model_1.NotificationModel.countDocuments({ merchantId, status: 'unread' });
    }
    /**
     * List notifications for a merchant.
     */
    async list(merchantId, page = 1, pageSize = 20) {
        const [items, total, unreadCount] = await Promise.all([
            notification_model_1.NotificationModel.find({ merchantId })
                .sort({ createdAt: -1 })
                .skip((page - 1) * pageSize)
                .limit(pageSize)
                .lean(),
            notification_model_1.NotificationModel.countDocuments({ merchantId }),
            notification_model_1.NotificationModel.countDocuments({ merchantId, status: 'unread' }),
        ]);
        return { items, total, unreadCount, page, pageSize };
    }
    /**
     * Mark a notification as read.
     */
    async markAsRead(notificationId, merchantId) {
        const result = await notification_model_1.NotificationModel.findOneAndUpdate({ _id: notificationId, merchantId, status: 'unread' }, { $set: { status: 'read', readAt: new Date() } });
        if (result) {
            this.broadcast(merchantId, 'read', { _id: notificationId });
        }
        return !!result;
    }
    /**
     * Mark all notifications as read for a merchant.
     */
    async markAllAsRead(merchantId) {
        const result = await notification_model_1.NotificationModel.updateMany({ merchantId, status: 'unread' }, { $set: { status: 'read', readAt: new Date() } });
        this.broadcast(merchantId, 'read-all', {});
        return result.modifiedCount;
    }
}
exports.notificationService = new NotificationService();
