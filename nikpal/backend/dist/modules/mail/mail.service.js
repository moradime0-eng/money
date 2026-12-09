"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mailService = exports.MailService = void 0;
const logger_1 = require("../../platform/logging/logger");
class MailService {
    async send(message) {
        logger_1.appLog.info('Mail queued for future provider integration', { to: message.to, subject: message.subject });
    }
}
exports.MailService = MailService;
exports.mailService = new MailService();
