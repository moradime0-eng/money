"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.totpProvider = exports.EmailOtpProvider = exports.SmsOtpProvider = exports.TotpProvider = void 0;
const speakeasy_1 = __importDefault(require("speakeasy"));
class TotpProvider {
    generateSecret(label) {
        return speakeasy_1.default.generateSecret({ name: `NikPal:${label}`, length: 32 }).base32;
    }
    verify(token, secret) {
        return speakeasy_1.default.totp.verify({ secret, encoding: 'base32', token, window: 1 });
    }
}
exports.TotpProvider = TotpProvider;
class SmsOtpProvider {
    generateSecret() {
        throw new Error('SMS OTP provider is prepared for future implementation.');
    }
    verify() {
        throw new Error('SMS OTP provider is prepared for future implementation.');
    }
}
exports.SmsOtpProvider = SmsOtpProvider;
class EmailOtpProvider {
    generateSecret() {
        throw new Error('Email OTP provider is prepared for future implementation.');
    }
    verify() {
        throw new Error('Email OTP provider is prepared for future implementation.');
    }
}
exports.EmailOtpProvider = EmailOtpProvider;
exports.totpProvider = new TotpProvider();
