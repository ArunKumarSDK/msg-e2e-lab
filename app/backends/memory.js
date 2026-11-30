// In-memory backend: simulated broker/outbox with in-process fault injection. Default mode.
'use strict';
const crypto = require('crypto');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = function memoryBackend(onDelivered) {
  const rooms = new Map(); // roomId -> seq
  const messages = new Map(); // roomId -> [msg]
  const dedupe = new Map();
  const brokerLog = [];
  const outbox = [];
  let faults = { brokerDown: false, latencyMs: 0 };
  let draining = false;

  async function drain() {
    if (draining || faults.brokerDown) return;
    draining = true;
    try {
      while (outbox.length && !faults.brokerDown) {
        const msg = outbox.shift();
        brokerLog.push(msg);
        messages.get(msg.roomId).push(msg);
        onDelivered(msg);
        await sleep(2);
      }
    } finally {
      draining = false;
    }
  }
  setInterval(drain, 25).unref();

  return {
    mode: 'memory',
    async init() {},
    async addRoom(roomId) {
      rooms.set(roomId, 0);
      messages.set(roomId, []);
    },
    async accept({ roomId, clientId, text, sender, senderId }) {
      if (faults.latencyMs) await sleep(faults.latencyMs);
      const key = `${roomId}:${clientId}`;
      if (dedupe.has(key)) return { msg: dedupe.get(key), created: false };
      const seq = rooms.get(roomId) + 1;
      rooms.set(roomId, seq);
      const msg = { id: crypto.randomUUID(), roomId, clientId, text, sender, senderId, seq, ts: Date.now() };
      dedupe.set(key, msg);
      outbox.push(msg); // accepted even when broker is down (outbox pattern)
      return { msg, created: true };
    },
    async list(roomId) {
      return messages.get(roomId);
    },
    async state() {
      const pick = (m) => ({ id: m.id, roomId: m.roomId, seq: m.seq });
      return {
        mode: 'memory',
        outbox: outbox.length,
        brokerLog: brokerLog.map(pick),
        stored: [...messages.values()].flat().map(pick),
        faults,
      };
    },
    async setFault(f) {
      faults = { ...faults, ...f };
      return faults;
    },
    async reset() {
      faults = { brokerDown: false, latencyMs: 0 };
      return faults;
    },
  };
};
