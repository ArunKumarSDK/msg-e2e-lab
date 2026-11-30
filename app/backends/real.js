// Real backend: Postgres (transactional outbox + message store) and Kafka API (Redpanda).
//
//   POST /messages -> Postgres: seq++ and outbox row in ONE statement (accepted even if Kafka is down)
//   relay          -> publishes unpublished outbox rows to Kafka, keyed by roomId (per-room ordering)
//   consumer       -> persists to messages (idempotent) and fans out over WebSocket
//
// Delivery is at-least-once; the consumer's unique (room_id, seq) makes it effectively once.
'use strict';
const { Pool } = require('pg');
const { Kafka, logLevel } = require('kafkajs');

const TOPIC = process.env.KAFKA_TOPIC || 'chat.messages';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = function realBackend(onDelivered) {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 20 });
  const kafka = new Kafka({
    clientId: 'chat-app',
    brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
    logLevel: logLevel.NOTHING,
    connectionTimeout: 3000,
    requestTimeout: 5000,
    retry: { retries: 2, initialRetryTime: 100 },
  });
  const producer = kafka.producer({ maxInFlightRequests: 1, idempotent: true });
  const consumer = kafka.consumer({
    groupId: process.env.KAFKA_GROUP || 'chat-app',
    sessionTimeout: 6000,
    heartbeatInterval: 1000,
    retry: { retries: 50, initialRetryTime: 300, maxRetryTime: 3000 },
  });
  let relaying = false;
  let producerUp = false;

  async function retryForever(label, fn) {
    for (;;) {
      try {
        return await fn();
      } catch (e) {
        console.log(`[${label}] waiting: ${e.message}`);
        await sleep(1000);
      }
    }
  }

  async function relay() {
    if (relaying) return;
    relaying = true;
    try {
      const { rows } = await pool.query(
        'SELECT id, room_id, msg FROM outbox WHERE NOT published ORDER BY id LIMIT 200',
      );
      if (!rows.length) return;
      if (!producerUp) {
        await producer.connect();
        producerUp = true;
      }
      await producer.send({
        topic: TOPIC,
        messages: rows.map((r) => ({ key: r.room_id, value: JSON.stringify(r.msg) })),
      });
      await pool.query('UPDATE outbox SET published = true WHERE id = ANY($1)', [rows.map((r) => r.id)]);
    } catch (e) {
      producerUp = false; // reconnect on next tick; rows stay unpublished, nothing is lost
      try {
        await producer.disconnect();
      } catch {}
    } finally {
      relaying = false;
    }
  }

  return {
    mode: 'real',
    async init() {
      await retryForever('postgres', () =>
        pool.query(`
          CREATE TABLE IF NOT EXISTS rooms (id text PRIMARY KEY, seq int NOT NULL DEFAULT 0);
          CREATE TABLE IF NOT EXISTS outbox (
            id bigserial PRIMARY KEY, room_id text NOT NULL, client_id text NOT NULL,
            msg jsonb NOT NULL, published boolean NOT NULL DEFAULT false,
            UNIQUE (room_id, client_id));
          CREATE TABLE IF NOT EXISTS messages (
            id text PRIMARY KEY, room_id text NOT NULL, seq int NOT NULL, msg jsonb NOT NULL,
            UNIQUE (room_id, seq));`),
      );
      await retryForever('kafka-admin', async () => {
        const admin = kafka.admin();
        await admin.connect();
        await admin.createTopics({ topics: [{ topic: TOPIC, numPartitions: 3 }] });
        await admin.disconnect();
      });
      await consumer.connect();
      await consumer.subscribe({ topic: TOPIC, fromBeginning: false });
      consumer
        .run({
          eachMessage: async ({ message }) => {
            const msg = JSON.parse(message.value.toString());
            const r = await pool.query(
              'INSERT INTO messages (id, room_id, seq, msg) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
              [msg.id, msg.roomId, msg.seq, msg],
            );
            if (r.rowCount) onDelivered(msg); // duplicates from at-least-once are dropped here
          },
        })
        .catch((e) => console.log('[consumer] stopped:', e.message));
      setInterval(relay, 50).unref();
    },
    async addRoom(roomId) {
      await pool.query('INSERT INTO rooms (id) VALUES ($1) ON CONFLICT DO NOTHING', [roomId]);
    },
    async accept({ roomId, clientId, text, sender, senderId }) {
      const id = require('crypto').randomUUID();
      try {
        const { rows } = await pool.query(
          `WITH r AS (UPDATE rooms SET seq = seq + 1 WHERE id = $1 RETURNING seq)
           INSERT INTO outbox (room_id, client_id, msg)
           SELECT $1, $2, jsonb_build_object('id',$3::text,'roomId',$1::text,'clientId',$2::text,'text',$4::text,
                  'sender',$5::text,'senderId',$6::text,'seq',r.seq,'ts',$7::bigint) FROM r
           RETURNING msg`,
          [roomId, clientId, id, text, sender, senderId, Date.now()],
        );
        return { msg: rows[0].msg, created: true };
      } catch (e) {
        if (e.code !== '23505') throw e; // duplicate clientId: statement rolled back (no seq gap)
        const { rows } = await pool.query('SELECT msg FROM outbox WHERE room_id=$1 AND client_id=$2', [roomId, clientId]);
        return { msg: rows[0].msg, created: false };
      }
    },
    async list(roomId) {
      const { rows } = await pool.query('SELECT msg FROM messages WHERE room_id=$1 ORDER BY seq', [roomId]);
      return rows.map((r) => r.msg);
    },
    async state() {
      const pick = (r) => ({ id: r.msg.id, roomId: r.msg.roomId, seq: r.msg.seq });
      const [o, p, s] = await Promise.all([
        pool.query('SELECT count(*)::int AS n FROM outbox WHERE NOT published'),
        pool.query('SELECT msg FROM outbox WHERE published ORDER BY id'),
        pool.query('SELECT msg FROM messages ORDER BY room_id, seq'),
      ]);
      return { mode: 'real', outbox: o.rows[0].n, brokerLog: p.rows.map(pick), stored: s.rows.map(pick), faults: 'use toxiproxy' };
    },
    async setFault() {
      return { note: 'faults are injected with toxiproxy in real mode (see fixtures)' };
    },
    async reset() {
      return { note: 'noop in real mode' };
    },
  };
};
