"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.bootstrapEnv = bootstrapEnv;
const path_1 = __importDefault(require("path"));
const dotenv_1 = require("dotenv");
const secrets_1 = require("./secrets");
/**
 * Single entry point for process environment bootstrapping.
 *
 * Import this module FIRST from any executable entry point (server, migration,
 * worker, script). It guarantees that by the time any other module performs a
 * top-level `process.env.X` read, both `.env` and docker secrets are resolved.
 *
 * Order matters: dotenv must populate `NODE_ENV` before `loadSecrets()` runs,
 * because production strictness is derived from `NODE_ENV`.
 */
function bootstrapEnv(options = {}) {
    const cwd = process.cwd();
    const candidates = options.dotenvPath
        ? [options.dotenvPath]
        : [
            // backend/.env when run from backend/, repo-root .env when run from root
            path_1.default.resolve(cwd, '.env'),
            path_1.default.resolve(cwd, 'backend/.env'),
        ];
    (0, dotenv_1.config)({ path: candidates });
    (0, secrets_1.loadSecrets)();
}
// Side-effectful by design: importing this module performs the bootstrap.
bootstrapEnv();
