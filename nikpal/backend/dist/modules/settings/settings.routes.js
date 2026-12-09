"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.settingsRouter = void 0;
const express_1 = require("express");
const settings_controller_1 = require("./settings.controller");
const auth_middleware_1 = require("../auth/auth.middleware");
exports.settingsRouter = (0, express_1.Router)();
exports.settingsRouter.get('/', auth_middleware_1.authGuard, (0, auth_middleware_1.roleGuard)(['super_admin', 'admin']), (req, res) => void settings_controller_1.settingsController.get(req, res));
exports.settingsRouter.put('/', auth_middleware_1.authGuard, (0, auth_middleware_1.roleGuard)(['super_admin', 'admin']), (req, res) => void settings_controller_1.settingsController.upsert(req, res));
