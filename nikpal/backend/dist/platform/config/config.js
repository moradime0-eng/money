"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.nodeEnvSchema = void 0;
exports.loadConfig = loadConfig;
exports.getConfig = getConfig;
const zod_1 = require("zod");
exports.nodeEnvSchema = zod_1.z.enum(['development', 'test', 'staging', 'production']).default('development');
const serverSchema = zod_1.z.object({
    port: zod_1.z.coerce.number().int().positive().default(3000),
    corsOrigin: zod_1.z.string().default('http://localhost:4200'),
    /**
     * Emit `Strict-Transport-Security`. Only turn this on once the public
     * origin is served over TLS (Traefik terminates HTTPS in production).
     * HSTS is sticky for `max-age` seconds and covers subdomains, so enabling
     * it against a plain-HTTP origin locks users out with no easy undo.
     */
    forceHttps: zod_1.z.coerce.boolean().default(false),
});
const databaseSchema = zod_1.z.object({
    mongoUri: zod_1.z.string().url().or(zod_1.z.string().regex(/^mongodb(\+srv)?:\/\//)).default('mongodb://127.0.0.1:27017/nikpal'),
});
const jwtSchema = zod_1.z.object({
    accessSecret: zod_1.z.string().min(10).default('dev-access-secret-change-me'),
    refreshSecret: zod_1.z.string().min(10).default('dev-refresh-secret-change-me'),
    accessExpiresIn: zod_1.z.string().default('15m'),
    refreshExpiresIn: zod_1.z.string().default('7d'),
    refreshCookieName: zod_1.z.string().default('nikpal_refresh_token'),
    secureCookies: zod_1.z.coerce.boolean().default(false),
});
const securitySchema = zod_1.z.object({
    enableTotp: zod_1.z.coerce.boolean().default(false),
    maxFailedLogins: zod_1.z.coerce.number().int().nonnegative().default(5),
    accountLockMinutes: zod_1.z.coerce.number().int().nonnegative().default(15),
    passwordResetMinutes: zod_1.z.coerce.number().int().nonnegative().default(15),
    rateLimitWindowMs: zod_1.z.coerce.number().int().positive().default(15 * 60 * 1000),
    rateLimitMax: zod_1.z.coerce.number().int().positive().default(100),
    credentialSecret: zod_1.z.string().min(10).default('dev-only-insecure-secret-change-me'),
});
const redisSchema = zod_1.z.object({
    enabled: zod_1.z.coerce.boolean().default(true),
    host: zod_1.z.string().default('127.0.0.1'),
    port: zod_1.z.coerce.number().int().positive().default(6379),
    db: zod_1.z.coerce.number().int().nonnegative().default(0),
    password: zod_1.z.string().optional(),
    keyPrefix: zod_1.z.string().default('nikpal:'),
});
const queueSchema = zod_1.z.object({
    prefix: zod_1.z.string().default('nikpal'),
    defaultAttempts: zod_1.z.coerce.number().int().nonnegative().default(3),
    defaultBackoffMs: zod_1.z.coerce.number().int().nonnegative().default(30_000),
});
const mailSchema = zod_1.z.object({
    from: zod_1.z.string().email().optional(),
    host: zod_1.z.string().optional(),
    port: zod_1.z.coerce.number().int().positive().optional(),
    user: zod_1.z.string().optional(),
    pass: zod_1.z.string().optional(),
});
const smsSchema = zod_1.z.object({
    provider: zod_1.z.string().optional(),
    apiKey: zod_1.z.string().optional(),
    sender: zod_1.z.string().optional(),
});
const storageSchema = zod_1.z.object({
    provider: zod_1.z.enum(['local', 's3', 'minio', 'azure', 'gcs']).default('local'),
    local: zod_1.z.object({
        rootDir: zod_1.z.string().default('uploads'),
        baseUrl: zod_1.z.string().default('http://localhost:3000/uploads'),
    }).default({ rootDir: 'uploads', baseUrl: 'http://localhost:3000/uploads' }),
    s3: zod_1.z.object({
        bucket: zod_1.z.string().optional(),
        region: zod_1.z.string().optional(),
        accessKeyId: zod_1.z.string().optional(),
        secretAccessKey: zod_1.z.string().optional(),
        endpoint: zod_1.z.string().optional(),
        forcePathStyle: zod_1.z.coerce.boolean().default(false),
    }).default({ forcePathStyle: false }),
    minio: zod_1.z.object({
        bucket: zod_1.z.string().optional(),
        endPoint: zod_1.z.string().optional(),
        port: zod_1.z.coerce.number().int().positive().optional(),
        useSSL: zod_1.z.coerce.boolean().default(false),
        accessKey: zod_1.z.string().optional(),
        secretKey: zod_1.z.string().optional(),
    }).default({ useSSL: false }),
    azure: zod_1.z.object({
        connectionString: zod_1.z.string().optional(),
        container: zod_1.z.string().optional(),
    }).default({}),
    gcs: zod_1.z.object({
        bucket: zod_1.z.string().optional(),
        keyFilename: zod_1.z.string().optional(),
    }).default({}),
});
const paymentSchema = zod_1.z.object({
    defaultGateway: zod_1.z.string().default('dummy'),
}).default({ defaultGateway: 'dummy' });
const settlementSchema = zod_1.z.object({
    hour: zod_1.z.string().default('02:00'),
    timezone: zod_1.z.string().default('Asia/Tehran'),
    enabled: zod_1.z.coerce.boolean().default(true),
    feePercent: zod_1.z.coerce.number().min(0).max(100).default(1.5),
    feeFixed: zod_1.z.coerce.number().min(0).default(0),
}).default({ hour: '02:00', timezone: 'Asia/Tehran', enabled: true, feePercent: 1.5, feeFixed: 0 });
const webhookSchema = zod_1.z.object({
    timeoutMs: zod_1.z.coerce.number().int().positive().default(5_000),
    retryAttempts: zod_1.z.coerce.number().int().nonnegative().default(5),
    retryBackoffMs: zod_1.z.coerce.number().int().nonnegative().default(60_000),
});
const merchantSchema = zod_1.z.object({
    codePrefix: zod_1.z.string().default('NKP-'),
    codePadLength: zod_1.z.coerce.number().int().positive().default(8),
    allowDuplicateEmail: zod_1.z.coerce.boolean().default(false),
});
const gatewaySchema = zod_1.z.object({
    codePrefix: zod_1.z.string().default('GW-'),
    codePadLength: zod_1.z.coerce.number().int().positive().default(6),
});
const loggingSchema = zod_1.z.object({
    level: zod_1.z.enum(['error', 'warn', 'info', 'http', 'verbose', 'debug', 'silly']).default('info'),
    directory: zod_1.z.string().default('logs'),
    json: zod_1.z.coerce.boolean().default(true),
});
const rootSchema = zod_1.z.object({
    nodeEnv: exports.nodeEnvSchema,
    server: serverSchema,
    database: databaseSchema,
    jwt: jwtSchema,
    security: securitySchema,
    redis: redisSchema,
    queue: queueSchema,
    mail: mailSchema,
    sms: smsSchema,
    storage: storageSchema,
    payment: paymentSchema,
    settlement: settlementSchema,
    webhook: webhookSchema,
    merchant: merchantSchema,
    gateway: gatewaySchema,
    logging: loggingSchema,
});
let cached = null;
function bool(v) {
    return typeof v === 'string' ? v === 'true' : undefined;
}
function loadConfig(env = process.env) {
    const parsed = rootSchema.parse({
        nodeEnv: env.NODE_ENV,
        server: {
            port: env.PORT,
            corsOrigin: env.CORS_ORIGIN,
            forceHttps: bool(env.FORCE_HTTPS),
        },
        database: {
            mongoUri: env.MONGO_URI,
        },
        jwt: {
            accessSecret: env.JWT_ACCESS_SECRET,
            refreshSecret: env.JWT_REFRESH_SECRET,
            accessExpiresIn: env.JWT_ACCESS_EXPIRES_IN,
            refreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN,
            refreshCookieName: env.REFRESH_COOKIE_NAME,
            secureCookies: bool(env.SECURE_COOKIES),
        },
        security: {
            enableTotp: bool(env.ENABLE_TOTP),
            maxFailedLogins: env.MAX_FAILED_LOGINS,
            accountLockMinutes: env.ACCOUNT_LOCK_MINUTES,
            passwordResetMinutes: env.PASSWORD_RESET_MINUTES,
            rateLimitWindowMs: env.RATE_LIMIT_WINDOW_MS,
            rateLimitMax: env.RATE_LIMIT_MAX,
            credentialSecret: env.CREDENTIAL_SECRET,
        },
        redis: {
            enabled: bool(env.REDIS_ENABLED),
            host: env.REDIS_HOST,
            port: env.REDIS_PORT,
            db: env.REDIS_DB,
            password: env.REDIS_PASSWORD,
            keyPrefix: env.REDIS_KEY_PREFIX,
        },
        queue: {
            prefix: env.QUEUE_PREFIX,
            defaultAttempts: env.QUEUE_DEFAULT_ATTEMPTS,
            defaultBackoffMs: env.QUEUE_DEFAULT_BACKOFF_MS,
        },
        mail: {
            from: env.MAIL_FROM,
            host: env.MAIL_HOST,
            port: env.MAIL_PORT,
            user: env.MAIL_USER,
            pass: env.MAIL_PASS,
        },
        sms: {
            provider: env.SMS_PROVIDER,
            apiKey: env.SMS_API_KEY,
            sender: env.SMS_SENDER,
        },
        storage: {
            provider: env.STORAGE_PROVIDER,
            local: {
                rootDir: env.STORAGE_LOCAL_ROOT_DIR,
                baseUrl: env.STORAGE_LOCAL_BASE_URL,
            },
            s3: {
                bucket: env.STORAGE_S3_BUCKET,
                region: env.STORAGE_S3_REGION,
                accessKeyId: env.STORAGE_S3_ACCESS_KEY_ID,
                secretAccessKey: env.STORAGE_S3_SECRET_ACCESS_KEY,
                endpoint: env.STORAGE_S3_ENDPOINT,
                forcePathStyle: bool(env.STORAGE_S3_FORCE_PATH_STYLE),
            },
            minio: {
                bucket: env.STORAGE_MINIO_BUCKET,
                endPoint: env.STORAGE_MINIO_ENDPOINT,
                port: env.STORAGE_MINIO_PORT,
                useSSL: bool(env.STORAGE_MINIO_USE_SSL),
                accessKey: env.STORAGE_MINIO_ACCESS_KEY,
                secretKey: env.STORAGE_MINIO_SECRET_KEY,
            },
            azure: {
                connectionString: env.STORAGE_AZURE_CONNECTION_STRING,
                container: env.STORAGE_AZURE_CONTAINER,
            },
            gcs: {
                bucket: env.STORAGE_GCS_BUCKET,
                keyFilename: env.STORAGE_GCS_KEY_FILENAME,
            },
        },
        settlement: {
            hour: env.SETTLEMENT_HOUR,
            timezone: env.SETTLEMENT_TIMEZONE ?? 'Asia/Tehran',
            enabled: env.SETTLEMENT_ENABLED ?? true,
        },
        webhook: {
            timeoutMs: env.WEBHOOK_TIMEOUT_MS,
            retryAttempts: env.WEBHOOK_RETRY_ATTEMPTS,
            retryBackoffMs: env.WEBHOOK_RETRY_BACKOFF_MS,
        },
        merchant: {
            codePrefix: env.MERCHANT_CODE_PREFIX,
            codePadLength: env.MERCHANT_CODE_PAD_LENGTH,
            allowDuplicateEmail: bool(env.MERCHANT_ALLOW_DUPLICATE_EMAIL),
        },
        gateway: {
            codePrefix: env.GATEWAY_CODE_PREFIX,
            codePadLength: env.GATEWAY_CODE_PAD_LENGTH,
        },
        payment: {
            defaultGateway: env.PAYMENT_DEFAULT_GATEWAY,
        },
        logging: {
            level: env.LOG_LEVEL,
            directory: env.LOG_DIR,
            json: bool(env.LOG_JSON),
        },
    });
    return parsed;
}
function getConfig() {
    if (!cached) {
        cached = loadConfig();
    }
    return cached;
}
