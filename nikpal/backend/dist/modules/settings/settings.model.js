"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SettingsModel = void 0;
const mongoose_1 = require("mongoose");
const settingsSchema = new mongoose_1.Schema({
    defaultLanguage: { type: String, default: 'fa' },
    defaultCurrency: { type: String, default: 'IRR' },
    timeZone: { type: String, default: 'Asia/Tehran' },
    settlementHour: { type: String, default: '02:00' },
    settlementEnabled: { type: Boolean, default: true },
    maintenanceMode: { type: Boolean, default: false },
    passwordPolicy: { type: String, default: 'strong' },
    sessionTimeoutMinutes: { type: Number, default: 60 },
    maxFailedLogins: { type: Number, default: 5 },
    defaultFeeMethod: { type: String, default: 'standard' },
    defaultGatewayTimeoutMs: { type: Number, default: 30000 },
    notificationPreferences: { type: mongoose_1.Schema.Types.Mixed, default: {} },
    // Settlement fee
    feePercent: { type: Number, default: 1.5, min: 0, max: 100 },
    feeFixed: { type: Number, default: 0, min: 0 },
    // Developer settings
    developerMode: { type: Boolean, default: false },
    paymentDebug: { type: Boolean, default: false },
    showPaymentUrl: { type: Boolean, default: false },
    showGatewayRequests: { type: Boolean, default: false },
    showGatewayResponses: { type: Boolean, default: false },
    enableSandboxViewer: { type: Boolean, default: false },
}, { timestamps: true });
exports.SettingsModel = (0, mongoose_1.model)('Settings', settingsSchema);
