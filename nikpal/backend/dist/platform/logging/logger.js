"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.systemLog = exports.auditLog = exports.notificationLog = exports.webhookLog = exports.settlementLog = exports.paymentsLog = exports.securityLog = exports.authLog = exports.appLog = exports.baseLogger = void 0;
exports.createCategoryLogger = createCategoryLogger;
const winston_1 = __importDefault(require("winston"));
const winston_daily_rotate_file_1 = __importDefault(require("winston-daily-rotate-file"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const config_1 = require("../config/config");
const cfg = (0, config_1.getConfig)();
const logDir = path_1.default.resolve(process.cwd(), cfg.logging.directory);
if (!fs_1.default.existsSync(logDir))
    fs_1.default.mkdirSync(logDir, { recursive: true });
const format = cfg.logging.json
    ? winston_1.default.format.combine(winston_1.default.format.timestamp(), winston_1.default.format.json())
    : winston_1.default.format.combine(winston_1.default.format.colorize(), winston_1.default.format.timestamp(), winston_1.default.format.simple());
const transports = [
    new winston_1.default.transports.Console({ level: cfg.nodeEnv === 'production' ? 'info' : 'debug' }),
    new winston_daily_rotate_file_1.default({
        dirname: logDir,
        filename: '%DATE%.log',
        datePattern: 'YYYY-MM-DD',
        zippedArchive: true,
        maxFiles: '14d',
        level: cfg.logging.level,
    }),
];
exports.baseLogger = winston_1.default.createLogger({
    level: cfg.logging.level,
    format,
    defaultMeta: { service: 'nikpal-backend' },
    transports,
});
function createCategoryLogger(category) {
    return exports.baseLogger.child({ category });
}
exports.appLog = createCategoryLogger('application');
exports.authLog = createCategoryLogger('authentication');
exports.securityLog = createCategoryLogger('security');
exports.paymentsLog = createCategoryLogger('payments');
exports.settlementLog = createCategoryLogger('settlement');
exports.webhookLog = createCategoryLogger('webhook');
exports.notificationLog = createCategoryLogger('notification');
exports.auditLog = createCategoryLogger('audit');
exports.systemLog = createCategoryLogger('system');
