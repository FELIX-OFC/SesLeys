import protobuf from 'protobufjs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = await protobuf.load(path.join(__dirname, 'protos', 'SessionProtos.proto'));
const wsRoot = await protobuf.load(path.join(__dirname, 'protos', 'WebSocketProtos.proto'));

export const SignalService = {
  WebSocketMessage: wsRoot.lookupType('WebSocketProtos.WebSocketMessage'),
  WebSocketRequestMessage: wsRoot.lookupType('WebSocketProtos.WebSocketRequestMessage'),
  Envelope: root.lookupType('SessionProtos.Envelope'),
  Content: root.lookupType('SessionProtos.Content'),
  DataMessage: root.lookupType('SessionProtos.DataMessage'),
  AttachmentPointer: root.lookupType('SessionProtos.AttachmentPointer'),
  SharedConfigMessage: root.lookupType('SessionProtos.SharedConfigMessage'),
  TypingMessage: root.lookupType('SessionProtos.TypingMessage'),
  ReceiptMessage: root.lookupType('SessionProtos.ReceiptMessage'),
  DataExtractionNotification: root.lookupType('SessionProtos.DataExtractionNotification'),
  UnsendRequest: root.lookupType('SessionProtos.UnsendRequest'),
  MessageRequestResponse: root.lookupType('SessionProtos.MessageRequestResponse'),
  LokiProfile: root.lookupType('SessionProtos.LokiProfile'),
};
