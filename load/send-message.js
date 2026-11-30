// k6 load test (TC-010). Run: k6 run load/send-message.js   (BASE_URL, VUS, DURATION overridable)
import http from 'k6/http';
import { check } from 'k6';
import { uuidv4 } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';

const BASE = __ENV.BASE_URL || 'http://localhost:3000';
const H = { 'Content-Type': 'application/json' };

export const options = {
  scenarios: {
    send: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: __ENV.RAMP || '10s', target: Number(__ENV.VUS || 100) },
        { duration: __ENV.DURATION || '30s', target: Number(__ENV.VUS || 100) },
        { duration: '5s', target: 0 },
      ],
    },
  },
  // thresholds make this a CI gate: k6 exits non-zero if any is breached
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{name:send}': ['p(95)<300'],
  },
};

export function setup() {
  const user = http.post(`${BASE}/users`, JSON.stringify({ name: `load-${Date.now()}` }), { headers: H }).json();
  const auth = { ...H, Authorization: `Bearer ${user.token}` };
  const room = http.post(`${BASE}/rooms`, JSON.stringify({}), { headers: auth }).json();
  return { auth, roomId: room.id };
}

export default function (data) {
  const res = http.post(
    `${BASE}/messages`,
    JSON.stringify({ roomId: data.roomId, clientId: uuidv4(), text: 'load' }),
    { headers: data.auth, tags: { name: 'send' } },
  );
  check(res, { 'accepted 202': (r) => r.status === 202 });
}
