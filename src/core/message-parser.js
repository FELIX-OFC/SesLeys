import { SignalService } from './proto.js';

export function parseContent(plaintext) {
  const content = SignalService.Content.decode(plaintext);
  if (content.dataMessage) {
    const dm = content.dataMessage;
    return {
      type: 'message',
      body: dm.body ?? '',
      timestamp: Number(dm.timestamp ?? 0),
      quote: dm.quote ? {
        id: Number(dm.quote.id),
        author: dm.quote.author,
        text: dm.quote.text ?? ''
      } : null,
      attachments: dm.attachments ?? []
    };
  }
  if (content.typingMessage) {
    return {
      type: 'typing',
      action: content.typingMessage.action,
      timestamp: Number(content.typingMessage.timestamp)
    };
  }
  if (content.receiptMessage) {
    return {
      type: 'receipt',
      receiptType: content.receiptMessage.type,
      timestamps: content.receiptMessage.timestamp.map(Number)
    };
  }
  return { type: 'unknown' };
}
