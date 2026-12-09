"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const merchant_service_1 = require("../domain/merchant.service");
class InMemoryRepo {
    data = new Map();
    async create(d) { const id = d.id || String(this.data.size + 1); const snap = { id, ...d, createdAt: new Date(), deletedAt: null }; this.data.set(id, snap); return snap; }
    async update(id, c) { const cur = this.data.get(id); if (!cur)
        return null; const next = { ...cur, ...c }; this.data.set(id, next); return next; }
    async findById(id) { return this.data.get(id) || null; }
    async findByCode(code) { return [...this.data.values()].find(d => d.merchantCode === code && !d.deletedAt) || null; }
    async findByEmail(email) { return [...this.data.values()].find(d => d.email === email && !d.deletedAt) || null; }
    async findByNationalId(nationalId) { return [...this.data.values()].find(d => d.nationalId === nationalId && !d.deletedAt) || null; }
    async list() { return { items: [...this.data.values()], total: this.data.size }; }
    async softDelete(id) { const cur = this.data.get(id); if (!cur)
        return false; cur.deletedAt = new Date(); this.data.set(id, cur); return true; }
    async restore(id) { const cur = this.data.get(id); if (!cur)
        return false; cur.deletedAt = null; this.data.set(id, cur); return true; }
    async exists(filter) { return [...this.data.values()].some(d => Object.entries(filter).every(([k, v]) => d[k] === v)); }
}
describe('Merchant domain', () => {
    it('generates merchant code with NKP- prefix and pad', async () => {
        const svc = new merchant_service_1.MerchantDomainService(new InMemoryRepo());
        const code = await svc.generateMerchantCode();
        expect(code.startsWith('NKP-')).toBe(true);
        expect(code.split('-')[1].length).toBeGreaterThanOrEqual(8);
    });
    it('enforces soft delete', async () => {
        const repo = new InMemoryRepo();
        const svc = new merchant_service_1.MerchantDomainService(repo);
        const m = await svc.create({
            businessName: 'شرکت توسعه نرم افزار پارس', legalName: 'پارس', ownerFullName: 'علی رضایی', nationalId: '0012345678', email: 'test@example.com', mobile: '09123456789', createdBy: 'u1', tags: []
        });
        await svc.softDelete(m.id);
        const found = await repo.findById(m.id);
        expect(found?.deletedAt).toBeTruthy();
    });
    it('rejects invalid status transitions (archived -> active)', async () => {
        const repo = new InMemoryRepo();
        const svc = new merchant_service_1.MerchantDomainService(repo);
        const m = await svc.create({ businessName: 'الف', legalName: 'الف', ownerFullName: 'ب', nationalId: '0012345678', email: 'a@a.com', mobile: '09111111111', createdBy: 'u1', tags: [] });
        await repo.update(m.id, { status: 'archived' });
        await expect(svc.changeStatus(m.id, 'active')).rejects.toThrow();
    });
});
