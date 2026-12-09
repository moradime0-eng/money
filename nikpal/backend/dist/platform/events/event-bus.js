"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.eventBus = exports.EventBus = void 0;
class EventBus {
    handlers = {};
    on(event, handler) {
        if (!this.handlers[event])
            this.handlers[event] = [];
        this.handlers[event].push(handler);
    }
    async emit(event, payload) {
        const hs = (this.handlers[event] || []);
        for (const h of hs)
            await h(payload);
    }
}
exports.EventBus = EventBus;
exports.eventBus = new EventBus();
