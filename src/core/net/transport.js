import https from 'https';
import { TransportError } from './types.js';

export class TcpTransport {
  async snodeRpc(targetNode, method, params, timeoutMs = 10000) {
    const url = `https://${targetNode.ip}:${targetNode.port}/storage_rpc/v1`;
    const body = JSON.stringify({
      jsonrpc: '2.0',
      method,
      params,
    });

    return new Promise((resolve, reject) => {
      const req = https.request(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'WhatsApp',
          'Accept-Language': 'en-us',
          'Content-Length': Buffer.byteLength(body),
        },
        rejectUnauthorized: false,
        timeout: timeoutMs,
      }, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            body: new Uint8Array(Buffer.from(data, 'utf8')),
            text: data,
          });
        });
      });

      req.on('error', (err) => reject(new TransportError(err.message)));
      req.on('timeout', () => {
        req.destroy();
        reject(new TransportError('timeout'));
      });

      req.write(body);
      req.end();
    });
  }

  async seed(host, body, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const bodyStr = Buffer.from(body).toString('utf8');
      const req = https.request(`https://${host}:4443/json_rpc`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'WhatsApp',
          'Accept-Language': 'en-us',
          'Content-Length': Buffer.byteLength(bodyStr),
        },
        rejectUnauthorized: false,
        timeout: timeoutMs,
      }, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            body: new Uint8Array(Buffer.from(data, 'utf8')),
          });
        });
      });

      req.on('error', (err) => reject(new TransportError(err.message)));
      req.on('timeout', () => {
        req.destroy();
        reject(new TransportError('timeout'));
      });

      req.write(bodyStr);
      req.end();
    });
  }
}
