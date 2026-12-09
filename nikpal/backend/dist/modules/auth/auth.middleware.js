"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.authGuard = authGuard;
exports.roleGuard = roleGuard;
exports.permissionGuard = permissionGuard;
exports.sessionGuard = sessionGuard;
exports.merchantGuard = merchantGuard;
const api_response_1 = require("../../shared/api-response");
const user_model_1 = require("../users/user.model");
const token_service_1 = require("./token.service");
const logger_1 = require("../../platform/logging/logger");
require("../permissions/permission.model"); // ensure Permission model is registered for populate
async function authGuard(req, res, next) {
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) {
        logger_1.securityLog.warn('Missing Authorization header');
        (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        return;
    }
    try {
        const payload = token_service_1.tokenService.verifyAccessToken(token);
        const user = await user_model_1.UserModel.findById(payload.sub).populate({ path: 'role', populate: { path: 'permissions' } });
        if (!user) {
            logger_1.securityLog.warn('User not found for valid token', { sub: payload.sub });
            (0, api_response_1.sendError)(res, 401, 'نشست معتبر نیست.');
            return;
        }
        if (user.status !== 'active') {
            logger_1.securityLog.warn('Inactive user attempted access', { userId: user.id, status: user.status });
            (0, api_response_1.sendError)(res, 401, 'نشست معتبر نیست.');
            return;
        }
        const populatedRole = user.role;
        req.user = {
            id: user.id,
            role: populatedRole.key || user.role.toString(),
            merchantId: user.merchantId,
            permissions: populatedRole.permissions?.map((permission) => permission.key).filter((key) => Boolean(key)) ?? [],
        };
        next();
    }
    catch (err) {
        logger_1.securityLog.warn('Token verification or user lookup failed', { error: err.message });
        (0, api_response_1.sendError)(res, 401, 'نشست معتبر نیست.');
    }
}
function roleGuard(_roles) {
    return (req, res, next) => {
        if (!req.user) {
            (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
            return;
        }
        if (_roles.length === 0 || _roles.includes(req.user.role)) {
            next();
            return;
        }
        (0, api_response_1.sendError)(res, 403, 'دسترسی غیرمجاز.');
    };
}
function permissionGuard(_permissions) {
    return (req, res, next) => {
        if (!req.user) {
            (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
            return;
        }
        if (req.user.role === 'super_admin' || req.user.permissions.includes('*')) {
            next();
            return;
        }
        const hasPermission = _permissions.length === 0 || _permissions.some((p) => req.user.permissions.includes(p));
        if (hasPermission) {
            next();
            return;
        }
        (0, api_response_1.sendError)(res, 403, 'دسترسی غیرمجاز.');
    };
}
function sessionGuard(_req, _res, next) {
    next();
}
function merchantGuard(req, res, next) {
    if (!req.user) {
        (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        return;
    }
    if (!req.user.merchantId) {
        (0, api_response_1.sendError)(res, 403, 'این حساب به پذیرنده‌ای مرتبط نیست.');
        return;
    }
    next();
}
