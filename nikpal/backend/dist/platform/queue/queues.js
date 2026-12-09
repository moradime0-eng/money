"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.deadLetterQueue = exports.reportsQueue = exports.webhookQueue = exports.settlementQueue = exports.notificationsQueue = exports.queueManager = exports.QueueManager = void 0;
const bullmq_1 = require("bullmq");
const config_1 = require("../config/config");
class QueueManager {
    connection;
    prefix;
    constructor() {
        const cfg = (0, config_1.getConfig)();
        this.connection = {
            host: cfg.redis.host,
            port: cfg.redis.port,
            db: cfg.redis.db,
            password: cfg.redis.password ?? undefined,
            maxRetriesPerRequest: 1,
        };
        this.prefix = cfg.queue.prefix;
    }
    create(name, processor, defaultJobOpts) {
        const queue = new bullmq_1.Queue(name, { connection: this.connection, prefix: this.prefix, defaultJobOptions: defaultJobOpts });
        const events = new bullmq_1.QueueEvents(name, { connection: this.connection, prefix: this.prefix });
        const handles = { queue, events };
        if (processor) {
            handles.worker = new bullmq_1.Worker(name, processor, { connection: this.connection, prefix: this.prefix });
        }
        return handles;
    }
}
exports.QueueManager = QueueManager;
exports.queueManager = new QueueManager();
exports.notificationsQueue = exports.queueManager.create('notifications');
exports.settlementQueue = exports.queueManager.create('settlement');
exports.webhookQueue = exports.queueManager.create('webhook');
exports.reportsQueue = exports.queueManager.create('reports');
exports.deadLetterQueue = exports.queueManager.create('dlq');
