import { parseSnode } from './types.js';
import { fromUtf8, utf8 } from '../bytes.js';

const MIN_POOL = 12;
const POOL_MAX_AGE_MS = 24 * 3600 * 1000;
const SEED_HOSTS = ['seed1.getsession.org', 'seed2.getsession.org', 'seed3.getsession.org'];

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function uniqueSnodes(list) {
  const seen = new Set();
  return list.filter(n => !seen.has(n.ed25519) && seen.add(n.ed25519));
}

function sample(arr) {
  if (!arr.length) return undefined;
  return arr[Math.floor(Math.random() * arr.length)];
}

export class Network {
  constructor(transport, log = () => {}) {
    this.transport = transport;
    this.log = log;
    this.pool = [];
    this.poolFetchedAt = 0;
    this.swarms = new Map();
  }

  async ensurePool(force = false) {
    const stale = Date.now() - this.poolFetchedAt > POOL_MAX_AGE_MS;
    if (!force && this.pool.length >= MIN_POOL && !stale) return;
    await this.refreshPool();
  }

  async snodesFromSeeds() {
    const body = utf8(JSON.stringify({
      jsonrpc: '2.0',
      method: 'get_n_service_nodes',
      params: {
        active_only: true,
        fields: {
          public_ip: true,
          storage_port: true,
          pubkey_x25519: true,
          pubkey_ed25519: true,
          requested_unlock_height: true,
          height: true
        }
      }
    }));

    for (const host of shuffle(SEED_HOSTS)) {
      try {
        this.log('info', `probing seed ${host}`);
        const r = await this.transport.seed(host, body, 10000);
        if (r.status !== 200) continue;
        const states = JSON.parse(fromUtf8(r.body))?.result?.service_node_states;
        if (!Array.isArray(states)) continue;
        const list = uniqueSnodes(states.map(parseSnode).filter(Boolean));
        if (list.length >= MIN_POOL) {
          this.log('info', `got ${list.length} snodes from ${host}`);
          return list;
        }
      } catch (err) {
        this.log('warn', `seed ${host} failed: ${err.message}`);
      }
    }
    throw new Error('all seed nodes failed');
  }

  async refreshPool() {
    const list = await this.snodesFromSeeds();
    this.pool = shuffle(list);
    this.poolFetchedAt = Date.now();
    this.log('info', `snode pool refreshed: ${this.pool.length}`);
  }

  async snodeRpcOnce(target, method, params, timeoutMs = 10000) {
    const res = await this.transport.snodeRpc(target, method, params, timeoutMs);
    if (res.status !== 200) throw new Error(`snode returned ${res.status}`);
    const parsed = JSON.parse(res.text);
    if (Array.isArray(parsed?.results)) return parsed.results;
    return parsed;
  }

  async batchOnce(target, requests, method = 'batch', timeoutMs = 10000) {
    const r = await this.snodeRpcOnce(target, method, { requests }, timeoutMs);
    return r;
  }

  async randomSnode(exclude = []) {
    await this.ensurePool();
    const ex = new Set(exclude);
    const n = sample(this.pool.filter(s => !ex.has(s.ed25519)));
    if (!n) throw new Error('snode pool is empty');
    return n;
  }

  async getSwarm(pubkey, refresh = false) {
    await this.ensurePool();
    const cached = (this.swarms.get(pubkey) ?? [])
      .map(e => this.pool.find(n => n.ed25519 === e))
      .filter(Boolean);
    if (!refresh && cached.length >= 3) return cached;

    let lastErr;
    for (let attempt = 0; attempt < 4; attempt++) {
      const target = await this.randomSnode();
      try {
        const [res] = await this.batchOnce(target, [{
          method: 'get_swarm',
          params: { pubkey }
        }]);
        if (res.code !== 200) {
          lastErr = new Error(`get_swarm status ${res.code}`);
          continue;
        }
        const snodes = (res.body.snodes ?? []).map(parseSnode).filter(Boolean);
        if (!snodes.length) {
          lastErr = new Error('empty swarm');
          continue;
        }
        for (const s of snodes) {
          if (!this.pool.find(n => n.ed25519 === s.ed25519)) this.pool.push(s);
        }
        this.swarms.set(pubkey, shuffle(snodes).map(s => s.ed25519));
        return shuffle(snodes);
      } catch (err) {
        lastErr = err;
        this.log('warn', `getSwarm attempt ${attempt + 1} failed: ${err.message}`);
      }
    }
    throw lastErr || new Error('failed to fetch swarm');
  }

  async swarmBatch(pubkey, build, opts = {}) {
    const attempts = opts.attempts ?? 4;
    let lastErr;
    for (let i = 0; i < attempts; i++) {
      const swarm = await this.getSwarm(pubkey);
      const node = sample(swarm);
      if (!node) continue;
      try {
        const results = await this.batchOnce(node, build(node), opts.method ?? 'batch', opts.timeoutMs);
        return { node, results };
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('swarm request failed');
  }
}
