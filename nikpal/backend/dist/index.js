"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.app = void 0;
// Must be the first import: loads .env and resolves docker secrets before any
// module performs a top-level process.env read.
require("./platform/config/load-env");
const express_1 = __importDefault(require("express"));
const mongoose_1 = __importDefault(require("mongoose"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const morgan_1 = __importDefault(require("morgan"));
const compression_1 = __importDefault(require("compression"));
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const express_mongo_sanitize_1 = __importDefault(require("express-mongo-sanitize"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const database_1 = require("./config/database");
// Legacy env stays for backward compatibility in a few places; new code should use getConfig()
const config_1 = require("./platform/config/config");
const logger_1 = require("./platform/logging/logger");
const auth_routes_1 = require("./modules/auth/auth.routes");
const merchant_api_routes_1 = require("./modules/auth/merchant-api.routes");
const settings_routes_1 = require("./modules/settings/settings.routes");
const feature_flags_routes_1 = require("./modules/feature-flags/feature-flags.routes");
const merchant_routes_1 = require("./modules/merchants/merchant.routes");
const gateway_routes_1 = require("./modules/gateways/gateway.routes");
const payment_routes_1 = require("./modules/payment/payment.routes");
const public_payment_routes_1 = require("./modules/payment/public-payment.routes");
const sandbox_routes_1 = require("./modules/payment/sandbox.routes");
const settlement_routes_1 = require("./modules/settlements/settlement.routes");
const merchant_portal_routes_1 = require("./modules/merchant-portal/merchant-portal.routes");
const webhook_routes_1 = require("./modules/webhooks/webhook.routes");
const notification_routes_1 = require("./modules/notifications/notification.routes");
const auth_service_1 = require("./modules/auth/auth.service");
const api_response_1 = require("./shared/api-response");
const cache_1 = require("./platform/redis/cache");
const storage_1 = require("./platform/storage/storage");
const scheduler_1 = require("./platform/scheduler/scheduler");
const settlement_job_1 = require("./modules/settlements/settlement.job");
const auth_middleware_1 = require("./modules/auth/auth.middleware");
const async_handler_1 = require("./shared/async-handler");
const merchant_model_1 = require("./modules/merchants/merchant.model");
const transaction_model_1 = require("./modules/payment/transaction.model");
const gateway_model_1 = require("./modules/gateways/gateway.model");
const api_response_2 = require("./shared/api-response");
const spa_1 = require("./platform/web/spa");
const app = (0, express_1.default)();
exports.app = app;
const cfg = (0, config_1.getConfig)();
const port = cfg.server.port;
app.disable('x-powered-by');
// Helmet headers apply to the API and to the SPA alike in production, because
// Express now serves the Angular bundle itself. The CSP default is therefore
// overridden for what the built bundle actually needs:
//   * style-src 'unsafe-inline' — the emitted index.html inlines critical CSS
//     and Angular Material injects component styles at runtime
//   * fonts.googleapis.com / fonts.gstatic.com — index.html loads the
//     Vazirmatn + Material Symbols webfonts from the CDN
//   * img-src blob: — the gateway-ops views download JSON reports through
//     URL.createObjectURL, and trustseal.enamad.ir serves the footer seal
app.use((0, helmet_1.default)({
    contentSecurityPolicy: {
        directives: {
            ...helmet_1.default.contentSecurityPolicy.getDefaultDirectives(),
            // 'unsafe-inline' here is REQUIRED, not lazy. The production
            // index.html ships Angular's non-blocking CSS pattern:
            //
            //   <link rel="stylesheet" href="styles-<hash>.css" media="print"
            //         onload="this.media='all'">
            //
            // The stylesheet is deliberately marked media="print" so it downloads
            // without blocking render; the inline onload flips it to media="all".
            // Under `script-src-attr 'none'` that handler is blocked, the media
            // attribute never changes, and the entire stylesheet stays print-only
            // — so NOTHING in the screen render is styled, including
            // `.mat-icon { font-family: 'Material Symbols Rounded' }`, which makes
            // every icon render as raw ligature text ("account_balance").
            //
            // Enabling 'unsafe-inline' for script-src-attr only permits inline
            // event HANDLERS. `<script>` blocks without a nonce/hash remain blocked
            // by script-src, so this does not open the page to injected scripts.
            'script-src-attr': ["'unsafe-inline'"],
            'style-src': ["'self'", "'unsafe-inline'"],
            'style-src-elem': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
            'font-src': ["'self'", 'data:', 'https://fonts.gstatic.com'],
            'img-src': ["'self'", 'data:', 'blob:', 'https://trustseal.enamad.ir'],
            // MUST be disabled. Helmet enables this by default, and it makes the
            // browser rewrite every relative subresource (`main-<hash>.js`,
            // `styles-<hash>.css`) from http:// to https:// before requesting it.
            // Terminating TLS is Traefik's job in front of this container, so on
            // a plain-HTTP origin (local testing, or an internal port-forward)
            // every asset fails with ERR_CONNECTION_REFUSED and the SPA renders
            // as unstyled HTML. HSTS (see below) is what actually enforces HTTPS.
            'upgrade-insecure-requests': null,
        },
    },
    // The SPA is same-origin, so cross-origin subresources are not needed.
    crossOriginResourcePolicy: { policy: 'same-origin' },
    // Helmet's default is `no-referrer`; the nginx tier this replaces sent
    // `strict-origin-when-cross-origin`, which is friendlier to outbound
    // analytics and to gateway providers while still withholding the path.
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    // HSTS is deliberately kept OFF by default. It is only honoured over TLS,
    // but advertising max-age on an HTTP-only origin makes the browser pin a
    // user (and their other subdomains) to HTTPS with no way to back out.
    // Traefik terminates TLS in production, so it should emit HSTS there.
    hsts: cfg.nodeEnv === 'production' && cfg.server.forceHttps ? { maxAge: 15552000 } : false,
}));
app.use((0, cors_1.default)({ origin: cfg.server.corsOrigin, credentials: true }));
// Rate limiter - exclude payment callbacks (called by banks)
const limiter = (0, express_rate_limit_1.default)({
    windowMs: cfg.security.rateLimitWindowMs,
    max: cfg.security.rateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
});
// Scoped to the API surface. This used to guard every path, which was safe when
// nginx terminated all static traffic — but now that Express serves the SPA, an
// unthrottled request could otherwise count the ~30 bundle requests behind a
// single page load against the client's quota and lock them out of the API.
app.use((req, res, next) => {
    // Skip rate limiting for payment callbacks (banks may retry)
    if (req.path.startsWith('/api/v1/payment/callback') || req.path.startsWith('/api/v1/payments')) {
        return next();
    }
    if (!req.path.startsWith('/api') && !req.path.startsWith('/sandbox')) {
        return next();
    }
    limiter(req, res, next);
});
// Keep hashed bundle requests out of the access log. One page load pulls ~30
// assets, and logging each one buries the API traffic that actually matters.
// The API, the SPA shell and error responses are still logged.
app.use((0, morgan_1.default)('combined', {
    skip: (req) => (0, spa_1.isStaticAssetRequest)(req),
}));
// Gzip/deflate/br for API payloads and static bundles. Must run before any
// response-producing middleware to be effective, and is a no-op when the client
// sends no Accept-Encoding.
app.use((0, compression_1.default)());
app.use(express_1.default.json());
app.use(express_1.default.urlencoded({ extended: true }));
app.use((0, cookie_parser_1.default)());
app.use((0, express_mongo_sanitize_1.default)());
app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'nikpal-backend' });
});
app.get('/health/database', async (_req, res) => {
    // 0=disconnected, 1=connected, 2=connecting, 3=disconnecting
    const stateNum = mongoose_1.default.connection.readyState;
    let stateName = 'unknown';
    switch (stateNum) {
        case 0:
            stateName = 'disconnected';
            break;
        case 1:
            stateName = 'connected';
            break;
        case 2:
            stateName = 'connecting';
            break;
        case 3:
            stateName = 'disconnecting';
            break;
    }
    const status = stateName === 'connected' ? 'ok' : stateName === 'connecting' ? 'degraded' : 'down';
    res.json({ status, state: stateName });
});
app.get('/health/redis', async (_req, res) => {
    res.json({ status: cache_1.cacheService.available() ? 'ok' : 'degraded' });
});
app.get('/health/storage', async (_req, res) => {
    // For local storage, assume ok if provider is constructed
    res.json({ status: storage_1.storageProvider ? 'ok' : 'degraded' });
});
app.get('/health/queue', async (_req, res) => {
    // BullMQ has no cheap ping without redis; mirror redis availability
    res.json({ status: cache_1.cacheService.available() ? 'ok' : 'degraded' });
});
app.use('/api/auth', auth_routes_1.authRouter);
app.use('/api/v1/auth', merchant_api_routes_1.merchantApiRouter);
app.use('/api/settings', settings_routes_1.settingsRouter);
app.use('/api/feature-flags', feature_flags_routes_1.featureFlagsRouter);
app.use('/api/merchants', merchant_routes_1.merchantsRouter);
app.use('/api/gateways', gateway_routes_1.gatewaysRouter);
app.use('/api/v1/payment', payment_routes_1.paymentRouter);
app.use('/api/v1/payments', public_payment_routes_1.publicPaymentRouter);
app.use('/api/v1/merchant', merchant_portal_routes_1.merchantPortalRouter);
app.use('/api/v1/merchant/webhooks', webhook_routes_1.webhookRouter);
app.use('/api/v1/merchant/notifications', notification_routes_1.notificationRouter);
app.use('/api/v1/settlements', settlement_routes_1.settlementRouter);
app.use('/sandbox', sandbox_routes_1.sandboxRouter);
// WooCommerce plugin download
app.get('/api/v1/plugins/nikpal-woocommerce/download', (_req, res) => {
    const pluginDir = path_1.default.resolve(__dirname, '../../plugins/nikpal-woocommerce-gateway');
    if (!fs_1.default.existsSync(pluginDir)) {
        res.status(404).json({ success: false, message: 'Plugin not found.' });
        return;
    }
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const archiver = require('archiver');
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="nikpal-woocommerce-gateway.zip"');
    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.on('error', (err) => { throw err; });
    archive.pipe(res);
    archive.directory(pluginDir, 'nikpal-woocommerce-gateway');
    archive.finalize();
});
// Admin dashboard summary endpoint
app.get('/api/v1/admin/dashboard', auth_middleware_1.authGuard, (0, async_handler_1.asyncHandler)(async (req, res) => {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const [totalMerchants, activeMerchants, todayTransactions, todaySuccessful, todayFailed, todayAmountAgg, monthAmountAgg, recentTransactions, recentMerchants, gatewaySummary,] = await Promise.all([
        merchant_model_1.MerchantModel.countDocuments({ deletedAt: { $exists: false } }),
        merchant_model_1.MerchantModel.countDocuments({ deletedAt: { $exists: false }, status: 'active', isActive: true }),
        transaction_model_1.TransactionModel.countDocuments({ createdAt: { $gte: startOfDay } }),
        transaction_model_1.TransactionModel.countDocuments({ createdAt: { $gte: startOfDay }, status: { $in: ['SUCCESS', 'VERIFIED'] } }),
        transaction_model_1.TransactionModel.countDocuments({ createdAt: { $gte: startOfDay }, status: { $in: ['FAILED', 'CANCELED', 'CANCELLED', 'VERIFY_FAILED', 'REQUEST_FAILED'] } }),
        transaction_model_1.TransactionModel.aggregate([
            { $match: { createdAt: { $gte: startOfDay }, status: { $in: ['SUCCESS', 'VERIFIED'] } } },
            { $group: { _id: null, total: { $sum: '$amount' } } },
        ]),
        transaction_model_1.TransactionModel.aggregate([
            { $match: { createdAt: { $gte: startOfMonth }, status: { $in: ['SUCCESS', 'VERIFIED'] } } },
            { $group: { _id: null, total: { $sum: '$amount' } } },
        ]),
        transaction_model_1.TransactionModel.find().sort({ createdAt: -1 }).limit(8).lean(),
        merchant_model_1.MerchantModel.find({ deletedAt: { $exists: false } }).sort({ createdAt: -1 }).limit(5).lean(),
        gateway_model_1.GatewayModel.find({ deletedAt: { $exists: false } }).select('name displayName status providerCode environment').sort({ priority: 1 }).lean(),
    ]);
    return (0, api_response_2.sendSuccess)(res, 200, 'داشبورد ادمین دریافت شد.', {
        merchants: { total: totalMerchants, active: activeMerchants },
        today: {
            transactions: todayTransactions,
            successful: todaySuccessful,
            failed: todayFailed,
            amount: todayAmountAgg[0]?.total ?? 0,
        },
        month: { amount: monthAmountAgg[0]?.total ?? 0 },
        recentTransactions,
        recentMerchants,
        gateways: gatewaySummary,
    });
}));
app.get('/api/v1/admin/reports', auth_middleware_1.authGuard, (0, async_handler_1.asyncHandler)(async (req, res) => {
    const period = String(req.query.period || 'month');
    const now = new Date();
    let dateFilter = {};
    if (period === 'today') {
        dateFilter = { createdAt: { $gte: new Date(now.getFullYear(), now.getMonth(), now.getDate()) } };
    }
    else if (period === 'week') {
        const d = new Date(now);
        d.setDate(d.getDate() - 7);
        dateFilter = { createdAt: { $gte: d } };
    }
    else if (period === 'month') {
        dateFilter = { createdAt: { $gte: new Date(now.getFullYear(), now.getMonth(), 1) } };
    }
    else if (period === 'year') {
        dateFilter = { createdAt: { $gte: new Date(now.getFullYear(), 0, 1) } };
    }
    const match = { ...dateFilter };
    const [byStatus, byGateway, dailyAgg, topMerchantsAgg, totalAgg] = await Promise.all([
        transaction_model_1.TransactionModel.aggregate([
            { $match: match },
            { $group: { _id: '$status', count: { $sum: 1 }, amount: { $sum: '$amount' } } },
            { $sort: { count: -1 } },
        ]),
        transaction_model_1.TransactionModel.aggregate([
            { $match: match },
            { $group: { _id: '$gatewayId', count: { $sum: 1 }, amount: { $sum: '$amount' }, successCount: { $sum: { $cond: [{ $in: ['$status', ['SUCCESS', 'VERIFIED']] }, 1, 0] } } } },
            { $sort: { count: -1 } },
            { $limit: 10 },
        ]),
        transaction_model_1.TransactionModel.aggregate([
            { $match: match },
            { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 }, amount: { $sum: '$amount' } } },
            { $sort: { _id: 1 } },
            { $limit: 30 },
        ]),
        transaction_model_1.TransactionModel.aggregate([
            { $match: { ...match, status: { $in: ['SUCCESS', 'VERIFIED'] } } },
            { $group: { _id: '$merchantId', count: { $sum: 1 }, amount: { $sum: '$amount' } } },
            { $sort: { amount: -1 } },
            { $limit: 10 },
        ]),
        transaction_model_1.TransactionModel.aggregate([
            { $match: match },
            { $group: { _id: null, total: { $sum: 1 }, amount: { $sum: '$amount' }, successCount: { $sum: { $cond: [{ $in: ['$status', ['SUCCESS', 'VERIFIED']] }, 1, 0] } } } },
        ]),
    ]);
    const totalTx = totalAgg[0]?.total ?? 0;
    const totalAmount = totalAgg[0]?.amount ?? 0;
    const successCount = totalAgg[0]?.successCount ?? 0;
    const successfulRate = totalTx > 0 ? (successCount / totalTx) * 100 : 0;
    const averageAmount = totalTx > 0 ? Math.round(totalAmount / totalTx) : 0;
    const topMerchantIds = topMerchantsAgg.map((m) => m._id);
    const merchantDocs = await merchant_model_1.MerchantModel.find({ merchantId: { $in: topMerchantIds } }).select('merchantId businessName').lean();
    const merchantMap = new Map(merchantDocs.map((m) => [m.merchantId, m.businessName]));
    return (0, api_response_2.sendSuccess)(res, 200, 'گزارشات دریافت شد.', {
        summary: { totalTransactions: totalTx, totalAmount, successfulRate, averageAmount },
        byStatus: byStatus.map((s) => ({ status: s._id, count: s.count, amount: s.amount })),
        byGateway: byGateway.map((g) => ({ gatewayId: g._id, count: g.count, amount: g.amount, successRate: g.count > 0 ? (g.successCount / g.count) * 100 : 0 })),
        dailyTrend: dailyAgg.map((d) => ({ date: d._id, count: d.count, amount: d.amount })),
        topMerchants: topMerchantsAgg.map((m) => ({ merchantId: m._id, businessName: merchantMap.get(m._id) || m._id, count: m.count, amount: m.amount })),
    });
}));
// Catch-all: ensure every /api request that didn't match a route returns JSON, not HTML.
app.use('/api', (_req, res) => {
    (0, api_response_1.sendError)(res, 404, 'مسیر API یافت نشد.');
});
// Serve the compiled Angular bundle. Registered last so it only ever handles
// requests that no API route claimed. No-op unless NODE_ENV=production, so
// local development still uses `ng serve` + proxy.conf.json.
(0, spa_1.serveWebClient)(app, cfg);
app.use((err, _req, res, _next) => {
    logger_1.appLog.error(err.message, { stack: err.stack });
    if (err instanceof auth_service_1.AuthError) {
        (0, api_response_1.sendError)(res, err.statusCode, err.message);
        return;
    }
    (0, api_response_1.sendError)(res, 500, 'خطای داخلی سرور.');
});
if (require.main === module) {
    (0, database_1.connectDatabase)()
        .then(() => {
        app.listen(port, () => {
            logger_1.appLog.info(`NikPal backend listening on port ${port}`);
            // start scheduler after server is up
            scheduler_1.scheduler.start();
            // Register and schedule settlement job dynamically
            (0, settlement_job_1.getSettlementSchedule)()
                .then((schedule) => {
                scheduler_1.scheduler.register('prepare_daily_settlements', schedule, settlement_job_1.settlementJob);
                // Re-start to pick up the new job
                scheduler_1.scheduler.start();
            })
                .catch((err) => {
                logger_1.appLog.error('Failed to get settlement schedule, using default 02:00', { error: err });
                scheduler_1.scheduler.register('prepare_daily_settlements', '0 2 * * *', settlement_job_1.settlementJob);
                scheduler_1.scheduler.start();
            });
        });
    })
        .catch((error) => {
        logger_1.appLog.error('Failed to start backend', { error });
        process.exit(1);
    });
}
