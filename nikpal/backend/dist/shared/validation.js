"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateRequest = validateRequest;
const express_validator_1 = require("express-validator");
const api_response_1 = require("./api-response");
const logger_1 = require("../platform/logging/logger");
const FIELD_LABELS = {
    name: 'نام درگاه',
    displayName: 'نام نمایشی',
    providerCode: 'کد ارائه‌دهنده',
    provider: 'ارائه‌دهنده',
    type: 'نوع درگاه',
    environment: 'محیط',
    status: 'وضعیت',
    priority: 'اولویت',
    weight: 'وزن',
    routingStrategy: 'استراتژی مسیریابی',
    supportedMethods: 'روش‌های پرداخت',
    supportedCurrencies: 'ارزها',
    settlementAccount: 'حساب تسویه',
    merchantAccount: 'حساب پذیرنده',
    apiEndpoint: 'نقطه پایانی API',
    verifyEndpoint: 'نقطه پایانی تایید',
    refundEndpoint: 'نقطه پایانی بازپرداخت',
    timeout: 'زمان انتظار',
    settlementDelay: 'تأخیر تسویه',
    dailyLimit: 'سقف روزانه',
    monthlyLimit: 'سقف ماهانه',
    maxTransaction: 'بیشترین مبلغ تراکنش',
    minTransaction: 'کمترین مبلغ تراکنش',
    feeModel: 'مدل کارمزد',
    notes: 'یادداشت‌ها',
    title: 'عنوان',
    content: 'محتوا',
    terminalId: 'شناسه پایانه',
    acceptorId: 'شناسه پذیرنده',
    merchantId: 'شناسه پذیرنده',
    bankTerminalCode: 'کد ترمینال بانک',
    psp: 'PSP',
    reason: 'دلیل',
    id: 'شناسه',
    ruleId: 'شناسه قانون مسیریابی',
    noteId: 'شناسه یادداشت',
};
function toReadableMessage(err) {
    const label = FIELD_LABELS[err.path] ?? err.path ?? 'فیلد';
    const msg = err.msg;
    if (msg && msg !== 'Invalid value')
        return msg;
    return `مقدار وارد شده برای «${label}» معتبر نیست.`;
}
function validateRequest(req, res, next) {
    const result = (0, express_validator_1.validationResult)(req);
    if (!result.isEmpty()) {
        const errors = result.array();
        const decorated = errors.map((e) => ({ ...e, msg: toReadableMessage(e) }));
        const firstMsg = decorated[0]?.msg || 'داده‌های ارسالی معتبر نیستند.';
        logger_1.appLog.warn('Validation failed', { path: req.path, body: req.body, errors: decorated });
        (0, api_response_1.sendError)(res, 422, firstMsg, decorated);
        return;
    }
    next();
}
