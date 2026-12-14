import { EventEmitter } from 'events';
import { utf8, fromUtf8, toBase64, fromBase64 } from './bytes.js';
import { sodium } from './sodium.js';

export class MessageService extends EventEmitter {
  constructor(client) {
    super();
    this.client = client;
    this.seenIds = new Set();
  }

  async handleIncomingMessage(raw) {
    if (!raw || !raw.id) return null;
    if (this.seenIds.has(raw.id)) return null;
    this.seenIds.add(raw.id);
    if (this.seenIds.size > 5000) {
      const first = this.seenIds.values().next().value;
      this.seenIds.delete(first);
    }

    const message = {
      id: raw.id,
      sender: raw.sender,
      chat: raw.chat,
      body: raw.body ?? '',
      type: raw.type ?? 'text',
      timestamp: raw.timestamp ?? Date.now(),
      raw,
      async reply(content) {
        return this.client.sendMessage(this.chat, content);
      }
    };

    this.emit('message', message);
    this.emit('message_received', message);
    return message;
  }
}
