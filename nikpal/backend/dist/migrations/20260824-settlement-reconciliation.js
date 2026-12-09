"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// Must be the first import: the migration runs via plain `node dist/...`,
// which does not load .env on its own.
require("../platform/config/load-env");
const mongoose_1 = __importDefault(require("mongoose"));
const database_1 = require("../config/database");
const settlement_batch_model_1 = require("../modules/settlements/settlement-batch.model");
const permission_model_1 = require("../modules/permissions/permission.model");
async function migrate() {
    await (0, database_1.connectDatabase)();
    const permissions = [
        { key: 'settlement.confirm', name: 'Confirm settlements', module: 'settlement' },
        { key: 'settlement.reconciliation.view', name: 'View settlement reconciliation', module: 'settlement' },
        { key: 'settlement.reconciliation.review', name: 'Resolve settlement reconciliation', module: 'settlement' },
    ];
    for (const permission of permissions) {
        await permission_model_1.PermissionModel.updateOne({ key: permission.key }, { $setOnInsert: permission }, { upsert: true });
    }
    await settlement_batch_model_1.SettlementBatchModel.updateMany({ expectedAmount: { $exists: false } }, [{ $set: { expectedAmount: '$amount' } }]);
    await settlement_batch_model_1.SettlementBatchModel.updateMany({
        status: 'SETTLED',
        actualSettledAmount: { $exists: false },
    }, [{
            $set: {
                actualSettledAmount: '$amount',
                discrepancyAmount: 0,
                reconciliationStatus: 'MATCHED',
            },
        }]);
}
migrate()
    .then(async () => {
    await (0, database_1.disconnectDatabase)();
    console.log('Settlement reconciliation migration completed.');
})
    .catch(async (error) => {
    console.error('Settlement reconciliation migration failed.', error);
    await mongoose_1.default.disconnect();
    process.exitCode = 1;
});
