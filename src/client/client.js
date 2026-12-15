import { extractContent, decodeMessage, decryptMessage } from '../core/crypto.js';
import { parseContent } from '../core/message-parser.js';

_handleStoredMessage(stored) {
  try {
    const rawBody = extractContent(stored.data);
    if (!rawBody) return;
    const envelope = decodeMessage(rawBody);
    const plaintext = decryptMessage(this.identity, envelope);
    const parsed = parseContent(plaintext);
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
