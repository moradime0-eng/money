"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.tokenService = exports.TokenService = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const config_1 = require("../../platform/config/config");
class TokenService {
    signAccessToken(payload) {
        const cfg = (0, config_1.getConfig)();
        return jsonwebtoken_1.default.sign(payload, cfg.jwt.accessSecret, { expiresIn: cfg.jwt.accessExpiresIn });
    }
    signRefreshToken(payload) {
        const cfg = (0, config_1.getConfig)();
        return jsonwebtoken_1.default.sign(payload, cfg.jwt.refreshSecret, { expiresIn: cfg.jwt.refreshExpiresIn });
    }
    signTokenPair(payload) {
        return {
            accessToken: this.signAccessToken(payload),
            refreshToken: this.signRefreshToken(payload),
        };
    }
    verifyAccessToken(token) {
        const cfg = (0, config_1.getConfig)();
        return jsonwebtoken_1.default.verify(token, cfg.jwt.accessSecret);
    }
    verifyRefreshToken(token) {
        const cfg = (0, config_1.getConfig)();
        return jsonwebtoken_1.default.verify(token, cfg.jwt.refreshSecret);
    }
}
exports.TokenService = TokenService;
exports.tokenService = new TokenService();
