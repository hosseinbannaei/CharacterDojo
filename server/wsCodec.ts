import crypto from 'node:crypto';
import type http from 'node:http';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PAYLOAD_BYTES = 64 * 1024; // 64 KB

const OPCODE_CONTINUATION = 0x0;
const OPCODE_TEXT = 0x1;
const OPCODE_BINARY = 0x2;
const OPCODE_CLOSE = 0x8;
const OPCODE_PING = 0x9;
const OPCODE_PONG = 0xa;

export interface WsSocket {
  readonly readyState: 'open' | 'closing' | 'closed';
  readonly path: string;
  send(data: string): void;
  ping(payload?: Buffer): void;
  close(code?: number, reason?: string): void;
  on(event: 'message', listener: (text: string) => void): void;
  on(event: 'close', listener: (code: number, reason: string) => void): void;
  on(event: 'error', listener: (err: Error) => void): void;
}

export interface WsServerOptions {
  path?: string;
  maxPayloadBytes?: number;
}

function encodeFrame(opcode: number, payload: Buffer): Buffer {
  const len = payload.length;
  let header: Buffer;

  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  return Buffer.concat([header, payload]);
}

function buildClosePayload(code: number, reason?: string): Buffer {
  const reasonBuf = reason ? Buffer.from(reason, 'utf8') : Buffer.alloc(0);
  const out = Buffer.allocUnsafe(2 + reasonBuf.length);
  out.writeUInt16BE(code, 0);
  if (reasonBuf.length > 0) {
    reasonBuf.copy(out, 2);
  }
  return out;
}

export function attachWsServer(
  httpServer: http.Server,
  onSocket: (ws: WsSocket, req: http.IncomingMessage) => void,
  options: WsServerOptions = {},
): () => void {
  const expectedPath = options.path ?? '/ws';
  const maxPayload = options.maxPayloadBytes ?? MAX_PAYLOAD_BYTES;

  const onUpgrade = (
    req: http.IncomingMessage,
    rawSocket: http.OutgoingMessage extends never ? never : NodeJS.ReadWriteStream & {
      write(chunk: Buffer | string): boolean;
      end(chunk?: Buffer | string): void;
      destroy(err?: Error): void;
      on(event: string, listener: (...args: unknown[]) => void): unknown;
    },
    head: Buffer,
  ) => {
    const reqUrl = new URL(req.url ?? '/', 'http://localhost');
    if (reqUrl.pathname !== expectedPath) {
      rawSocket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      rawSocket.end();
      return;
    }

    const upgradeHeader = String(req.headers.upgrade ?? '').toLowerCase();
    const key = req.headers['sec-websocket-key'];
    if (upgradeHeader !== 'websocket' || typeof key !== 'string' || key.length === 0) {
      rawSocket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      rawSocket.end();
      return;
    }

    const accept = crypto
      .createHash('sha1')
      .update(key + WS_GUID)
      .digest('base64');

    rawSocket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '',
        '',
      ].join('\r\n'),
    );

    let readyState: 'open' | 'closing' | 'closed' = 'open';
    const messageListeners: Array<(text: string) => void> = [];
    const closeListeners: Array<(code: number, reason: string) => void> = [];
    const errorListeners: Array<(err: Error) => void> = [];

    let buffer: Buffer = Buffer.alloc(0);
    let fragmentedChunks: Buffer[] = [];
    let fragmentedOpcode: number | null = null;
    let fragmentedBytes = 0;

    const emitError = (err: Error) => {
      for (const listener of errorListeners) {
        listener(err);
      }
    };

    const emitClose = (code: number, reason: string) => {
      if (readyState === 'closed') return;
      readyState = 'closed';
      for (const listener of closeListeners) {
        listener(code, reason);
      }
    };

    const sendRaw = (frame: Buffer) => {
      if (readyState !== 'open') return;
      try {
        rawSocket.write(frame);
      } catch (err) {
        emitError(err instanceof Error ? err : new Error(String(err)));
      }
    };

    const closeWith = (code: number, reason = '') => {
      if (readyState === 'closed') return;
      if (readyState === 'open') {
        readyState = 'closing';
        try {
          rawSocket.write(encodeFrame(OPCODE_CLOSE, buildClosePayload(code, reason)));
        } catch {
          // Ignore write errors while closing
        }
      }
      try {
        rawSocket.end();
      } catch {
        // Ignore end errors
      }
      emitClose(code, reason);
    };

    const handleFrame = (fin: boolean, opcode: number, payload: Buffer) => {
      // Control frames (ping, pong, close) must not be fragmented
      if (opcode === OPCODE_CLOSE) {
        const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1000;
        const reason = payload.length > 2 ? payload.subarray(2).toString('utf8') : '';
        closeWith(code, reason);
        return;
      }

      if (opcode === OPCODE_PING) {
        if (readyState === 'open') {
          sendRaw(encodeFrame(OPCODE_PONG, payload));
        }
        return;
      }

      if (opcode === OPCODE_PONG) {
        return;
      }

      if (opcode === OPCODE_BINARY) {
        closeWith(1003, 'Binary frames not supported');
        return;
      }

      if (opcode === OPCODE_TEXT) {
        if (fragmentedOpcode !== null) {
          closeWith(1002, 'Unexpected new text frame during fragmentation');
          return;
        }
        if (fin) {
          const text = payload.toString('utf8');
          for (const listener of messageListeners) {
            listener(text);
          }
        } else {
          fragmentedOpcode = OPCODE_TEXT;
          fragmentedChunks = [payload];
          fragmentedBytes = payload.length;
        }
        return;
      }

      if (opcode === OPCODE_CONTINUATION) {
        if (fragmentedOpcode !== OPCODE_TEXT) {
          closeWith(1002, 'Unexpected continuation frame');
          return;
        }
        fragmentedBytes += payload.length;
        if (fragmentedBytes > maxPayload) {
          closeWith(1009, 'Payload too large');
          return;
        }
        fragmentedChunks.push(payload);
        if (fin) {
          const full = Buffer.concat(fragmentedChunks, fragmentedBytes);
          fragmentedChunks = [];
          fragmentedOpcode = null;
          fragmentedBytes = 0;
          const text = full.toString('utf8');
          for (const listener of messageListeners) {
            listener(text);
          }
        }
        return;
      }

      closeWith(1002, `Unsupported opcode ${opcode}`);
    };

    const parseBuffer = () => {
      while (readyState === 'open' && buffer.length >= 2) {
        const b0 = buffer[0]!;
        const b1 = buffer[1]!;
        const fin = (b0 & 0x80) !== 0;
        const opcode = b0 & 0x0f;
        const masked = (b1 & 0x80) !== 0;
        let payloadLen = b1 & 0x7f;
        let offset = 2;

        if (!masked) {
          closeWith(1002, 'Client frames must be masked');
          return;
        }

        if (payloadLen === 126) {
          if (buffer.length < 4) return;
          payloadLen = buffer.readUInt16BE(2);
          offset = 4;
        } else if (payloadLen === 127) {
          if (buffer.length < 10) return;
          const bigLen = buffer.readBigUInt64BE(2);
          if (bigLen > BigInt(maxPayload)) {
            closeWith(1009, 'Payload too large');
            return;
          }
          payloadLen = Number(bigLen);
          offset = 10;
        }

        if (payloadLen > maxPayload) {
          closeWith(1009, 'Payload too large');
          return;
        }

        const totalFrameLen = offset + 4 + payloadLen;
        if (buffer.length < totalFrameLen) {
          return;
        }

        const maskKey = buffer.subarray(offset, offset + 4);
        const rawPayload = buffer.subarray(offset + 4, totalFrameLen);
        const unmasked = Buffer.allocUnsafe(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          unmasked[i] = rawPayload[i]! ^ maskKey[i & 3]!;
        }

        buffer = buffer.subarray(totalFrameLen);
        handleFrame(fin, opcode, unmasked);
      }
    };

    const onData = (chunk: unknown) => {
      if (readyState !== 'open') return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
      buffer = buffer.length === 0 ? buf : Buffer.concat([buffer, buf]);
      parseBuffer();
    };

    rawSocket.on('data', onData);
    rawSocket.on('close', () => emitClose(1006, 'Socket closed'));
    rawSocket.on('error', (err: unknown) => {
      const error = err instanceof Error ? err : new Error(String(err));
      emitError(error);
      emitClose(1006, error.message);
    });

    const ws: WsSocket = {
      get readyState() {
        return readyState;
      },
      get path() {
        return reqUrl.pathname;
      },
      send(data: string) {
        if (readyState !== 'open') return;
        const payload = Buffer.from(data, 'utf8');
        if (payload.length > maxPayload) {
          emitError(new Error(`Outgoing payload exceeds ${maxPayload} bytes`));
          return;
        }
        sendRaw(encodeFrame(OPCODE_TEXT, payload));
      },
      ping(payload?: Buffer) {
        sendRaw(encodeFrame(OPCODE_PING, payload ?? Buffer.alloc(0)));
      },
      close(code = 1000, reason = '') {
        closeWith(code, reason);
      },
      on(event: string, listener: (...args: unknown[]) => void) {
        if (event === 'message') {
          messageListeners.push(listener as (text: string) => void);
        } else if (event === 'close') {
          closeListeners.push(listener as (code: number, reason: string) => void);
        } else if (event === 'error') {
          errorListeners.push(listener as (err: Error) => void);
        }
      },
    };

    onSocket(ws, req);

    if (head && head.length > 0) {
      onData(head);
    }
  };

  httpServer.on('upgrade', onUpgrade as unknown as (...args: unknown[]) => void);

  return () => {
    httpServer.off('upgrade', onUpgrade as unknown as (...args: unknown[]) => void);
  };
}
