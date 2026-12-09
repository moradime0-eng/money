"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RoleModel = exports.DEFAULT_ROLES = void 0;
const mongoose_1 = require("mongoose");
exports.DEFAULT_ROLES = ['super_admin', 'admin', 'accountant', 'support', 'merchant'];
const roleSchema = new mongoose_1.Schema({
    key: { type: String, required: true, trim: true, lowercase: true, unique: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    permissions: [{ type: mongoose_1.Schema.Types.ObjectId, ref: 'Permission' }],
    isSystem: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true, index: true },
    createdBy: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });
roleSchema.index({ isActive: 1, key: 1 });
exports.RoleModel = (0, mongoose_1.model)('Role', roleSchema);
