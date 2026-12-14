import 'dotenv/config';
import { SessionClient, Identity, FileVaultStorage, SqliteStorage } from 'sesleys';
import fs from 'fs/promises';

async function main() {
  const mnemonic = process.env.SESSION_MNEMONIC;
  const password = process.env.SESSION_PASSWORD;
  const pollInterval = Number(process.env.SESSION_POLL_INTERVAL ?? 3000);

  if (!mnemonic || !password) {
    throw new Error('SESSION_MNEMONIC and SESSION_PASSWORD are required');
  }

  const vaultPath = './sessions/vault.json';
  const storage = new FileVaultStorage(vaultPath);
  const existing = await storage.load();

  let identity;
  if (existing) {
    identity = await Identity.unlock(existing, password);
  } else {
    const created = await Identity.fromMnemonic(mnemonic, password);
    identity = created.identity;
    await storage.save(created.vault);
  }

  const client = new SessionClient({
    identity: identity.identity,
    pollIntervalMs: pollInterval
  });

  client.on('ready', () => {
    console.log('✅ SesLeys conectado y listo.');
  });

  client.on('disconnected', ({ meta }) => {
    console.log('Desconectado:', meta);
  });

  client.on('error', (err) => {
    console.error('Error:', err.message);
  });

  client.on('message', async (message) => {
    console.log(`[${message.chat}] ${message.sender}: ${message.body}`);

    if (message.body === '!ping') {
      await message.reply('🏓 Pong!');
    }
  });

  await client.connect();

  setInterval(() => {
    process.stdout.write('');
  }, 1000 * 60 * 60);
}

main().catch(err => {
  console.error('Error al iniciar el bot:', err);
});
