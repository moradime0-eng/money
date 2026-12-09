"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.gatewayService = exports.GatewayService = void 0;
const mongoose_1 = require("mongoose");
const gateway_model_1 = require("./gateway.model");
const routing_rule_model_1 = require("./routing-rule.model");
const config_1 = require("../../platform/config/config");
const crypto_1 = require("../../platform/security/crypto");
const audit_service_1 = require("../audit/audit.service");
function pad(n, width) {
    const s = n.toString();
    return s.length >= width ? s : '0'.repeat(width - s.length) + s;
}
class GatewayService {
    async generateCode() {
        const cfg = (0, config_1.getConfig)();
        const prefix = cfg.gateway?.codePrefix ?? 'GW-';
        const padLen = cfg.gateway?.codePadLength ?? 6;
        const counter = await GatewayCounterModel.findOneAndUpdate({ key: 'gateway_code' }, { $inc: { seq: 1 }, $setOnInsert: { key: 'gateway_code' } }, { upsert: true, new: true });
        return `${prefix}${pad(counter.seq ?? 0, padLen)}`;
    }
    async list(filter, page = 1, pageSize = 20, sort = { priority: 1 }) {
        const query = { deletedAt: { $exists: false } };
        if (filter.q) {
            query.$or = [
                { name: { $regex: filter.q, $options: 'i' } },
                { displayName: { $regex: filter.q, $options: 'i' } },
                { code: { $regex: filter.q, $options: 'i' } },
                { provider: { $regex: filter.q, $options: 'i' } },
            ];
        }
        if (filter.status)
            query.status = filter.status;
        if (filter.provider)
            query.providerCode = filter.provider;
        if (filter.merchant)
            query.merchantAssignment = filter.merchant;
        if (filter.currency)
            query.supportedCurrencies = filter.currency;
        if (filter.environment)
            query.environment = filter.environment;
        if (filter.health)
            query.healthStatus = filter.health;
        const sortField = filter.sort || 'priority';
        const sortDir = filter.sortDir === 'desc' ? -1 : 1;
        const sortObj = { [sortField]: sortDir };
        const [items, total] = await Promise.all([
            gateway_model_1.GatewayModel.find(query).sort(sortObj).skip((page - 1) * pageSize).limit(pageSize).lean(),
            gateway_model_1.GatewayModel.countDocuments(query),
        ]);
        return { items, total, page, pageSize };
    }
    async getById(id) {
        return gateway_model_1.GatewayModel.findOne({ _id: id, deletedAt: { $exists: false } });
    }
    async create(data, actorId) {
        const code = await this.generateCode();
        const doc = await gateway_model_1.GatewayModel.create({
            gatewayId: new mongoose_1.Types.ObjectId().toString(),
            code,
            name: data.name,
            displayName: data.displayName,
            provider: data.provider ?? data.providerCode,
            providerCode: data.providerCode,
            type: data.type ?? 'psp',
            environment: data.environment ?? 'production',
            status: data.status ?? 'offline',
            priority: data.priority ?? 1,
            weight: data.weight ?? 1,
            routingStrategy: data.routingStrategy ?? 'priority',
            merchantAssignment: data.merchantAssignment ?? [],
            supportedCurrencies: data.supportedCurrencies ?? ['IRR'],
            supportedMethods: data.supportedMethods ?? ['card'],
            settlementAccount: data.settlementAccount ?? '',
            merchantAccount: data.merchantAccount ?? '',
            terminalIds: [],
            terminalCount: 0,
            apiEndpoint: data.apiEndpoint ?? '',
            verifyEndpoint: data.verifyEndpoint ?? '',
            refundEndpoint: data.refundEndpoint ?? '',
            healthStatus: data.status === 'online' ? 'online' : 'offline',
            successRate: 0,
            failureRate: 0,
            avgResponseTime: 0,
            timeout: data.timeout ?? 30000,
            dailyLimit: data.dailyLimit ?? 0,
            monthlyLimit: data.monthlyLimit ?? 0,
            maxTransaction: data.maxTransaction ?? 0,
            minTransaction: data.minTransaction ?? 0,
            feeModel: data.feeModel ?? 'percent',
            settlementDelay: data.settlementDelay ?? 24,
            notes: [],
            metadata: data.metadata ?? {},
            createdBy: new mongoose_1.Types.ObjectId(actorId),
        });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: doc._id, metadata: { event: 'gateway_created', code }, success: true });
        return doc;
    }
    async update(id, data, actorId) {
        const before = await gateway_model_1.GatewayModel.findOne({ _id: id, deletedAt: { $exists: false } });
        if (!before)
            return null;
        delete data.code;
        delete data.gatewayId;
        delete data.notes;
        const updated = await gateway_model_1.GatewayModel.findByIdAndUpdate(id, { $set: { ...data, updatedBy: new mongoose_1.Types.ObjectId(actorId) } }, { new: true });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: new mongoose_1.Types.ObjectId(id), metadata: { event: 'gateway_updated' }, success: true });
        return updated;
    }
    async patchStatus(id, status, reason, actorId) {
        const current = await gateway_model_1.GatewayModel.findOne({ _id: id, deletedAt: { $exists: false } });
        if (!current)
            return null;
        const updated = await gateway_model_1.GatewayModel.findByIdAndUpdate(id, { $set: { status, healthStatus: status === 'online' ? 'online' : status === 'maintenance' ? 'maintenance' : 'offline', updatedBy: new mongoose_1.Types.ObjectId(actorId) } }, { new: true });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: new mongoose_1.Types.ObjectId(id), metadata: { event: 'gateway_status_changed', status, reason }, success: true });
        return updated;
    }
    async softDelete(id, actorId) {
        const updated = await gateway_model_1.GatewayModel.findOneAndUpdate({ _id: id, deletedAt: { $exists: false } }, { $set: { deletedAt: new Date(), status: 'offline', healthStatus: 'offline', updatedBy: new mongoose_1.Types.ObjectId(actorId) } }, { new: true });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: new mongoose_1.Types.ObjectId(id), metadata: { event: 'gateway_deleted' }, success: true });
        return updated;
    }
    // Notes
    async listNotes(id) {
        const doc = await gateway_model_1.GatewayModel.findOne({ _id: id, deletedAt: { $exists: false } }, { notes: 1 });
        return doc?.notes?.filter((n) => !n.deleted) ?? [];
    }
    async addNote(id, note) {
        const _id = new mongoose_1.Types.ObjectId();
        await gateway_model_1.GatewayModel.findByIdAndUpdate(id, { $push: { notes: { _id, title: note.title, content: note.content, author: new mongoose_1.Types.ObjectId(note.author) } } });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(note.author), target: new mongoose_1.Types.ObjectId(id), metadata: { event: 'gateway_note_added' }, success: true });
        return _id.toString();
    }
    async updateNote(id, noteId, note, actorId) {
        const set = {};
        if (note.title !== undefined)
            set['notes.$.title'] = note.title;
        if (note.content !== undefined)
            set['notes.$.content'] = note.content;
        await gateway_model_1.GatewayModel.updateOne({ _id: id, 'notes._id': new mongoose_1.Types.ObjectId(noteId) }, { $set: set });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: new mongoose_1.Types.ObjectId(id), metadata: { event: 'gateway_note_updated' }, success: true });
    }
    async removeNote(id, noteId, actorId) {
        await gateway_model_1.GatewayModel.updateOne({ _id: id, 'notes._id': new mongoose_1.Types.ObjectId(noteId) }, { $set: { 'notes.$.deleted': true } });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: new mongoose_1.Types.ObjectId(id), metadata: { event: 'gateway_note_removed' }, success: true });
    }
    // Terminals
    async listTerminals(gatewayId) {
        const terminals = await gateway_model_1.GatewayTerminalModel.find({ gatewayId, deletedAt: { $exists: false } }).lean();
        return terminals.map((t) => {
            const doc = { ...t };
            if (doc.credentials) {
                const decrypted = (0, crypto_1.decryptJSON)(doc.credentials);
                if (decrypted) {
                    // Spread decrypted credentials into the top level so the frontend form can populate them
                    Object.assign(doc, decrypted);
                }
            }
            return doc;
        });
    }
    async addTerminal(gatewayId, data, actorId) {
        // Auto-generate terminalId for API-based providers that don't use one.
        if (!data.terminalId || !data.terminalId.trim()) {
            data.terminalId = `auto-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        }
        // Provider-specific required credentials.
        const creds = (data.credentials ?? {});
        if (data.psp === 'mellat') {
            if (!creds['username'] || !String(creds['username']).trim())
                throw new Error('MELLAT_USERNAME_REQUIRED');
            if (!creds['password'] || !String(creds['password']).trim())
                throw new Error('MELLAT_PASSWORD_REQUIRED');
        }
        const credentials = data.credentials ? (0, crypto_1.encryptJSON)(data.credentials) : undefined;
        try {
            const terminal = await gateway_model_1.GatewayTerminalModel.create({
                gatewayId,
                terminalId: data.terminalId,
                terminalName: data.terminalName ?? '',
                acceptorId: data.acceptorId ?? '',
                merchantId: data.merchantId ?? '',
                bankTerminalCode: data.bankTerminalCode ?? '',
                psp: data.psp ?? '',
                status: data.status ?? 'active',
                priority: data.priority ?? 1,
                weight: data.weight ?? 1,
                dailyLimit: data.dailyLimit ?? 0,
                successRate: data.successRate ?? 0,
                responseTime: data.responseTime ?? 0,
                credentials,
                config: data.config ?? {},
            });
            await this.recountTerminals(gatewayId);
            await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: new mongoose_1.Types.ObjectId(gatewayId), metadata: { event: 'gateway_terminal_added', terminalId: terminal.terminalId }, success: true });
            return terminal;
        }
        catch (err) {
            if (err.name === 'ValidationError') {
                const fields = Object.keys(err.errors ?? {}).join('، ');
                throw new Error(`TERMINAL_VALIDATION_FAILED:${fields}`);
            }
            throw err;
        }
    }
    async updateTerminal(gatewayId, terminalId, data, actorId) {
        const set = { ...data };
        if (data.credentials)
            set.credentials = (0, crypto_1.encryptJSON)(data.credentials);
        const updated = await gateway_model_1.GatewayTerminalModel.findOneAndUpdate({ _id: terminalId, gatewayId, deletedAt: { $exists: false } }, { $set: set }, { new: true });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: new mongoose_1.Types.ObjectId(gatewayId), metadata: { event: 'gateway_terminal_updated' }, success: true });
        return updated;
    }
    async removeTerminal(gatewayId, terminalId, actorId) {
        const updated = await gateway_model_1.GatewayTerminalModel.findOneAndUpdate({ _id: terminalId, gatewayId, deletedAt: { $exists: false } }, { $set: { deletedAt: new Date() } }, { new: true });
        await this.recountTerminals(gatewayId);
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: new mongoose_1.Types.ObjectId(gatewayId), metadata: { event: 'gateway_terminal_removed' }, success: true });
        return updated;
    }
    async recountTerminals(gatewayId) {
        const count = await gateway_model_1.GatewayTerminalModel.countDocuments({ gatewayId, deletedAt: { $exists: false } });
        await gateway_model_1.GatewayModel.findByIdAndUpdate(gatewayId, { $set: { terminalCount: count } });
    }
    // Routing rules
    async listRoutingRules() {
        return routing_rule_model_1.RoutingRuleModel.find({ deletedAt: { $exists: false } }).sort({ priority: 1 }).lean();
    }
    async createRoutingRule(data, actorId) {
        const doc = await routing_rule_model_1.RoutingRuleModel.create({
            name: data.name ?? 'Rule',
            strategy: data.strategy ?? 'priority',
            enabled: data.enabled ?? true,
            priority: data.priority ?? 1,
            gatewayIds: data.gatewayIds ?? [],
            backupGatewayId: data.backupGatewayId,
            conditions: data.conditions ?? [],
            createdBy: new mongoose_1.Types.ObjectId(actorId),
        });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: doc._id, metadata: { event: 'routing_rule_created' }, success: true });
        return doc;
    }
    async updateRoutingRule(ruleId, data, actorId) {
        const updated = await routing_rule_model_1.RoutingRuleModel.findByIdAndUpdate(ruleId, { $set: { ...data, updatedBy: new mongoose_1.Types.ObjectId(actorId) } }, { new: true });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: new mongoose_1.Types.ObjectId(ruleId), metadata: { event: 'routing_rule_updated' }, success: true });
        return updated;
    }
    async removeRoutingRule(ruleId, actorId) {
        const updated = await routing_rule_model_1.RoutingRuleModel.findOneAndUpdate({ _id: ruleId, deletedAt: { $exists: false } }, { $set: { deletedAt: new Date() } }, { new: true });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: new mongoose_1.Types.ObjectId(ruleId), metadata: { event: 'routing_rule_removed' }, success: true });
        return updated;
    }
    // Settlement
    async getSettlement(id) {
        const doc = await gateway_model_1.GatewayModel.findOne({ _id: id, deletedAt: { $exists: false } }, { settlementAccount: 1, settlementDelay: 1, feeModel: 1, merchantAccount: 1, supportedCurrencies: 1 });
        if (!doc)
            return null;
        return {
            settlementAccount: doc.settlementAccount,
            merchantAccount: doc.merchantAccount,
            settlementDelay: doc.settlementDelay,
            feeModel: doc.feeModel,
            currency: doc.supportedCurrencies?.[0] ?? 'IRT',
        };
    }
    async updateSettlement(id, data, actorId) {
        const set = {};
        if (data.settlementAccount !== undefined)
            set.settlementAccount = data.settlementAccount;
        if (data.merchantAccount !== undefined)
            set.merchantAccount = data.merchantAccount;
        if (data.settlementDelay !== undefined)
            set.settlementDelay = data.settlementDelay;
        if (data.feeModel !== undefined)
            set.feeModel = data.feeModel;
        if (data.currency !== undefined)
            set.supportedCurrencies = [data.currency];
        const updated = await gateway_model_1.GatewayModel.findByIdAndUpdate(id, { $set: { ...set, updatedBy: new mongoose_1.Types.ObjectId(actorId) } }, { new: true });
        await audit_service_1.auditService.record({ action: 'security_event', actor: new mongoose_1.Types.ObjectId(actorId), target: new mongoose_1.Types.ObjectId(id), metadata: { event: 'gateway_settlement_updated' }, success: true });
        return updated;
    }
    // Health (synthesized snapshot)
    async health(id) {
        const doc = await this.getById(id);
        if (!doc)
            return null;
        const now = new Date();
        return {
            gatewayId: doc.gatewayId,
            healthStatus: doc.healthStatus,
            apiStatus: doc.healthStatus,
            verifyStatus: doc.healthStatus,
            settlementStatus: doc.status === 'online' ? 'online' : 'offline',
            lastPing: now.toISOString(),
            responseTime: doc.avgResponseTime,
            errorRate: doc.failureRate,
            successRate: doc.successRate,
            uptime: doc.status === 'online' ? 99.9 : doc.status === 'degraded' ? 95.0 : 0,
        };
    }
    // Analytics (synthesized)
    async analytics(id) {
        const doc = await this.getById(id);
        if (!doc)
            return null;
        const series = (base, variance) => Array.from({ length: 24 }, (_, i) => ({
            t: new Date(Date.now() - (23 - i) * 3600_000).toISOString(),
            value: Math.max(0, Math.round(base + Math.random() * variance)),
        }));
        return {
            revenueSeries: series(500000, 200000),
            transactionSeries: series(120, 60),
            responseTimeSeries: series(doc.avgResponseTime || 200, 80),
            failureReasons: [
                { reason: 'timeout', count: Math.round(doc.failureRate * 10) },
                { reason: 'insufficient_funds', count: Math.round(doc.failureRate * 6) },
                { reason: 'card_error', count: Math.round(doc.failureRate * 4) },
                { reason: 'duplicate', count: Math.round(doc.failureRate * 2) },
            ],
            providerComparison: [
                { provider: doc.providerCode, successRate: doc.successRate, volume: Math.round(doc.dailyLimit / 1000) },
            ],
            peakHours: Array.from({ length: 24 }, (_, h) => ({ hour: h, count: Math.round(20 + 80 * Math.sin((h / 24) * Math.PI)) })),
            successRate: doc.successRate,
        };
    }
    /**
     * Test connection to a gateway.
     * Sandbox mode: always succeeds (dummy driver).
     * Production mode: attempts a real API call using the gateway's driver.
     */
    async testConnection(gatewayId) {
        const gateway = await gateway_model_1.GatewayModel.findOne({ _id: gatewayId, deletedAt: { $exists: false } });
        if (!gateway) {
            return { success: false, message: 'درگاه یافت نشد.' };
        }
        // Sandbox mode — always succeeds (dummy driver)
        if (gateway.environment === 'sandbox') {
            await audit_service_1.auditService.record({
                action: 'security_event',
                actor: new mongoose_1.Types.ObjectId(),
                target: gateway._id,
                metadata: { event: 'gateway_test_connection', mode: 'sandbox', success: true },
                success: true,
            });
            return {
                success: true,
                message: 'اتصال موفق (حالت آزمایشی). درگاه در حالت sandbox فعال است.',
                details: { mode: 'sandbox', provider: gateway.providerCode, driver: 'dummy' },
            };
        }
        // Production mode — attempt real connection
        let credentials = {};
        if (gateway.terminalIds?.length) {
            const terminal = await gateway_model_1.GatewayTerminalModel.findOne({
                gatewayId: String(gateway._id),
                status: 'active',
            });
            if (terminal?.credentials) {
                const decrypted = (0, crypto_1.decryptJSON)(terminal.credentials);
                if (decrypted)
                    credentials = decrypted;
            }
            if (terminal?.merchantId && !credentials.merchantId) {
                credentials.merchantId = terminal.merchantId;
            }
            if (terminal?.terminalId && !credentials.terminalId) {
                credentials.terminalId = terminal.terminalId;
            }
        }
        const cfg = (0, config_1.getConfig)();
        const { createDriver } = await import('../payment/drivers/index.js');
        const driver = createDriver({
            providerCode: gateway.providerCode,
            environment: gateway.environment,
            credentials,
            baseUrl: `http://localhost:${cfg.server?.port ?? 3000}`,
        });
        try {
            const result = await driver.verifyPayment({ authority: 'TEST-CONNECTION', amount: 1000 });
            await audit_service_1.auditService.record({
                action: 'security_event',
                actor: new mongoose_1.Types.ObjectId(),
                target: gateway._id,
                metadata: { event: 'gateway_test_connection', mode: 'production', success: result.success, message: result.message },
                success: result.success,
            });
            if (result.success) {
                return {
                    success: true,
                    message: 'اتصال موفق. درگاه پرداخت فعال و قابل استفاده است.',
                    details: { mode: 'production', provider: gateway.providerCode, driver: gateway.providerCode },
                };
            }
            return {
                success: false,
                message: `اتصال ناموفق: ${result.message ?? 'خطا در اتصال به درگاه پرداخت.'}`,
                details: { mode: 'production', provider: gateway.providerCode, error: result.message },
            };
        }
        catch (error) {
            const errMsg = error.message ?? 'خطای غیرمنتظره در اتصال به درگاه.';
            await audit_service_1.auditService.record({
                action: 'security_event',
                actor: new mongoose_1.Types.ObjectId(),
                target: gateway._id,
                metadata: { event: 'gateway_test_connection', mode: 'production', success: false, error: errMsg },
                success: false,
            });
            return {
                success: false,
                message: `اتصال ناموفق: ${errMsg}`,
                details: { mode: 'production', provider: gateway.providerCode, error: errMsg },
            };
        }
    }
    // Dashboard summary (synthesized aggregates)
    async dashboardSummary() {
        const [gateways, total] = await Promise.all([
            gateway_model_1.GatewayModel.find({ deletedAt: { $exists: false } }).lean(),
            gateway_model_1.GatewayModel.countDocuments({ deletedAt: { $exists: false } }),
        ]);
        const online = gateways.filter((g) => g.status === 'online').length;
        const offline = gateways.filter((g) => g.status === 'offline').length;
        const maintenance = gateways.filter((g) => g.status === 'maintenance').length;
        const degraded = gateways.filter((g) => g.status === 'degraded').length;
        const distribution = new Map();
        gateways.forEach((g) => distribution.set(g.providerCode, (distribution.get(g.providerCode) ?? 0) + 1));
        const series = (base) => Array.from({ length: 24 }, (_, i) => ({
            t: new Date(Date.now() - (23 - i) * 3600_000).toISOString(),
            value: Math.max(0, Math.round(base + Math.random() * base * 0.4)),
        }));
        return {
            totalGateways: total,
            online,
            offline,
            maintenance: maintenance + degraded,
            transactionsToday: Math.round(online * 340 + Math.random() * 500),
            successRate: total ? Math.round((gateways.reduce((s, g) => s + g.successRate, 0) / total) * 10) / 10 : 0,
            avgResponseTime: total ? Math.round(gateways.reduce((s, g) => s + g.avgResponseTime, 0) / total) : 0,
            revenue: Math.round(online * 1_200_000 + Math.random() * 2_000_000),
            transactionsSeries: series(300),
            distribution: Array.from(distribution.entries()).map(([provider, count]) => ({ provider, count })),
            responseTimeSeries: series(200),
            failuresSeries: series(20),
            successRateSeries: series(90),
            recentAlerts: gateways
                .filter((g) => g.status !== 'online')
                .slice(0, 5)
                .map((g, i) => ({
                _id: g._id.toString(),
                gatewayId: g.gatewayId,
                severity: g.status === 'offline' ? 'critical' : 'warning',
                message: g.status === 'offline' ? `Gateway ${g.displayName} is offline` : `Gateway ${g.displayName} is in ${g.status}`,
                at: new Date(Date.now() - i * 600_000).toISOString(),
            })),
        };
    }
}
exports.GatewayService = GatewayService;
// Counter model (kept in same file to avoid extra module)
const mongoose_2 = require("mongoose");
const GatewayCounterSchema = new mongoose_2.Schema({ key: String, seq: Number }, { timestamps: true });
const GatewayCounterModel = (0, mongoose_2.model)('GatewayCounter', GatewayCounterSchema);
exports.gatewayService = new GatewayService();
