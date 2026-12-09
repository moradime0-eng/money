"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.webhookService = void 0;
const crypto_1 = __importDefault(require("crypto"));
const webhook_model_1 = require("./webhook.model");
const logger_1 = require("../../platform/logging/logger");
class WebhookService {
    /**
     * Trigger webhooks for a given event.
     * Called from payment service when a transaction status changes.
     */
    async trigger(merchantId, event, data) {
        const webhooks = await webhook_model_1.WebhookModel.find({
            merchantId,
            status: 'active',
            events: event,
            deletedAt: { $exists: false },
        }).lean();
        if (webhooks.length === 0)
            return;
        const deliveryId = crypto_1.default.randomUUID();
        const timestamp = new Date().toISOString();
        for (const webhook of webhooks) {
            // Fire and forget — don't block the caller
            this.deliver(webhook, { event, data, timestamp, deliveryId }, 1).catch((err) => {
                logger_1.webhookLog.error('Webhook delivery failed unexpectedly', { webhookId: webhook._id, error: err.message });
            });
        }
    }
    /**
     * Deliver a webhook payload with retry logic.
     * Retries up to 3 times with exponential backoff.
     */
    async deliver(webhook, payload, attempt) {
        const startTime = Date.now();
        const signature = this.sign(JSON.stringify(payload), webhook.secret);
        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 10000); // 10s timeout
            const response = await fetch(webhook.url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Webhook-Signature': signature,
                    'X-Webhook-Event': payload.event,
                    'X-Webhook-Delivery': payload.deliveryId,
                    'User-Agent': 'NikPal-Webhook/1.0',
                },
                body: JSON.stringify(payload),
                signal: controller.signal,
            });
            clearTimeout(timeout);
            const durationMs = Date.now() - startTime;
            const responseBody = await response.text().catch(() => '');
            const success = response.status >= 200 && response.status < 300;
            // Log delivery
            await webhook_model_1.WebhookDeliveryModel.create({
                webhookId: webhook._id,
                merchantId: webhook.merchantId,
                event: payload.event,
                url: webhook.url,
                payload,
                statusCode: response.status,
                responseBody: responseBody.slice(0, 2000), // limit storage
                durationMs,
                attempt,
                success,
            });
            // Update webhook status
            const update = { lastTriggeredAt: new Date() };
            if (success) {
                update.lastSuccessAt = new Date();
                update.failureCount = 0;
            }
            else {
                update.lastFailureAt = new Date();
                update.lastFailureReason = `HTTP ${response.status}: ${responseBody.slice(0, 500)}`;
                update.failureCount = (webhook.failureCount || 0) + 1;
                // Auto-disable after 10 consecutive failures
                if (update.failureCount >= 10) {
                    update.status = 'inactive';
                }
            }
            await webhook_model_1.WebhookModel.findByIdAndUpdate(webhook._id, { $set: update });
            // Retry on server errors (5xx) or network issues
            if (!success && response.status >= 500 && attempt < 3) {
                const delay = Math.pow(2, attempt) * 1000; // 2s, 4s, 8s
                setTimeout(() => {
                    this.deliver(webhook, payload, attempt + 1).catch(() => { });
                }, delay);
            }
            logger_1.webhookLog.info('Webhook delivered', {
                webhookId: webhook._id,
                event: payload.event,
                url: webhook.url,
                status: response.status,
                attempt,
                durationMs,
                success,
            });
        }
        catch (err) {
            const durationMs = Date.now() - startTime;
            const errorMsg = err.message || 'Unknown error';
            await webhook_model_1.WebhookDeliveryModel.create({
                webhookId: webhook._id,
                merchantId: webhook.merchantId,
                event: payload.event,
                url: webhook.url,
                payload,
                error: errorMsg,
                durationMs,
                attempt,
                success: false,
            });
            await webhook_model_1.WebhookModel.findByIdAndUpdate(webhook._id, {
                $set: {
                    lastTriggeredAt: new Date(),
                    lastFailureAt: new Date(),
                    lastFailureReason: errorMsg,
                },
                $inc: { failureCount: 1 },
            });
            // Retry on network errors
            if (attempt < 3) {
                const delay = Math.pow(2, attempt) * 1000;
                setTimeout(() => {
                    this.deliver(webhook, payload, attempt + 1).catch(() => { });
                }, delay);
            }
            logger_1.webhookLog.warn('Webhook delivery failed', {
                webhookId: webhook._id,
                event: payload.event,
                url: webhook.url,
                attempt,
                error: errorMsg,
            });
        }
    }
    /**
     * Generate HMAC-SHA256 signature for webhook payload.
     */
    sign(payload, secret) {
        return `sha256=${crypto_1.default.createHmac('sha256', secret).update(payload).digest('hex')}`;
    }
    /**
     * Verify a webhook signature (used by merchants to verify incoming webhooks).
     */
    verifySignature(payload, secret, signature) {
        const expected = this.sign(payload, secret);
        return crypto_1.default.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
    }
    /**
     * Generate a random webhook secret.
     */
    generateSecret() {
        return `whsec_${crypto_1.default.randomBytes(32).toString('base64url')}`;
    }
}
exports.webhookService = new WebhookService();
