# SesLeys

Librería modular para **Node.js (`>= 18.0.0`)** inspirada en **Baileys** para crear bots, automatizaciones e integraciones orientadas a **Session Messenger**.

Compatible nativamente con **ESM (`import`)**.

- **Autor / Creador:** [Dev-FelixOfc](https://github.com/Dev-FelixOfc)
- **Licencia:** MIT
- **Entorno:** Node.js `>= 18.0.0`

## Bienvenida

Bienvenido a **SesLeys**. Esta librería nace con el objetivo de ofrecer una experiencia sencilla, modular y orientada a eventos para desarrollar bots de Session sin tener que lidiar directamente con el protocolo, la criptografía ni el enrutamiento onion.

La idea es que tú, como desarrollador, solo tengas que instanciar un cliente, escuchar eventos (`message`, `ready`, `disconnected`, `error`) y responder usando métodos intuitivos como `message.reply()` o `client.sendMessage()`.

## ¿Qué es SesLeys?

SesLeys es una librería para programadores. No es una aplicación web ni una copia de Session Web. Su propósito es abstraer la complejidad del protocolo de Session y exponer una API limpia para construir bots.

### Regla fundamental: no crear cuentas

SesLeys **no crea cuentas nuevas**. La cuenta debe existir previamente en Session. El desarrollador debe proporcionar las credenciales de una cuenta existente mediante un archivo `.env` o un archivo de configuración.

Datos necesarios:

- Frase de recuperación de Session (13 palabras).
- Contraseña local de la aplicación o almacenamiento.

## Instalación

```nodejs
npm install sesleys
```

## Configuración

Crea un archivo `.env` en la raíz de tu proyecto:

```.env
SESSION_MNEMONIC="palabra1 palabra2 palabra3 palabra4 palabra5 palabra6 palabra7 palabra8 palabra9 palabra10 palabra11 palabra12 palabra13"
SESSION_PASSWORD="tu_contraseña_local"
SESSION_POLL_INTERVAL=3000
```

No subas el archivo `.env` a tu repositorio.

## Inicio rápido

```javascript
import 'dotenv/config';
import { SessionClient, Identity, FileVaultStorage } from 'sesleys';

async function main() {
  const mnemonic = process.env.SESSION_MNEMONIC;
  const password = process.env.SESSION_PASSWORD;

  const storage = new FileVaultStorage('./sessions/vault.json');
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
    pollIntervalMs: Number(process.env.SESSION_POLL_INTERVAL ?? 3000)
  });

  client.on('ready', () => {
    console.log('SesLeys conectado y listo.');
  });

  client.on('message', async (message) => {
    console.log(`[${message.chat}] ${message.sender}: ${message.body}`);

    if (message.body === '!ping') {
      await message.reply('Pong!');
    }
  });

  await client.connect();
}

main().catch(console.error);
```

## Arquitectura

```gdt
sesleys/
├── src/
│   ├── index.js
│   ├── client/
│   │   └── client.js
│   ├── core/
│   │   ├── bytes.js
│   │   ├── identity.js
│   │   ├── keys.js
│   │   ├── messages.js
│   │   ├── mnemonic.js
│   │   ├── mnemonic-english.json
│   │   ├── sodium.js
│   │   ├── sqlite-storage.js
│   │   ├── vault.js
│   │   └── net/
│   │       ├── network.js
│   │       ├── onion.js
│   │       ├── transport.js
│   │       └── types.js
├── examples/
│   └── basic-bot.js
├── package.json
└── README.md
```

## Guía de la API

### `Identity`

Gestiona la identidad de Session a partir de la frase de recuperación y la contraseña local.

- `Identity.fromMnemonic(mnemonic, password, kdfOptions?)`: crea una identidad a partir de la frase y devuelve `{ identity, vault }`.
- `Identity.unlock(vault, password)`: desbloquea una identidad existente desde un vault.
- `identity.sessionId`: identificador de la cuenta (`05` + clave pública X25519 en hex).
- `identity.destroy()`: borra las claves de la memoria.

### `FileVaultStorage`

Almacena el vault en un archivo JSON.

- `new FileVaultStorage(filePath)`
- `load()`: carga el vault o devuelve `null`.
- `save(vault)`: guarda el vault.
- `exists()`: comprueba si existe.
- `destroy()`: elimina el archivo.

### `SqliteStorage`

Almacena el vault y otros datos en SQLite usando `better-sqlite3`.

- `new SqliteStorage(dbPath)`
- `loadVault()`
- `saveVault(vault)`
- `destroyVault()`
- `get(key)`
- `set(key, value)`
- `delete(key)`
- `close()`

### `SessionClient`

Cliente principal de SesLeys.

#### Constructor

```javascript
new SessionClient({
  identity,
  transport,
  pollIntervalMs
})
```

| Opción | Tipo | Por defecto | Descripción |
| :--- | :--- | :--- | :--- |
| `identity` | `Object` | — | Identidad derivada de `Identity`. |
| `transport` | `Object` | `TcpTransport` | Transporte de red. |
| `pollIntervalMs` | `number` | `3000` | Intervalo de polling de mensajes. |

#### Métodos

- `await client.connect()`: inicializa la red, construye rutas onion y empieza el polling.
- `await client.disconnect(reason?)`: desconecta y detiene el polling.
- `await client.sendMessage(chatId, content)`: envía un mensaje a `chatId`. `content` puede ser string o `{ text }`.

#### Eventos

- `ready`: emitido cuando el cliente está conectado.
- `disconnected`: emitido al desconectarse.
- `message`: emitido al recibir un mensaje nuevo.
- `message_received`: alias de `message`.
- `error`: emitido ante errores controlados.
- `log`: emitido con `{ level, msg }`.

### Objeto `Message`

- `message.id`
- `message.sender`
- `message.chat`
- `message.body`
- `message.type`
- `message.timestamp`
- `message.raw`
- `await message.reply(content)`

## Almacenamiento

SesLeys incluye dos backends:

- `FileVaultStorage`: JSON en disco.
- `SqliteStorage`: SQLite mediante `better-sqlite3`.

Ambos vienen incluidos como dependencias de la librería, por lo que el usuario no necesita instalar SQLite por separado si quiere usarlo en su bot.

## Seguridad

- No imprimas credenciales en consola.
- No subas el archivo `.env` al repositorio.
- No guardes la frase de recuperación en texto plano.
- La contraseña local se usa para derivar la clave que cifra el seed.

## Licencia

MIT

## Créditos

Desarrollado y diseñado por **[Dev-FelixOfc](https://github.com/Dev-FelixOfc)**.

Las contribuciones, reportes de errores y nuevos adaptadores de transporte son bienvenidos respetando la arquitectura modular y las políticas de uso responsable de la plataforma.
