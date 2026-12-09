"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.scheduler = exports.Scheduler = void 0;
const node_cron_1 = __importDefault(require("node-cron"));
const config_1 = require("../config/config");
const logger_1 = require("../logging/logger");
class Scheduler {
    tasks = [];
    scheduledJobs = [];
    register(name, schedule, job) {
        const idx = this.tasks.findIndex((t) => t.name === name);
        if (idx >= 0)
            this.tasks.splice(idx, 1);
        this.tasks.push({ name, schedule, job });
        // If already running, schedule this new job immediately
        if (this.scheduledJobs.length > 0) {
            this.scheduleOne(this.tasks[this.tasks.length - 1]);
        }
    }
    start() {
        // Stop any previously scheduled jobs to prevent duplicates
        for (const j of this.scheduledJobs) {
            try {
                j.stop();
            }
            catch { /* ignore */ }
        }
        this.scheduledJobs = [];
        for (const t of this.tasks) {
            this.scheduleOne(t);
        }
        logger_1.systemLog.info(`Scheduler started with ${this.tasks.length} jobs`, {
            jobs: this.tasks.map((t) => ({ name: t.name, schedule: t.schedule })),
        });
    }
    /** Schedule a single job. Called by register() if scheduler is already running. */
    scheduleOne(t) {
        if (!node_cron_1.default.validate(t.schedule)) {
            logger_1.systemLog.error(`Invalid cron schedule`, { job: t.name, schedule: t.schedule });
            return;
        }
        // If this job name already has a scheduled cron, stop it first
        const existingIdx = this.scheduledJobs.findIndex((_, i) => this.tasks[i]?.name === t.name);
        if (existingIdx >= 0) {
            try {
                this.scheduledJobs[existingIdx].stop();
            }
            catch { /* ignore */ }
            this.scheduledJobs.splice(existingIdx, 1);
        }
        const ct = node_cron_1.default.schedule(t.schedule, async () => {
            try {
                await t.job();
                logger_1.systemLog.info(`Scheduled job executed`, { job: t.name });
            }
            catch (err) {
                logger_1.systemLog.error(`Scheduled job failed`, { job: t.name, err });
            }
        });
        this.scheduledJobs.push(ct);
    }
    reschedule(name, newSchedule) {
        const task = this.tasks.find((t) => t.name === name);
        if (!task)
            return;
        task.schedule = newSchedule;
        // Find and stop the old scheduled job for this name
        const idx = this.tasks.findIndex((t) => t.name === name);
        if (idx >= 0 && idx < this.scheduledJobs.length) {
            try {
                this.scheduledJobs[idx].stop();
            }
            catch { /* ignore */ }
            // Remove old entry
            this.scheduledJobs.splice(idx, 1);
        }
        // Schedule the new one
        if (!node_cron_1.default.validate(newSchedule)) {
            logger_1.systemLog.error(`Invalid cron schedule`, { job: name, schedule: newSchedule });
            return;
        }
        const ct = node_cron_1.default.schedule(newSchedule, async () => {
            try {
                await task.job();
                logger_1.systemLog.info(`Scheduled job executed`, { job: task.name });
            }
            catch (err) {
                logger_1.systemLog.error(`Scheduled job failed`, { job: task.name, err });
            }
        });
        this.scheduledJobs.splice(idx, 0, ct);
        logger_1.systemLog.info(`Job rescheduled`, { job: name, schedule: newSchedule });
    }
    getRegisteredJobs() {
        return this.tasks.map((t) => ({ name: t.name, schedule: t.schedule }));
    }
}
exports.Scheduler = Scheduler;
exports.scheduler = new Scheduler();
// Placeholder registrations (no business logic)
exports.scheduler.register('cleanup_expired_sessions', '*/15 * * * *', async () => {
    // TODO: implement session cleanup integration
});
exports.scheduler.register('retry_notifications', '*/10 * * * *', async () => {
    // TODO: move failed notifications to retry
});
exports.scheduler.register('webhook_retry', '*/5 * * * *', async () => {
    // TODO: retry failed webhooks
});
exports.scheduler.register('config_refresh', '*/2 * * * *', () => {
    // In future, reload settings/feature flags cache
    void (0, config_1.getConfig)();
});
