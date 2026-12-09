"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.notesValidators = exports.statusPatchValidator = exports.updateMerchantValidator = exports.createMerchantValidator = exports.listMerchantsValidator = void 0;
const express_validator_1 = require("express-validator");
exports.listMerchantsValidator = [
    (0, express_validator_1.query)('q').optional().isString().trim().isLength({ max: 100 }),
    (0, express_validator_1.query)('code').optional().isString().trim(),
    (0, express_validator_1.query)('status').optional().isIn(['pending', 'kyc_pending', 'active', 'suspended', 'rejected', 'archived']),
    (0, express_validator_1.query)('riskLevel').optional().isIn(['low', 'medium', 'high', 'critical']),
    (0, express_validator_1.query)('tags').optional().isArray(),
    (0, express_validator_1.query)('createdBy').optional().isString(),
    (0, express_validator_1.query)('from').optional().isISO8601(),
    (0, express_validator_1.query)('to').optional().isISO8601(),
    (0, express_validator_1.query)('page').optional().toInt().isInt({ min: 1 }),
    (0, express_validator_1.query)('pageSize').optional().toInt().isInt({ min: 1, max: 100 }),
    (0, express_validator_1.query)('sortBy').optional().isString(),
    (0, express_validator_1.query)('sortDir').optional().isIn(['asc', 'desc']),
];
exports.createMerchantValidator = [
    (0, express_validator_1.body)('businessName').isString().trim().notEmpty().withMessage('نام کسب و کار الزامی است.'),
    (0, express_validator_1.body)('legalName').isString().trim().notEmpty().isLength({ max: 180 }).withMessage('نام حقوقی الزامی است.'),
    (0, express_validator_1.body)('ownerFullName').isString().trim().notEmpty().isLength({ max: 120 }).withMessage('نام مالک الزامی است.'),
    (0, express_validator_1.body)('nationalId').isString().trim().matches(/^\d{10,11}$/).withMessage('شناسه ملی باید ۱۰ یا ۱۱ رقم باشد.'),
    (0, express_validator_1.body)('registrationNumber').isString().trim().notEmpty().withMessage('شماره ثبت الزامی است.'),
    (0, express_validator_1.body)('economicCode').optional().isString().trim(),
    (0, express_validator_1.body)('contactPerson').isString().trim().notEmpty().withMessage('نام مسئول الزامی است.'),
    (0, express_validator_1.body)('mobile').isString().trim().matches(/^09\d{9}$/).withMessage('شماره موبایل باید با ۰۹ شروع و ۱۱ رقم باشد.'),
    (0, express_validator_1.body)('email').isEmail().normalizeEmail().withMessage('ایمیل معتبر نیست.'),
    (0, express_validator_1.body)('website').optional({ values: 'falsy' }).isURL({ require_protocol: true }).withMessage('آدرس وب‌سایت باید با http یا https شروع شود.'),
    (0, express_validator_1.body)('description').optional().isString().trim(),
    (0, express_validator_1.body)('riskLevel').optional().isIn(['low', 'medium', 'high', 'critical']),
    (0, express_validator_1.body)('tags').optional().isArray(),
];
exports.updateMerchantValidator = [
    (0, express_validator_1.param)('id').isString().notEmpty(),
    (0, express_validator_1.body)('businessName').optional().isString().trim().notEmpty(),
    (0, express_validator_1.body)('legalName').optional().isString().trim().notEmpty(),
    (0, express_validator_1.body)('ownerFullName').optional().isString().trim().notEmpty().isLength({ max: 120 }),
    (0, express_validator_1.body)('nationalId').optional().isString().trim().matches(/^\d{10,11}$/),
    (0, express_validator_1.body)('registrationNumber').optional().isString().trim().notEmpty(),
    (0, express_validator_1.body)('economicCode').optional().isString().trim(),
    (0, express_validator_1.body)('contactPerson').optional().isString().trim().notEmpty(),
    (0, express_validator_1.body)('mobile').optional().isString().trim().matches(/^09\d{9}$/),
    (0, express_validator_1.body)('email').optional().isEmail().normalizeEmail(),
    (0, express_validator_1.body)('website').optional({ values: 'falsy' }).isURL({ require_protocol: true }),
    (0, express_validator_1.body)('description').optional().isString().trim(),
    (0, express_validator_1.body)('riskLevel').optional().isIn(['low', 'medium', 'high', 'critical']),
    (0, express_validator_1.body)('tags').optional().isArray(),
    (0, express_validator_1.body)('defaultGatewayId').optional({ values: 'falsy' }).isString().trim(),
    (0, express_validator_1.body)('defaultTerminalId').optional({ values: 'falsy' }).isString().trim(),
];
exports.statusPatchValidator = [
    (0, express_validator_1.param)('id').isString().notEmpty(),
    (0, express_validator_1.body)('status').isIn(['pending', 'kyc_pending', 'active', 'suspended', 'rejected', 'archived']),
    (0, express_validator_1.body)('reason').optional().isString().trim(),
];
exports.notesValidators = {
    list: [(0, express_validator_1.param)('id').isString().notEmpty()],
    create: [(0, express_validator_1.param)('id').isString().notEmpty(), (0, express_validator_1.body)('title').isString().trim().notEmpty(), (0, express_validator_1.body)('content').isString().trim().notEmpty()],
    update: [(0, express_validator_1.param)('id').isString().notEmpty(), (0, express_validator_1.param)('noteId').isString().notEmpty(), (0, express_validator_1.body)('title').optional().isString().trim(), (0, express_validator_1.body)('content').optional().isString().trim()],
    remove: [(0, express_validator_1.param)('id').isString().notEmpty(), (0, express_validator_1.param)('noteId').isString().notEmpty()],
};
