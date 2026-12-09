"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.settlementValidators = exports.routingValidators = exports.operationsValidators = exports.terminalValidators = exports.notesValidators = exports.statusPatchValidator = exports.updateGatewayValidator = exports.createGatewayValidator = exports.listGatewaysValidator = void 0;
const express_validator_1 = require("express-validator");
exports.listGatewaysValidator = [
    (0, express_validator_1.query)('q').optional().isString().trim().isLength({ max: 100 }),
    (0, express_validator_1.query)('status').optional().isIn(['online', 'offline', 'maintenance', 'degraded']),
    (0, express_validator_1.query)('provider').optional().isString().trim(),
    (0, express_validator_1.query)('merchant').optional().isString().trim(),
    (0, express_validator_1.query)('currency').optional().isString().trim(),
    (0, express_validator_1.query)('environment').optional().isIn(['production', 'sandbox']),
    (0, express_validator_1.query)('health').optional().isIn(['online', 'offline', 'maintenance', 'degraded']),
    (0, express_validator_1.query)('sort').optional().isString(),
    (0, express_validator_1.query)('sortDir').optional().isIn(['asc', 'desc']),
    (0, express_validator_1.query)('page').optional().toInt().isInt({ min: 1 }),
    (0, express_validator_1.query)('pageSize').optional().toInt().isInt({ min: 1, max: 100 }),
];
exports.createGatewayValidator = [
    (0, express_validator_1.body)('name').isString().trim().notEmpty().withMessage('نام درگاه الزامی است.'),
    (0, express_validator_1.body)('displayName').isString().trim().notEmpty().withMessage('نام نمایشی الزامی است.'),
    (0, express_validator_1.body)('providerCode').isString().trim().notEmpty().withMessage('کد ارائه‌دهنده الزامی است.'),
    (0, express_validator_1.body)('provider').optional().isString().trim(),
    (0, express_validator_1.body)('type').optional().isIn(['psp', 'bank', 'aggregator', 'card', 'wallet']),
    (0, express_validator_1.body)('environment').optional().isIn(['production', 'sandbox']),
    (0, express_validator_1.body)('status').optional().isIn(['online', 'offline', 'maintenance', 'degraded']),
    (0, express_validator_1.body)('priority').optional().isInt({ min: 0 }),
    (0, express_validator_1.body)('weight').optional().isInt({ min: 0 }),
    (0, express_validator_1.body)('routingStrategy').optional().isIn(['priority', 'weighted', 'round_robin', 'least_response_time', 'least_loaded', 'failover']),
    (0, express_validator_1.body)('merchantAssignment').optional().isArray(),
    (0, express_validator_1.body)('supportedCurrencies').optional().isArray(),
    (0, express_validator_1.body)('supportedMethods').optional().isArray(),
    (0, express_validator_1.body)('settlementAccount').optional().isString().trim(),
    (0, express_validator_1.body)('merchantAccount').optional().isString().trim(),
    (0, express_validator_1.body)('apiEndpoint').optional().isString().trim(),
    (0, express_validator_1.body)('verifyEndpoint').optional().isString().trim(),
    (0, express_validator_1.body)('refundEndpoint').optional().isString().trim(),
    (0, express_validator_1.body)('timeout').optional().isInt({ min: 0 }),
    (0, express_validator_1.body)('settlementDelay').optional().isInt({ min: 0 }),
    (0, express_validator_1.body)('dailyLimit').optional().isNumeric(),
    (0, express_validator_1.body)('monthlyLimit').optional().isNumeric(),
    (0, express_validator_1.body)('maxTransaction').optional().isNumeric(),
    (0, express_validator_1.body)('minTransaction').optional().isNumeric(),
    (0, express_validator_1.body)('feeModel').optional().isIn(['flat', 'percent', 'percent_plus_flat', 'tiered']),
    (0, express_validator_1.body)('feePercentage').optional().isFloat({ min: 0, max: 100 }),
    (0, express_validator_1.body)('feeFixed').optional().isFloat({ min: 0 }),
    (0, express_validator_1.body)('notes').optional().isArray().withMessage('لیست یادداشت‌ها باید آرایه باشد.'),
];
exports.updateGatewayValidator = [
    (0, express_validator_1.param)('id').isString().notEmpty(),
    ...exports.createGatewayValidator.map((v) => v),
];
exports.statusPatchValidator = [
    (0, express_validator_1.param)('id').isString().notEmpty(),
    (0, express_validator_1.body)('status').isIn(['online', 'offline', 'maintenance', 'degraded']),
    (0, express_validator_1.body)('reason').optional().isString().trim(),
];
exports.notesValidators = {
    list: [(0, express_validator_1.param)('id').isString().notEmpty()],
    create: [(0, express_validator_1.param)('id').isString().notEmpty(), (0, express_validator_1.body)('title').isString().trim().notEmpty(), (0, express_validator_1.body)('content').isString().trim().notEmpty()],
    update: [(0, express_validator_1.param)('id').isString().notEmpty(), (0, express_validator_1.param)('noteId').isString().notEmpty(), (0, express_validator_1.body)('title').optional().isString().trim(), (0, express_validator_1.body)('content').optional().isString().trim()],
    remove: [(0, express_validator_1.param)('id').isString().notEmpty(), (0, express_validator_1.param)('noteId').isString().notEmpty()],
};
exports.terminalValidators = {
    list: [(0, express_validator_1.param)('id').isString().notEmpty()],
    create: [
        (0, express_validator_1.param)('id').isString().notEmpty(),
        (0, express_validator_1.body)('terminalId').optional().isString().trim(),
        (0, express_validator_1.body)('terminalName').optional().isString().trim(),
        (0, express_validator_1.body)('acceptorId').optional().isString().trim(),
        (0, express_validator_1.body)('merchantId').optional().isString().trim(),
        (0, express_validator_1.body)('bankTerminalCode').optional().isString().trim(),
        (0, express_validator_1.body)('psp').optional().isString().trim(),
        (0, express_validator_1.body)('status').optional().isIn(['active', 'inactive', 'suspended', 'pending']),
        (0, express_validator_1.body)('priority').optional().isInt({ min: 0 }),
        (0, express_validator_1.body)('weight').optional().isInt({ min: 0 }),
        (0, express_validator_1.body)('dailyLimit').optional().isNumeric(),
        (0, express_validator_1.body)('credentials').optional().isObject(),
        (0, express_validator_1.body)('config').optional().isObject(),
    ],
    update: [(0, express_validator_1.param)('id').isString().notEmpty(), (0, express_validator_1.param)('terminalId').isString().notEmpty()],
    remove: [(0, express_validator_1.param)('id').isString().notEmpty(), (0, express_validator_1.param)('terminalId').isString().notEmpty()],
};
exports.operationsValidators = {
    catalog: [(0, express_validator_1.param)('id').isString().notEmpty()],
    execute: [
        (0, express_validator_1.param)('id').isString().notEmpty(),
        (0, express_validator_1.param)('operation').isString().notEmpty(),
        (0, express_validator_1.body)('terminalId').optional().isString().trim(),
        (0, express_validator_1.body)('terminal_id').optional().isString().trim(),
        (0, express_validator_1.body)('amount').optional().isNumeric(),
        (0, express_validator_1.body)('orderId').optional().isString().trim(),
        (0, express_validator_1.body)('authority').optional().isString().trim(),
        (0, express_validator_1.body)('referenceNumber').optional().isString().trim(),
        (0, express_validator_1.body)('transactionId').optional().isString().trim(),
        (0, express_validator_1.body)('description').optional().isString().trim(),
        (0, express_validator_1.body)('callbackUrl').optional().isString().trim(),
        (0, express_validator_1.body)('timeout').optional().isInt({ min: 0 }),
        (0, express_validator_1.body)('advancedPayload').optional(),
    ],
    history: [
        (0, express_validator_1.param)('id').isString().notEmpty(),
        (0, express_validator_1.query)('terminalId').optional().isString().trim(),
        (0, express_validator_1.query)('operation').optional().isString().trim(),
        (0, express_validator_1.query)('result').optional().isIn(['success', 'failed', 'warning']),
        (0, express_validator_1.query)('q').optional().isString().trim(),
        (0, express_validator_1.query)('page').optional().toInt().isInt({ min: 1 }),
        (0, express_validator_1.query)('pageSize').optional().toInt().isInt({ min: 1, max: 100 }),
    ],
    health: [(0, express_validator_1.param)('id').isString().notEmpty()],
    logs: [(0, express_validator_1.param)('id').isString().notEmpty()],
};
exports.routingValidators = {
    list: [],
    create: [
        (0, express_validator_1.body)('name').isString().trim().notEmpty(),
        (0, express_validator_1.body)('strategy').optional().isIn(['priority', 'weighted', 'round_robin', 'least_response_time', 'least_loaded', 'failover']),
        (0, express_validator_1.body)('enabled').optional().isBoolean(),
        (0, express_validator_1.body)('priority').optional().isInt({ min: 0 }),
        (0, express_validator_1.body)('gatewayIds').optional().isArray(),
        (0, express_validator_1.body)('backupGatewayId').optional().isString().trim(),
        (0, express_validator_1.body)('conditions').optional().isArray(),
    ],
    update: [(0, express_validator_1.param)('ruleId').isString().notEmpty()],
    remove: [(0, express_validator_1.param)('ruleId').isString().notEmpty()],
};
exports.settlementValidators = {
    get: [(0, express_validator_1.param)('id').isString().notEmpty()],
    update: [(0, express_validator_1.param)('id').isString().notEmpty(), (0, express_validator_1.body)('settlementAccount').optional().isString().trim(), (0, express_validator_1.body)('merchantAccount').optional().isString().trim(), (0, express_validator_1.body)('settlementDelay').optional().isInt({ min: 0 }), (0, express_validator_1.body)('feeModel').optional().isIn(['flat', 'percent', 'percent_plus_flat', 'tiered']), (0, express_validator_1.body)('currency').optional().isString().trim()],
};
