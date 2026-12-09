"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.bootstrapController = exports.BootstrapController = void 0;
const api_response_1 = require("../../shared/api-response");
const bootstrap_service_1 = require("./bootstrap.service");
function context(req) {
    return { ip: req.ip, userAgent: req.headers['user-agent'] };
}
class BootstrapController {
    async status(_req, res) {
        const initialized = await bootstrap_service_1.bootstrapService.isInitialized();
        return (0, api_response_1.sendSuccess)(res, 200, 'وضعیت راه‌اندازی دریافت شد.', { initialized, setupRequired: !initialized });
    }
    async create(req, res) {
        await bootstrap_service_1.bootstrapService.createInitialSuperAdmin({
            fullName: req.body.fullName,
            email: req.body.email,
            mobile: req.body.mobile,
            username: req.body.username,
            password: req.body.password,
            passwordConfirmation: req.body.passwordConfirmation,
            context: context(req),
        });
        return (0, api_response_1.sendSuccess)(res, 201, 'مدیر ارشد اولیه با موفقیت ایجاد شد.');
    }
}
exports.BootstrapController = BootstrapController;
exports.bootstrapController = new BootstrapController();
