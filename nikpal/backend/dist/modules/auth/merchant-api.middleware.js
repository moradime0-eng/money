"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.merchantApiKeyGuard = merchantApiKeyGuard;
const merchant_model_1 = require("../merchants/merchant.model");
const api_response_1 = require("../../shared/api-response");
const logger_1 = require("../../platform/logging/logger");
async function merchantApiKeyGuard(req, res, next) {
    const header = req.headers.authorization;
    const apiKey = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!apiKey) {
        (0, api_response_1.sendError)(res, 401, 'کلید API الزامی است.');
        return;
    }
    try {
        const merchant = await merchant_model_1.MerchantModel.findOne({
            apiKey,
            apiKeyActive: true,
            deletedAt: { $exists: false },
        }).lean();
        if (!merchant) {
            logger_1.paymentsLog.warn('Invalid merchant API key attempt');
            (0, api_response_1.sendError)(res, 401, 'کلید API معتبر نیست.');
            return;
        }
        await merchant_model_1.MerchantModel.updateOne({ _id: merchant._id }, { $set: { apiKeyLastUsedAt: new Date() } });
        merchant.apiKeyLastUsedAt = new Date();
        req.merchant = merchant;
        next();
    }
    catch (error) {
        logger_1.paymentsLog.error('Merchant API key authentication failed', {
            error: error instanceof Error ? error.message : String(error),
        });
        (0, api_response_1.sendError)(res, 401, 'کلید API معتبر نیست.');
    }
}
