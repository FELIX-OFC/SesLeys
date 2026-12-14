import tls from 'tls';
import { TransportError } from './types.js';
import { toBase64 } from '../bytes.js';

export class TcpTransport {
  async onion(guardNode, payload, timeoutMs = 15000) {
    return this._requestTls(guardNode, payload, timeoutMs, '/oxen/v3/lsrpc');
  }

  async _requestTls(guardNode, payload, timeoutMs = 15000, path = '/') {
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (err, res) => {
        if (settled) return;
        settled = true;
        if (err) reject(err);
        else resolve(res);
      };

      const socket = tls.connect({
        host: guardNode.ip,
        port: guardNode.port,
        rejectUnauthorized: false,
      }, () => {
        const body = JSON.stringify({
          ciphertext: toBase64(payload),
          ephemeral_key: guardNode.ephemeralKey || ''
        });
        const req = `POST ${path} HTTP/1.1\r\nHost: ${guardNode.ip}\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n`;
        socket.write(Buffer.concat([Buffer.from(req, 'utf8'), Buffer.from(body, 'utf8')]));
      });

      let data = Buffer.alloc(0);
      socket.on('data', (chunk) => {
        data = Buffer.concat([data, chunk]);
      });

      socket.on('end', () => {
        const str = data.toString('utf8');
        const parts = str.split('\r\n\r\n');
        if (parts.length < 2) return done(new TransportError('invalid http response'));
        const headers = parts[0].split('\r\n');
        const statusLine = headers[0].split(' ');
        const status = parseInt(statusLine[1], 10);
        done(null, { status, body: new Uint8Array(Buffer.from(parts[1], 'binary')) });
      });

      socket.on('error', (err) => done(new TransportError(err.message)));
      socket.setTimeout(timeoutMs, () => {
        socket.destroy();
        done(new TransportError('timeout'));
      });
    });
  }

  async seed(host, body, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (err, res) => {
        if (settled) return;
        settled = true;
        if (err) reject(err);
        else resolve(res);
      };

      const socket = tls.connect({
        host,
        port: 4443,
        rejectUnauthorized: false,
      }, () => {
        const req = `POST /json_rpc HTTP/1.1\r\nHost: ${host}\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n`;
        socket.write(Buffer.concat([Buffer.from(req, 'utf8'), Buffer.from(body)]));
      });

      let data = Buffer.alloc(0);
      socket.on('data', (chunk) => {
        data = Buffer.concat([data, chunk]);
      });

      socket.on('end', () => {
        const str = data.toString('utf8');
        const parts = str.split('\r\n\r\n');
        if (parts.length < 2) return done(new TransportError('invalid http response'));
        const headers = parts[0].split('\r\n');
        const statusLine = headers[0].split(' ');
        const status = parseInt(statusLine[1], 10);
        done(null, { status, body: new Uint8Array(Buffer.from(parts[1], 'binary')) });
      });

      socket.on('error', (err) => done(new TransportError(err.message)));
      socket.setTimeout(timeoutMs, () => {
        socket.destroy();
        done(new TransportError('timeout'));
      });
    });
  }

  async probe(guardNode, body, timeoutMs = 10000) {
    return this._requestTls(guardNode, body, timeoutMs, '/oxen/v3/lsrpc');
  }
}
