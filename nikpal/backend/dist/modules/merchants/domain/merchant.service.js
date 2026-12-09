"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MerchantDomainService = void 0;
const mongoose_1 = require("mongoose");
const config_1 = require("../../../platform/config/config");
const event_bus_1 = require("../../../platform/events/event-bus");
const merchant_entity_1 = require("./merchant.entity");
function pad(n, width) { const s = n.toString(); return s.length >= width ? s : '0'.repeat(width - s.length) + s; }
class MerchantDomainService {
    repo;
    constructor(repo) {
        this.repo = repo;
    }
    async generateMerchantCode() {
        const cfg = (0, config_1.getConfig)();
        // Sequential using a counter collection would be ideal; as a placeholder use time-based unique fallback with prefix
        // This method will be validated by tests for format
        const base = `${cfg.merchant.codePrefix}${pad(Date.now() % 100_000_000, cfg.merchant.codePadLength)}`;
        // ensure uniqueness via repository exists check
        let attempt = 0;
        let code = base;
        while (await this.repo.exists({ merchantCode: code })) {
            attempt += 1;
            code = `${cfg.merchant.codePrefix}${pad((Date.now() + attempt) % 100_000_000, cfg.merchant.codePadLength)}`;
        }
        return code;
    }
    async create(input) {
        if (!input.businessName?.trim())
            throw new merchant_entity_1.BusinessRuleViolation('Business name is required');
        const cfg = (0, config_1.getConfig)();
        if (!cfg.merchant.allowDuplicateEmail && input.email) {
            const dupEmail = await this.repo.findByEmail(input.email);
            if (dupEmail)
                throw new merchant_entity_1.BusinessRuleViolation('Duplicate email');
        }
        if (input.nationalId) {
            const dupNational = await this.repo.findByNationalId(input.nationalId);
            if (dupNational)
                throw new merchant_entity_1.BusinessRuleViolation('Duplicate nationalId');
        }
        const code = await this.generateMerchantCode();
        const entity = merchant_entity_1.MerchantEntity.createNew(new mongoose_1.Types.ObjectId().toString(), {
            ...input,
            merchantCode: code,
            status: input.status ?? 'pending',
            riskLevel: input.riskLevel ?? 'low',
            createdAt: new Date(),
            isActive: false,
        });
        const saved = await this.repo.create(entity.snapshot());
        await event_bus_1.eventBus.emit('MerchantCreated', { merchantId: saved.id });
        return saved;
    }
    async update(id, changes) {
        const current = await this.repo.findById(id);
        if (!current)
            throw new merchant_entity_1.BusinessRuleViolation('Merchant not found');
        if (current.deletedAt)
            throw new merchant_entity_1.BusinessRuleViolation('Deleted merchants cannot be edited');
        const entity = merchant_entity_1.MerchantEntity.createNew(current.id, { ...current });
        if (changes.businessName !== undefined)
            entity.changeBusinessName(changes.businessName);
        // Apply other allowed field changes directly to the snapshot
        const snapshot = entity.snapshot();
        const allowedFields = [
            'legalName', 'ownerFullName', 'nationalId', 'registrationNumber', 'economicCode',
            'contactPerson', 'mobile', 'email', 'website', 'description', 'riskLevel', 'tags', 'metadata',
        ];
        for (const field of allowedFields) {
            if (changes[field] !== undefined)
                snapshot[field] = changes[field];
        }
        snapshot.updatedAt = new Date();
        const saved = await this.repo.update(id, snapshot);
        if (!saved)
            throw new merchant_entity_1.BusinessRuleViolation('Update failed');
        await event_bus_1.eventBus.emit('MerchantUpdated', { merchantId: id });
        return saved;
    }
    async changeStatus(id, next) {
        const current = await this.repo.findById(id);
        if (!current)
            throw new merchant_entity_1.BusinessRuleViolation('Merchant not found');
        const entity = merchant_entity_1.MerchantEntity.createNew(current.id, { ...current });
        switch (next) {
            case 'active':
                entity.activate();
                break;
            case 'suspended':
                entity.suspend();
                break;
            case 'archived':
                entity.archive();
                break;
            case 'rejected':
                entity.reject();
                break;
            case 'kyc_pending':
                entity.markKycPending();
                break;
            case 'pending':
                entity.setPending();
                break;
            default: throw new merchant_entity_1.BusinessRuleViolation('Invalid status');
        }
        const saved = await this.repo.update(id, entity.snapshot());
        if (!saved)
            throw new merchant_entity_1.BusinessRuleViolation('Status change failed');
        const eventMap = {
            pending: 'MerchantUpdated',
            kyc_pending: 'MerchantUpdated',
            active: 'MerchantActivated',
            suspended: 'MerchantSuspended',
            rejected: 'MerchantArchived',
            archived: 'MerchantArchived',
        };
        await event_bus_1.eventBus.emit(eventMap[next] || 'MerchantUpdated', { merchantId: id });
        return saved;
    }
    async softDelete(id) {
        const current = await this.repo.findById(id);
        if (!current)
            throw new merchant_entity_1.BusinessRuleViolation('Merchant not found');
        await this.repo.softDelete(id);
        await event_bus_1.eventBus.emit('MerchantDeleted', { merchantId: id });
    }
}
exports.MerchantDomainService = MerchantDomainService;
