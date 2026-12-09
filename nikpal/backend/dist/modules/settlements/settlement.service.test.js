"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const settlement_service_1 = require("./settlement.service");
const transaction_model_1 = require("../payment/transaction.model");
const settlement_batch_model_1 = require("./settlement-batch.model");
const merchant_model_1 = require("../merchants/merchant.model");
// Mock all models inside factories (jest.mock is hoisted before variable declarations)
jest.mock('../merchants/merchant.model', () => ({
    MerchantModel: {
        find: jest.fn(),
    },
}));
jest.mock('../payment/transaction.model', () => {
    const original = jest.requireActual('../payment/transaction.model');
    const mockLean = jest.fn();
    const mockSort = jest.fn().mockReturnValue({ skip: jest.fn().mockReturnValue({ limit: jest.fn().mockReturnValue({ lean: mockLean }) }) });
    return {
        ...original,
        TransactionModel: {
            find: jest.fn().mockReturnValue({ lean: mockLean, sort: mockSort }),
            updateMany: jest.fn(),
            aggregate: jest.fn(),
        },
    };
});
jest.mock('./settlement-batch.model', () => {
    const original = jest.requireActual('./settlement-batch.model');
    const mockLean = jest.fn();
    return {
        ...original,
        SettlementBatchModel: {
            findOne: jest.fn().mockReturnValue({ lean: mockLean }),
            findById: jest.fn(),
            create: jest.fn(),
            find: jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ skip: jest.fn().mockReturnValue({ limit: jest.fn().mockReturnValue({ lean: mockLean }) }) }) }),
            countDocuments: jest.fn(),
        },
    };
});
jest.mock('../../platform/config/config', () => ({
    getConfig: () => ({
        settlement: { timezone: 'Asia/Tehran', enabled: true, hour: '23:30' },
    }),
}));
jest.mock('../../platform/logging/logger', () => ({
    appLog: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const mockFind = transaction_model_1.TransactionModel.find;
const mockMerchantFind = merchant_model_1.MerchantModel.find;
const mockUpdateMany = transaction_model_1.TransactionModel.updateMany;
const mockAggregate = transaction_model_1.TransactionModel.aggregate;
const mockBatchFindOne = settlement_batch_model_1.SettlementBatchModel.findOne;
const mockBatchFindById = settlement_batch_model_1.SettlementBatchModel.findById;
const mockBatchCreate = settlement_batch_model_1.SettlementBatchModel.create;
const mockBatchCountDocuments = settlement_batch_model_1.SettlementBatchModel.countDocuments;
// Shared mock helpers for chained queries
const mockTxLean = jest.fn();
const mockTxFindChain = { lean: mockTxLean, sort: jest.fn().mockReturnThis() };
const mockBatchOneLean = jest.fn();
const mockBatchOneChain = { lean: mockBatchOneLean };
const mockMerchantSelectLean = jest.fn();
const mockMerchantSelect = { lean: mockMerchantSelectLean };
const mockMerchantSelectChain = { select: jest.fn().mockReturnValue(mockMerchantSelect) };
beforeEach(() => {
    jest.clearAllMocks();
    mockFind.mockReturnValue(mockTxFindChain);
    mockBatchFindOne.mockReturnValue(mockBatchOneChain);
    mockMerchantFind.mockReturnValue(mockMerchantSelectChain);
});
describe('Settlement Service', () => {
    describe('runSettlementPreparation', () => {
        it('settles eligible historical transactions even when today already has a batch', async () => {
            mockBatchOneLean.mockResolvedValue({ _id: 'existing-batch' });
            mockTxLean.mockResolvedValue([
                { _id: 'aabbccdd1122334455667701', merchantId: 'm1', amount: 5000, status: 'SUCCESS' },
            ]);
            mockMerchantSelectLean.mockResolvedValue([{ merchantId: 'm1', businessName: 'Merchant A' }]);
            mockBatchCreate.mockImplementation((data) => Promise.resolve({ _id: 'batch-new', ...data }));
            mockUpdateMany.mockResolvedValue({ modifiedCount: 1 });
            const result = await (0, settlement_service_1.runSettlementPreparation)('2026-08-23');
            expect(result.skipped).toBe(false);
            expect(result.eligibleCount).toBe(1);
            expect(mockBatchCreate).toHaveBeenCalledTimes(1);
        });
        it('creates batches grouped by merchant for eligible transactions', async () => {
            mockBatchOneLean.mockResolvedValue(null);
            mockTxLean.mockResolvedValue([
                { _id: 'aabbccdd1122334455667701', merchantId: 'm1', amount: 5000, status: 'SUCCESS' },
                { _id: 'aabbccdd1122334455667702', merchantId: 'm1', amount: 3000, status: 'VERIFIED' },
                { _id: 'aabbccdd1122334455667703', merchantId: 'm2', amount: 7000, status: 'SUCCESS' },
            ]);
            mockMerchantSelectLean.mockResolvedValue([
                { merchantId: 'm1', businessName: 'Merchant A' },
                { merchantId: 'm2', businessName: 'Merchant B' },
            ]);
            mockBatchCreate.mockImplementation((data) => Promise.resolve({ _id: `batch-${data.merchantId}`, ...data }));
            mockUpdateMany.mockResolvedValue({ modifiedCount: 1 });
            const result = await (0, settlement_service_1.runSettlementPreparation)('2026-08-23');
            expect(result.skipped).toBe(false);
            expect(result.eligibleCount).toBe(3);
            expect(result.merchantCount).toBe(2);
            expect(result.batches).toHaveLength(2);
            // Verify merchant grouping
            const m1Batch = result.batches.find((b) => b.merchantId === 'm1');
            const m2Batch = result.batches.find((b) => b.merchantId === 'm2');
            expect(m1Batch.amount).toBe(8000);
            expect(m1Batch.transactionCount).toBe(2);
            expect(m2Batch.amount).toBe(7000);
            expect(m2Batch.transactionCount).toBe(1);
            // Verify 2 batches created (not 3)
            expect(mockBatchCreate).toHaveBeenCalledTimes(2);
        });
        it('returns zero counts when no eligible transactions exist', async () => {
            mockBatchOneLean.mockResolvedValue(null);
            mockTxLean.mockResolvedValue([]);
            const result = await (0, settlement_service_1.runSettlementPreparation)('2026-08-23');
            expect(result.skipped).toBe(false);
            expect(result.eligibleCount).toBe(0);
            expect(result.merchantCount).toBe(0);
            expect(result.batches).toHaveLength(0);
            expect(mockBatchCreate).not.toHaveBeenCalled();
        });
        it('does not include FAILED or PENDING transactions', async () => {
            mockBatchOneLean.mockResolvedValue(null);
            mockTxLean.mockResolvedValue([]);
            await (0, settlement_service_1.runSettlementPreparation)('2026-08-23');
            // Verify the query filters correctly
            expect(mockFind).toHaveBeenCalledWith({
                status: { $in: ['SUCCESS', 'VERIFIED'] },
                settlementStatus: 'UNSETTLED',
            });
        });
    });
    describe('confirmSettlement', () => {
        it('confirms a PREPARED batch', async () => {
            const mockBatch = {
                _id: 'batch1',
                status: 'PREPARED',
                merchantId: 'm1',
                businessDate: '2026-08-23',
                amount: 5000,
                referenceNumber: undefined,
                settledAt: undefined,
                save: jest.fn(),
            };
            mockBatchFindById.mockResolvedValue(mockBatch);
            mockUpdateMany.mockResolvedValue({});
            const result = await (0, settlement_service_1.confirmSettlement)('batch1', 'REF-123');
            expect(result.success).toBe(true);
            expect(mockBatch.status).toBe('SETTLED');
            expect(mockBatch.referenceNumber).toBe('REF-123');
            expect(mockBatch.settledAt).toBeInstanceOf(Date);
            expect(mockBatch.save).toHaveBeenCalled();
            expect(mockUpdateMany).toHaveBeenCalledWith({ settlementBatchId: 'batch1' }, { $set: { settlementStatus: 'SETTLED' } });
        });
        it('returns error for non-existent batch', async () => {
            mockBatchFindById.mockResolvedValue(null);
            const result = await (0, settlement_service_1.confirmSettlement)('nonexistent');
            expect(result.success).toBe(false);
            expect(result.message).toContain('یافت نشد');
        });
        it('returns error for already SETTLED batch', async () => {
            mockBatchFindById.mockResolvedValue({
                _id: 'batch1',
                status: 'SETTLED',
                save: jest.fn(),
            });
            const result = await (0, settlement_service_1.confirmSettlement)('batch1');
            expect(result.success).toBe(false);
        });
        it('records a mismatch for the actual settled amount', async () => {
            const mockBatch = {
                _id: 'batch1',
                status: 'PREPARED',
                merchantId: 'm1',
                amount: 5000,
                expectedAmount: 5000,
                reconciliationHistory: [],
                save: jest.fn(),
            };
            mockBatchFindById.mockResolvedValue(mockBatch);
            mockUpdateMany.mockResolvedValue({});
            await (0, settlement_service_1.confirmSettlement)('batch1', 'REF-456', 4800, '507f1f77bcf86cd799439011');
            expect(mockBatch.actualSettledAmount).toBe(4800);
            expect(mockBatch.discrepancyAmount).toBe(-200);
            expect(mockBatch.reconciliationStatus).toBe('PENDING_REVIEW');
            expect(mockBatch.settledBy.toString()).toBe('507f1f77bcf86cd799439011');
            expect(mockBatch.save).toHaveBeenCalled();
        });
    });
    describe('resolveReconciliation', () => {
        it('stores review data and marks a pending mismatch as resolved', async () => {
            const mockBatch = {
                _id: 'batch1',
                status: 'SETTLED',
                reconciliationStatus: 'PENDING_REVIEW',
                discrepancyAmount: -200,
                reconciliationHistory: [],
                save: jest.fn(),
            };
            mockBatchFindById.mockResolvedValue(mockBatch);
            const result = await (0, settlement_service_1.resolveReconciliation)('batch1', {
                mismatchReason: 'کارمزد بانکی',
                reviewerNotes: 'بررسی رسید بانکی انجام شد.',
                reviewResult: 'مغایرت ناشی از کارمزد است.',
            }, '507f1f77bcf86cd799439011');
            expect(result.success).toBe(true);
            expect(mockBatch.reconciliationStatus).toBe('RESOLVED');
            expect(mockBatch.reviewResult).toBe('مغایرت ناشی از کارمزد است.');
            expect(mockBatch.reviewedAt).toBeInstanceOf(Date);
            expect(mockBatch.reconciliationHistory).toHaveLength(1);
            expect(mockBatch.save).toHaveBeenCalled();
        });
    });
    describe('failSettlement', () => {
        it('fails a batch and returns transactions to UNSETTLED', async () => {
            const mockBatch = {
                _id: 'batch1',
                status: 'PREPARED',
                merchantId: 'm1',
                businessDate: '2026-08-23',
                failureReason: undefined,
                save: jest.fn(),
            };
            mockBatchFindById.mockResolvedValue(mockBatch);
            mockUpdateMany.mockResolvedValue({});
            const result = await (0, settlement_service_1.failSettlement)('batch1', 'Bank error');
            expect(result.success).toBe(true);
            expect(mockBatch.status).toBe('FAILED');
            expect(mockBatch.failureReason).toBe('Bank error');
            expect(mockBatch.save).toHaveBeenCalled();
            expect(mockUpdateMany).toHaveBeenCalledWith({ settlementBatchId: 'batch1' }, {
                $set: { settlementStatus: 'UNSETTLED' },
                $unset: { settlementBatchId: '' },
            });
        });
        it('returns error for already SETTLED batch', async () => {
            mockBatchFindById.mockResolvedValue({
                _id: 'batch1',
                status: 'SETTLED',
                save: jest.fn(),
            });
            const result = await (0, settlement_service_1.failSettlement)('batch1', 'reason');
            expect(result.success).toBe(false);
        });
    });
    describe('getSettlementSummary', () => {
        it('returns summary counts', async () => {
            mockBatchCountDocuments
                .mockResolvedValueOnce(3) // prepared
                .mockResolvedValueOnce(1) // processing
                .mockResolvedValueOnce(5); // settled
            mockAggregate.mockResolvedValue([{ total: 100000 }]);
            const result = await (0, settlement_service_1.getSettlementSummary)();
            expect(result.prepared).toBe(3);
            expect(result.processing).toBe(1);
            expect(result.settledToday).toBe(5);
            expect(result.pendingAmount).toBe(100000);
        });
    });
    describe('listSettlements', () => {
        it('lists batches with pagination', async () => {
            const mockItems = [{ _id: 'b1', merchantId: 'm1', amount: 5000 }];
            jest.spyOn(settlement_batch_model_1.SettlementBatchModel, 'find').mockReturnValue({
                sort: jest.fn().mockReturnValue({
                    skip: jest.fn().mockReturnValue({
                        limit: jest.fn().mockReturnValue({
                            lean: jest.fn().mockResolvedValue(mockItems),
                        }),
                    }),
                }),
            });
            settlement_batch_model_1.SettlementBatchModel.countDocuments.mockResolvedValue(1);
            const result = await (0, settlement_service_1.listSettlements)({}, 1, 20);
            expect(result.items).toEqual(mockItems);
            expect(result.total).toBe(1);
            expect(result.page).toBe(1);
        });
    });
});
