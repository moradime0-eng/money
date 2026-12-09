"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resetPasswordValidator = exports.forgotPasswordValidator = exports.changePasswordValidator = exports.loginValidator = void 0;
const express_validator_1 = require("express-validator");
const password_policy_1 = require("../security/password-policy");
exports.loginValidator = [
    (0, express_validator_1.body)('identifier').isString().trim().isLength({ min: 3 }).withMessage('شناسه ورود معتبر نیست.'),
    (0, express_validator_1.body)('password').isString().notEmpty().withMessage('رمز عبور الزامی است.'),
    (0, express_validator_1.body)('totpCode').optional().isString().isLength({ min: 6, max: 8 }).withMessage('کد امنیتی معتبر نیست.'),
];
exports.changePasswordValidator = [
    (0, express_validator_1.body)('currentPassword').isString().notEmpty().withMessage('رمز عبور فعلی الزامی است.'),
    (0, express_validator_1.body)('newPassword').custom(password_policy_1.validatePasswordPolicy).withMessage(password_policy_1.passwordPolicyMessage),
];
exports.forgotPasswordValidator = [
    (0, express_validator_1.body)('identifier').isString().trim().isLength({ min: 3 }).withMessage('شناسه کاربری معتبر نیست.'),
];
exports.resetPasswordValidator = [
    (0, express_validator_1.body)('identifier').isString().trim().isLength({ min: 3 }).withMessage('شناسه کاربری معتبر نیست.'),
    (0, express_validator_1.body)('token').isString().isLength({ min: 32 }).withMessage('توکن بازیابی معتبر نیست.'),
    (0, express_validator_1.body)('newPassword').custom(password_policy_1.validatePasswordPolicy).withMessage(password_policy_1.passwordPolicyMessage),
];
