"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.auditService = exports.AuditService = void 0;
const audit_log_model_1 = require("./audit-log.model");
class AuditService {
    async record(input) {
        await audit_log_model_1.AuditLogModel.create(input);
    }
    async query(filter) {
        const q = {};
        if (filter.target)
            q.target = filter.target;
        if (filter.action)
            q.action = filter.action;
        return audit_log_model_1.AuditLogModel.find(q).sort({ createdAt: -1 }).limit(filter.limit ?? 50).lean();
    }
}
exports.AuditService = AuditService;
exports.auditService = new AuditService();
