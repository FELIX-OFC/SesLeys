import { EventEmitter } from 'events';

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

    const client = this.client;
    const message = {
      id: raw.id,
      sender: raw.sender,
      chat: raw.chat,
      body: raw.body ?? '',
      type: raw.type ?? 'text',
      timestamp: raw.timestamp ?? Date.now(),
      raw,
      async reply(content) {
        return client.sendMessage(this.chat, content);
      }
    };

    this.emit('message', message);
    this.emit('message_received', message);
    return message;
  }
}
