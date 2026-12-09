"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.settlementJob = settlementJob;
exports.getSettlementSchedule = getSettlementSchedule;
const config_1 = require("../../platform/config/config");
const settings_model_1 = require("../settings/settings.model");
const settlement_service_1 = require("./settlement.service");
const logger_1 = require("../../platform/logging/logger");
/**
 * Settlement job: reads the configured time from Settings and runs settlement preparation.
 * This function is called by the scheduler.
 */
async function settlementJob() {
    const cfg = (0, config_1.getConfig)();
    // Settings is the runtime switch; config remains the fallback when the
    // database is unavailable during startup or maintenance.
    try {
        const settings = await settings_model_1.SettingsModel.findOne().lean();
        if (settings && settings.settlementEnabled === false) {
            logger_1.appLog.info('Settlement is disabled in Settings, skipping', {
                job: 'prepare_daily_settlements',
            });
            return;
        }
        if (settings) {
            await (0, settlement_service_1.runSettlementPreparation)();
            return;
        }
    }
    catch {
        // If Settings fetch fails, fall back to config value
    }
    if (!cfg.settlement.enabled) {
        logger_1.appLog.info('Settlement is disabled in config, skipping', {
            job: 'prepare_daily_settlements',
        });
        return;
    }
    try {
        const result = await (0, settlement_service_1.runSettlementPreparation)();
        if (result.skipped) {
            logger_1.appLog.info('Settlement job skipped (already prepared)', {
                job: 'prepare_daily_settlements',
                businessDate: result.businessDate,
            });
        }
        else {
            logger_1.appLog.info('Settlement job completed', {
                job: 'prepare_daily_settlements',
                businessDate: result.businessDate,
                batches: result.batches.length,
                totalTransactions: result.eligibleCount,
            });
        }
    }
    catch (err) {
        logger_1.appLog.error('Settlement job failed', {
            job: 'prepare_daily_settlements',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
/**
 * Reads the settlement time from the Settings model.
 * Falls back to config if Settings not available.
 */
async function getSettlementSchedule() {
    try {
        const settings = await settings_model_1.SettingsModel.findOne().lean();
        if (settings?.settlementHour) {
            const [h, m] = settings.settlementHour.split(':');
            return `${m} ${h} * * *`;
        }
    }
    catch {
        // ignore — fall back to config
    }
    const cfg = (0, config_1.getConfig)();
    const [h, m] = cfg.settlement.hour.split(':');
    return `${m} ${h} * * *`;
}
