export class TransportError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TransportError';
  }
}

export function parseSnode(n) {
  if (!n || typeof n !== 'object') return null;
  return {
    ip: n.public_ip,
    port: Number(n.storage_port),
    x25519: n.pubkey_x25519,
    ed25519: n.pubkey_ed25519,
  };
}
