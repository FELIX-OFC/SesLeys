import { EventEmitter } from 'events';
import { Network } from '../core/net/network.js';
import { TcpTransport } from '../core/net/transport.js';
import { MessageService } from '../core/messages.js';
import { sodiumReady } from '../core/sodium.js';
import { retrieveRequest, storeRequest, NS, TTL } from '../core/net/swarmApi.js';
import { extractContent, decodeMessage, decryptMessage, addMessagePadding, encryptUsingSessionProtocol, buildEnvelope } from '../core/crypto.js';
import { parseContent } from '../core/message-parser.js';
import { SignalService } from '../core/proto.js';

export class SessionClient extends EventEmitter {
  constructor(options = {}) {
    super();
    this.identity = options.identity;
    this.transport = options.transport ?? new TcpTransport();
    this.network = new Network(this.transport, (level, msg) => this.emit('log', { level, msg }));
    this.messages = new MessageService(this);
    this.connected = false;
    this.pollInterval = options.pollIntervalMs ?? 3000;
    this._pollTimer = null;
    this._lastHashes = new Map();
    this._initialized = new Set();
    this._seenHashes = new Set();
    this.displayName = options.displayName ?? 'Kazuma';
    this.avatar = options.avatar ?? undefined;

    this.messages.on('message', (m) => this.emit('message', m));
    this.messages.on('message_received', (m) => this.emit('message_received', m));
  }

  async connect() {
    if (!this.identity) throw new Error('Identity is required');
    await sodiumReady();
    this.emit('log', { level: 'info', msg: 'sodium ready' });

    try {
      await this.network.ensurePool();
      this.emit('log', { level: 'info', msg: 'network ready' });
    } catch (err) {
      this.emit('error', err);
    }

    this.connected = true;
    this.emit('ready', { state: 'connected' });
    this._startPolling();
    return true;
  }

  async disconnect(reason = 'manual') {
    this.connected = false;
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
    this.emit('disconnected', { state: 'disconnected', meta: { reason } });
    return true;
  }

  _startPolling() {
    if (this._pollTimer) clearInterval(this._pollTimer);
    this._pollTimer = setInterval(() => {
      this._poll().catch(err => this.emit('error', err));
    }, this.pollInterval);
    if (this._pollTimer.unref) this._pollTimer.unref();
    this._poll().catch(err => this.emit('error', err));
  }

  async _poll() {
    if (!this.connected) return;
    await this._retrieveNamespace(NS.Default);
  }

  async _retrieveNamespace(namespace) {
    const now = Date.now();
    const lastHash = this._lastHashes.get(namespace) ?? '';
    const req = retrieveRequest(this.identity, namespace, lastHash, now);
    const { results } = await this.network.swarmBatch(this.identity.sessionId, () => [req]);
    const res = results?.[0];
    if (!res || res.code !== 200) {
      this.emit('log', { level: 'warn', msg: `retrieve namespace ${namespace} -> code ${res?.code}` });
      return;
    }
    const body = typeof res.body === 'string' ? JSON.parse(res.body) : res.body;
    const messages = body?.messages ?? [];

    const isFirstPoll = !this._initialized.has(namespace);
    if (isFirstPoll) {
      this._initialized.add(namespace);
      for (const m of messages) if (m.hash) this._seenHashes.add(m.hash);
      if (messages.length) {
        const last = messages[messages.length - 1];
        if (last.hash) this._lastHashes.set(namespace, last.hash);
      }
      return;
    }

    const newMessages = messages.filter(m => !m.hash || !this._seenHashes.has(m.hash));
    if (newMessages.length === 0) return;

    this.emit('log', { level: 'debug', msg: `retrieve namespace ${namespace} -> ${newMessages.length} new messages` });

    for (const m of newMessages) {
      if (m.hash) this._seenHashes.add(m.hash);
      await this._handleStoredMessage(m);
    }
    if (messages.length) {
      const last = messages[messages.length - 1];
      if (last.hash) this._lastHashes.set(namespace, last.hash);
    }
  }

  async _handleStoredMessage(stored) {
    try {
      if (typeof stored.data !== 'string') return;
      if (stored.data.startsWith('eyJ')) return;
      const rawBody = extractContent(stored.data);
      if (!rawBody) return;
      const envelope = decodeMessage(rawBody);
      const plaintext = await decryptMessage(this.identity, envelope);
      const parsed = parseContent(plaintext);
      this.emit('log', { level: 'debug', msg: `parsed message: ${JSON.stringify(parsed)} source=${envelope.source}` });
      if (parsed.type === 'message') {
        this.messages.handleIncomingMessage({
          id: stored.hash ?? stored.id,
          sender: envelope.source,
          chat: envelope.source,
          body: parsed.body,
          type: 'text',
          timestamp: parsed.timestamp || Date.now()
        });
      }
    } catch (err) {
      this.emit('log', { level: 'warn', msg: `decrypt failed: ${err.message}` });
    }
  }

  _getMyProfile() {
    return {
      displayName: this.displayName,
      avatar: this.avatar,
    };
  }

  _serializeProfile(profile) {
    let lokiProfile;
    if (profile.avatar || profile.displayName) {
      lokiProfile = {
        displayName: profile.displayName,
        profilePicture: profile.avatar?.url,
      };
    }
    return {
      lokiProfile,
      profileKey: profile.avatar?.key,
    };
  }

  async sendMessage(chatId, content) {
    if (!this.connected) throw new Error('Client is not connected');
    const text = typeof content === 'string' ? content : content.text;
    const timestamp = Date.now();

    const profile = this._serializeProfile(this._getMyProfile());

    const dataMessage = {
      body: text,
      attachments: [],
      preview: [],
      timestamp,
      flags: 0,
      profile: profile.lokiProfile,
    };

    if (profile.profileKey && profile.profileKey.length) {
      dataMessage.profileKey = profile.profileKey;
    }

    const contentProto = SignalService.Content.encode({
      dataMessage,
      expirationType: 0,
      expirationTimer: 0,
      sigTimestamp: timestamp,
    }).finish();

    const padded = addMessagePadding(contentProto);
    const ciphertext = await encryptUsingSessionProtocol(this.identity, chatId, padded);
    const envelope = await buildEnvelope(6, this.identity.sessionId, timestamp, ciphertext);
    const data64 = Buffer.from(envelope).toString('base64');

    const swarms = await this.network.getSwarm(chatId);
    const target = swarms[Math.floor(Math.random() * swarms.length)];

    const req = {
      method: 'store',
      params: {
        pubkey: chatId,
        timestamp,
        namespace: NS.Default,
        ttl: TTL.CONTENT,
        data: data64,
      },
    };

    const results = await this.network.batchOnce(target, [req]);
    const res = results?.[0];
    if (!res || res.code !== 200) throw new Error(`Failed to store message: ${res?.code ?? 'unknown error'}`);

    return {
      id: `msg_${timestamp}`,
      sender: this.identity.sessionId,
      chat: chatId,
      body: text,
      type: 'text',
      timestamp,
    };
  }
}
