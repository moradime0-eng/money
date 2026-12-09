"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cacheService = exports.CacheService = void 0;
const ioredis_1 = __importDefault(require("ioredis"));
const config_1 = require("../config/config");
class CacheService {
    client = null;
    prefix;
    ready = false;
    constructor() {
        const cfg = (0, config_1.getConfig)();
        this.prefix = cfg.redis.keyPrefix;
        if (cfg.redis.enabled) {
            try {
                this.client = new ioredis_1.default({
                    host: cfg.redis.host,
                    port: cfg.redis.port,
                    db: cfg.redis.db,
                    password: cfg.redis.password,
                    keyPrefix: cfg.redis.keyPrefix,
                    enableAutoPipelining: true,
                    maxRetriesPerRequest: 1,
                });
                this.client.on('ready', () => {
                    this.ready = true;
                });
                this.client.on('end', () => {
                    this.ready = false;
                });
                this.client.on('error', () => {
                    // Fail silently to allow graceful degradation
                });
            }
            catch {
                this.client = null;
            }
        }
    }
    available() {
        return this.client != null && this.ready;
    }
    k(key, prefix) {
        return `${prefix ?? this.prefix}${key}`;
    }
    async get(key) {
        if (!this.client)
            return null;
        const raw = await this.client.get(this.k(key));
        return raw ? JSON.parse(raw) : null;
    }
    async set(key, value, opts) {
        if (!this.client)
            return false;
        const payload = JSON.stringify(value);
        if (opts?.ttlSeconds && opts.ttlSeconds > 0) {
            await this.client.set(this.k(key, opts.prefix), payload, 'EX', opts.ttlSeconds);
        }
        else {
            await this.client.set(this.k(key, opts?.prefix), payload);
        }
        return true;
    }
    async del(key) {
        if (!this.client)
            return false;
        await this.client.del(this.k(key));
        return true;
    }
    async ttl(key) {
        if (!this.client)
            return null;
        const t = await this.client.ttl(this.k(key));
        return t;
    }
}
exports.CacheService = CacheService;
exports.cacheService = new CacheService();
