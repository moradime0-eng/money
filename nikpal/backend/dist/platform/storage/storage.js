"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.storageProvider = void 0;
exports.createStorageProvider = createStorageProvider;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const config_1 = require("../config/config");
class LocalStorageProvider {
    root;
    baseUrl;
    constructor() {
        const cfg = (0, config_1.getConfig)();
        this.root = path_1.default.resolve(process.cwd(), cfg.storage.local.rootDir);
        this.baseUrl = cfg.storage.local.baseUrl;
        if (!fs_1.default.existsSync(this.root))
            fs_1.default.mkdirSync(this.root, { recursive: true });
    }
    async upload(key, data, contentType) {
        const filePath = path_1.default.join(this.root, key);
        const dir = path_1.default.dirname(filePath);
        if (!fs_1.default.existsSync(dir))
            fs_1.default.mkdirSync(dir, { recursive: true });
        await fs_1.default.promises.writeFile(filePath, data);
        return { key, url: this.getUrl(key), size: data.length, contentType };
    }
    async delete(key) {
        const filePath = path_1.default.join(this.root, key);
        if (fs_1.default.existsSync(filePath))
            await fs_1.default.promises.unlink(filePath);
    }
    getUrl(key) {
        return `${this.baseUrl.replace(/\/$/, '')}/${key}`;
    }
}
function createStorageProvider() {
    const cfg = (0, config_1.getConfig)();
    switch (cfg.storage.provider) {
        case 'local':
            return new LocalStorageProvider();
        // Placeholders for future providers
        case 's3':
        case 'minio':
        case 'azure':
        case 'gcs':
            return new LocalStorageProvider();
        default:
            return new LocalStorageProvider();
    }
}
exports.storageProvider = createStorageProvider();
