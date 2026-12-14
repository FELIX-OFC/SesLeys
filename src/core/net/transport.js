import tls from 'tls';
import net from 'net';
import { TransportError } from './types.js';

export class TcpTransport {
  async onion(guardNode, payload, timeoutMs = 15000) {
    try {
      return await this._requestTls(guardNode, payload, timeoutMs);
    } catch (err) {
      console.error(`[ONION] error to ${guardNode.ip}:${guardNode.port}:`, err.message);
      throw new TransportError(err.message);
    }
  }

  async _requestTls(guardNode, payload, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const socket = tls.connect({
        host: guardNode.ip,
        port: guardNode.port,
        rejectUnauthorized: false,
        servername: guardNode.ip,
      }, () => {
        const req = `POST /oxen/v3/lsrpc HTTP/1.1\r\nHost: ${guardNode.ip}\r\nContent-Type: application/octet-stream\r\nContent-Length: ${payload.length}\r\nConnection: close\r\n\r\n`;
        socket.write(Buffer.concat([Buffer.from(req, 'utf8'), Buffer.from(payload)]));
      });

      let data = Buffer.alloc(0);
      socket.on('data', (chunk) => {
        data = Buffer.concat([data, chunk]);
      });

      socket.on('end', () => {
        const str = data.toString('utf8');
        const parts = str.split('\r\n\r\n');
        if (parts.length < 2) return reject(new TransportError('invalid http response'));
        const headers = parts[0].split('\r\n');
        const statusLine = headers[0].split(' ');
        const status = parseInt(statusLine[1], 10);
        resolve({ status, body: new Uint8Array(Buffer.from(parts[1], 'binary')) });
      });

      socket.on('error', (err) => reject(new TransportError(err.message)));
      socket.setTimeout(timeoutMs, () => {
        socket.destroy();
        reject(new TransportError('timeout'));
      });
    });
  }

  async seed(host, body, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const socket = tls.connect({
        host,
        port: 4443,
        rejectUnauthorized: false,
        servername: host,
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
        if (parts.length < 2) return reject(new TransportError('invalid http response'));
        const headers = parts[0].split('\r\n');
        const statusLine = headers[0].split(' ');
        const status = parseInt(statusLine[1], 10);
        resolve({ status, body: new Uint8Array(Buffer.from(parts[1], 'binary')) });
      });

      socket.on('error', (err) => {
        console.error(`[SEED] ${host}: ${err.message}`);
        reject(new TransportError(err.message));
      });
      socket.setTimeout(timeoutMs, () => {
        socket.destroy();
        reject(new TransportError('timeout'));
      });
    });
  }

  async probe(guardNode, body, timeoutMs = 10000) {
    return this._requestTls(guardNode, body, timeoutMs);
  }
}
