"use strict";
// Backend domain models for the Gateway Operations Center.
// Shapes intentionally mirror the frontend `operations.models.ts` so the API
// contract stays in sync. Kept modular so the Mellat implementation can later
// be extracted into a generic Provider Framework.
Object.defineProperty(exports, "__esModule", { value: true });
exports.MELLAT_OPERATIONS = void 0;
exports.isMellatOperation = isMellatOperation;
/** Operations supported by Mellat Bank (the only provider implemented today). */
exports.MELLAT_OPERATIONS = [
    'connection_test',
    'purchase',
    'verify',
    'reverse',
    'inquiry',
    'health_check'
];
function isMellatOperation(op) {
    return exports.MELLAT_OPERATIONS.includes(op);
}
