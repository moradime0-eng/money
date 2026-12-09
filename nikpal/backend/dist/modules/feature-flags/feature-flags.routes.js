"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.featureFlagsRouter = void 0;
const express_1 = require("express");
const auth_middleware_1 = require("../auth/auth.middleware");
const feature_flags_controller_1 = require("./feature-flags.controller");
exports.featureFlagsRouter = (0, express_1.Router)();
exports.featureFlagsRouter.get('/', auth_middleware_1.authGuard, (0, auth_middleware_1.roleGuard)(['super_admin', 'admin']), (req, res) => void feature_flags_controller_1.featureFlagsController.list(req, res));
exports.featureFlagsRouter.put('/', auth_middleware_1.authGuard, (0, auth_middleware_1.roleGuard)(['super_admin', 'admin']), (req, res) => void feature_flags_controller_1.featureFlagsController.upsert(req, res));
