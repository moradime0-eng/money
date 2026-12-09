"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initialSetupValidator = void 0;
const express_validator_1 = require("express-validator");
const password_policy_1 = require("../security/password-policy");
exports.initialSetupValidator = [
    (0, express_validator_1.body)('fullName').isString().trim().isLength({ min: 3, max: 120 }).withMessage('نام کامل معتبر نیست.'),
    (0, express_validator_1.body)('email').isEmail().normalizeEmail().withMessage('ایمیل معتبر نیست.'),
    (0, express_validator_1.body)('mobile').isString().trim().isLength({ min: 8, max: 20 }).withMessage('شماره موبایل معتبر نیست.'),
    (0, express_validator_1.body)('username').isString().trim().isLength({ min: 3, max: 50 }).matches(/^[a-zA-Z0-9_.-]+$/).withMessage('نام کاربری معتبر نیست.'),
    (0, express_validator_1.body)('password').custom(password_policy_1.validatePasswordPolicy).withMessage(password_policy_1.passwordPolicyMessage),
    (0, express_validator_1.body)('passwordConfirmation').isString().notEmpty().withMessage('تکرار رمز عبور الزامی است.'),
];
