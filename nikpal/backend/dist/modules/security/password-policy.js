"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.passwordPolicyMessage = void 0;
exports.validatePasswordPolicy = validatePasswordPolicy;
const policyRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).{10,}$/;
function validatePasswordPolicy(password) {
    return policyRegex.test(password);
}
exports.passwordPolicyMessage = 'رمز عبور باید حداقل ۱۰ کاراکتر و شامل حروف بزرگ، حروف کوچک، عدد و نویسه خاص باشد.';
