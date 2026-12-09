"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.encryptJSON = encryptJSON;
exports.decryptJSON = decryptJSON;
const crypto_1 = __importDefault(require("crypto"));
const config_1 = require("../config/config");
// Lightweight AES-256-GCM encryption for provider credentials at rest.
// Key is derived from a configured secret (fallback for dev only).
function getKey() {
    const secret = (0, config_1.getConfig)().security?.credentialSecret ?? 'dev-only-insecure-secret-change-me';
    return crypto_1.default.createHash('sha256').update(secret).digest();
}
function encryptJSON(value) {
    if (value === undefined || value === null)
        return '';
    const iv = crypto_1.default.randomBytes(12);
    const cipher = crypto_1.default.createCipheriv('aes-256-gcm', getKey(), iv);
    const json = JSON.stringify(value);
    const enc = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}
function decryptJSON(payload) {
    if (!payload)
        return null;
    try {
        const [ivHex, tagHex, dataHex] = payload.split(':');
        const decipher = crypto_1.default.createDecipheriv('aes-256-gcm', getKey(), Buffer.from(ivHex, 'hex'));
        decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
        const dec = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
        return JSON.parse(dec.toString('utf8'));
    }
    catch {
        return null;
    }
}
