"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ZarinPalDriver = exports.SepDriver = exports.ParsianDriver = exports.MellatDriver = exports.DummyDriver = void 0;
exports.createDriver = createDriver;
const dummy_driver_1 = require("./dummy.driver");
const mellat_driver_1 = require("./mellat.driver");
const parsian_driver_1 = require("./parsian.driver");
const sep_driver_1 = require("./sep.driver");
const zarinpal_driver_1 = require("./zarinpal.driver");
/**
 * Factory: creates the correct GatewayDriver for the given provider.
 */
function createDriver(ctx) {
    console.log(`[DRIVER_FACTORY] createDriver called: providerCode='${ctx.providerCode}', environment='${ctx.environment}'`);
    switch (ctx.providerCode) {
        case 'dummy':
            console.log(`[DRIVER_FACTORY] → DummyDriver`);
            return new dummy_driver_1.DummyDriver(ctx.baseUrl);
        case 'mellat': {
            console.log(`[DRIVER_FACTORY] → MellatDriver`);
            const creds = ctx.credentials ?? {};
            return new mellat_driver_1.MellatDriver({
                terminalId: creds.terminalId ?? '',
                username: creds.username ?? '',
                password: creds.password ?? '',
                environment: ctx.environment,
            });
        }
        case 'parsian': {
            console.log(`[DRIVER_FACTORY] → ParsianDriver`);
            const creds = ctx.credentials ?? {};
            return new parsian_driver_1.ParsianDriver({
                pin: creds.pin ?? creds.merchantId ?? '',
                environment: ctx.environment,
            });
        }
        case 'sep': {
            console.log(`[DRIVER_FACTORY] → SepDriver`);
            const creds = ctx.credentials ?? {};
            return new sep_driver_1.SepDriver({
                terminalId: creds.terminalId ?? '',
                merchantId: creds.merchantId ?? '',
                environment: ctx.environment,
            });
        }
        case 'zarinpal': {
            console.log(`[DRIVER_FACTORY] → ZarinPalDriver`);
            const creds = ctx.credentials ?? {};
            return new zarinpal_driver_1.ZarinPalDriver({
                merchantId: creds.merchantId ?? '',
                environment: ctx.environment,
            });
        }
        default:
            console.log(`[DRIVER_FACTORY] → DummyDriver (default, unknown providerCode='${ctx.providerCode}')`);
            return new dummy_driver_1.DummyDriver(ctx.baseUrl);
    }
}
var dummy_driver_2 = require("./dummy.driver");
Object.defineProperty(exports, "DummyDriver", { enumerable: true, get: function () { return dummy_driver_2.DummyDriver; } });
var mellat_driver_2 = require("./mellat.driver");
Object.defineProperty(exports, "MellatDriver", { enumerable: true, get: function () { return mellat_driver_2.MellatDriver; } });
var parsian_driver_2 = require("./parsian.driver");
Object.defineProperty(exports, "ParsianDriver", { enumerable: true, get: function () { return parsian_driver_2.ParsianDriver; } });
var sep_driver_2 = require("./sep.driver");
Object.defineProperty(exports, "SepDriver", { enumerable: true, get: function () { return sep_driver_2.SepDriver; } });
var zarinpal_driver_2 = require("./zarinpal.driver");
Object.defineProperty(exports, "ZarinPalDriver", { enumerable: true, get: function () { return zarinpal_driver_2.ZarinPalDriver; } });
