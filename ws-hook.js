(function () {
  "use strict";

  const textDecoder = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8") : null;

  function decodeUtf8(bytes, start, end) {
    const slice = bytes.subarray(start, end);
    if (textDecoder) {
      return textDecoder.decode(slice);
    }
    let out = "";
    for (let i = 0; i < slice.length; i++) {
      const b1 = slice[i];
      if (b1 < 0x80) {
        out += String.fromCharCode(b1);
      } else if ((b1 & 0xe0) === 0xc0 && i + 1 < slice.length) {
        out += String.fromCharCode(((b1 & 0x1f) << 6) | (slice[++i] & 0x3f));
      } else if ((b1 & 0xf0) === 0xe0 && i + 2 < slice.length) {
        out += String.fromCharCode(
          ((b1 & 0x0f) << 12) | ((slice[++i] & 0x3f) << 6) | (slice[++i] & 0x3f)
        );
      } else if ((b1 & 0xf8) === 0xf0 && i + 3 < slice.length) {
        const cp =
          ((b1 & 0x07) << 18) |
          ((slice[++i] & 0x3f) << 12) |
          ((slice[++i] & 0x3f) << 6) |
          (slice[++i] & 0x3f);
        out += String.fromCodePoint(cp);
      }
    }
    return out;
  }

  function decodeMsgpack(input) {
    let bytes;
    if (input instanceof ArrayBuffer) {
      bytes = new Uint8Array(input);
    } else if (ArrayBuffer.isView(input)) {
      bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    } else if (Array.isArray(input)) {
      bytes = Uint8Array.from(input);
    } else {
      throw new TypeError("Expected ArrayBuffer or TypedArray for MessagePack decode");
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let offset = 0;

    function ensure(n) {
      if (offset + n > bytes.length) {
        throw new RangeError("Unexpected end of MessagePack buffer");
      }
    }

    function readUint8() {
      ensure(1);
      return bytes[offset++];
    }

    function readInt8() {
      ensure(1);
      const v = view.getInt8(offset);
      offset += 1;
      return v;
    }

    function readUint16() {
      ensure(2);
      const v = view.getUint16(offset, false);
      offset += 2;
      return v;
    }

    function readInt16() {
      ensure(2);
      const v = view.getInt16(offset, false);
      offset += 2;
      return v;
    }

    function readUint32() {
      ensure(4);
      const v = view.getUint32(offset, false);
      offset += 4;
      return v;
    }

    function readInt32() {
      ensure(4);
      const v = view.getInt32(offset, false);
      offset += 4;
      return v;
    }

    function readUint64() {
      ensure(8);
      if (typeof view.getBigUint64 === "function") {
        const big = view.getBigUint64(offset, false);
        offset += 8;
        return big <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(big) : big.toString();
      }
      const hi = view.getUint32(offset, false);
      const lo = view.getUint32(offset + 4, false);
      offset += 8;
      return hi * 4294967296 + lo;
    }

    function readInt64() {
      ensure(8);
      if (typeof view.getBigInt64 === "function") {
        const big = view.getBigInt64(offset, false);
        offset += 8;
        return big >= BigInt(-Number.MAX_SAFE_INTEGER) && big <= BigInt(Number.MAX_SAFE_INTEGER)
          ? Number(big)
          : big.toString();
      }
      const hi = view.getInt32(offset, false);
      const lo = view.getUint32(offset + 4, false);
      offset += 8;
      return hi * 4294967296 + lo;
    }

    function readFloat32() {
      ensure(4);
      const v = view.getFloat32(offset, false);
      offset += 4;
      return v;
    }

    function readFloat64() {
      ensure(8);
      const v = view.getFloat64(offset, false);
      offset += 8;
      return v;
    }

    function readStr(len) {
      ensure(len);
      const str = decodeUtf8(bytes, offset, offset + len);
      offset += len;
      return str;
    }

    function readBin(len) {
      ensure(len);
      const out = new Uint8Array(bytes.subarray(offset, offset + len));
      offset += len;
      return out;
    }

    function readExt(len) {
      const extType = readInt8();
      const data = readBin(len);
      return { __msgpackExtType: extType, data };
    }

    function readArray(len) {
      const arr = new Array(len);
      for (let i = 0; i < len; i++) {
        arr[i] = readValue();
      }
      return arr;
    }

    function readMap(len) {
      const obj = {};
      for (let i = 0; i < len; i++) {
        const rawKey = readValue();
        const key = rawKey === null || rawKey === undefined ? "" : String(rawKey);
        const val = readValue();
        if (key === "__proto__") {
          Object.defineProperty(obj, key, {
            value: val,
            enumerable: true,
            configurable: true,
            writable: true
          });
        } else {
          obj[key] = val;
        }
      }
      return obj;
    }

    function readValue() {
      const b = readUint8();

      // Positive fixint
      if (b <= 0x7f) return b;
      // Fixmap
      if (b >= 0x80 && b <= 0x8f) return readMap(b & 0x0f);
      // Fixarray
      if (b >= 0x90 && b <= 0x9f) return readArray(b & 0x0f);
      // Fixstr
      if (b >= 0xa0 && b <= 0xbf) return readStr(b & 0x1f);
      // Negative fixint
      if (b >= 0xe0) return b - 256;

      switch (b) {
        case 0xc0:
          return null;
        case 0xc1:
          return undefined;
        case 0xc2:
          return false;
        case 0xc3:
          return true;
        case 0xc4:
          return readBin(readUint8());
        case 0xc5:
          return readBin(readUint16());
        case 0xc6:
          return readBin(readUint32());
        case 0xc7:
          return readExt(readUint8());
        case 0xc8:
          return readExt(readUint16());
        case 0xc9:
          return readExt(readUint32());
        case 0xca:
          return readFloat32();
        case 0xcb:
          return readFloat64();
        case 0xcc:
          return readUint8();
        case 0xcd:
          return readUint16();
        case 0xce:
          return readUint32();
        case 0xcf:
          return readUint64();
        case 0xd0:
          return readInt8();
        case 0xd1:
          return readInt16();
        case 0xd2:
          return readInt32();
        case 0xd3:
          return readInt64();
        case 0xd4:
          return readExt(1);
        case 0xd5:
          return readExt(2);
        case 0xd6:
          return readExt(4);
        case 0xd7:
          return readExt(8);
        case 0xd8:
          return readExt(16);
        case 0xd9:
          return readStr(readUint8());
        case 0xda:
          return readStr(readUint16());
        case 0xdb:
          return readStr(readUint32());
        case 0xdc:
          return readArray(readUint16());
        case 0xdd:
          return readArray(readUint32());
        case 0xde:
          return readMap(readUint16());
        case 0xdf:
          return readMap(readUint32());
        default:
          throw new Error(`Unsupported MessagePack prefix byte: 0x${b.toString(16)}`);
      }
    }

    return readValue();
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { decodeMsgpack };
  }

  if (typeof window === "undefined" || typeof window.WebSocket !== "function") {
    return;
  }

  if (window.__colonistWsHookInstalled) {
    return;
  }
  window.__colonistWsHookInstalled = true;

  const MAX_QUEUE = 600;
  let bridgeReady = false;
  let pendingQueue = [];
  let latestFirstGameState = null;
  let latestBuildGame = null;
  let socketsSeen = 0;
  let binaryFramesDecoded = 0;
  let gameFramesCaptured = 0;

  function emitToContentScript(envelope) {
    try {
      window.postMessage(envelope, window.location.origin);
    } catch (_err) {
      // Ignore postMessage serialization edge cases
    }
  }

  function emitHookAck() {
    emitToContentScript({
      __colonistReplayAck: true,
      socketsSeen,
      binaryFramesDecoded,
      gameFramesCaptured
    });
  }

  function enqueueOrEmit(id, data) {
    gameFramesCaptured += 1;
    const envelope = {
      __colonistReplayMsg: true,
      ts: Date.now(),
      url: window.location.href,
      id: Number(id),
      data
    };

    const subType = data && typeof data === "object" ? Number(data.type) : NaN;
    if (Number(id) === 130) {
      if (subType === 1) latestFirstGameState = envelope;
      if (subType === 4) latestBuildGame = envelope;
    }

    if (bridgeReady) {
      emitToContentScript(envelope);
      return;
    }

    pendingQueue.push(envelope);
    if (pendingQueue.length > MAX_QUEUE) {
      const trimmed = pendingQueue.slice(pendingQueue.length - (MAX_QUEUE - 2));
      const preserved = [];
      if (latestFirstGameState && !trimmed.includes(latestFirstGameState)) {
        preserved.push(latestFirstGameState);
      }
      if (latestBuildGame && !trimmed.includes(latestBuildGame)) {
        preserved.push(latestBuildGame);
      }
      pendingQueue = preserved.concat(trimmed);
    }
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    if (!event.data || !event.data.__colonistReplayReady) return;
    emitHookAck();
    if (bridgeReady) return;
    bridgeReady = true;
    const queued = pendingQueue;
    pendingQueue = [];
    for (const msg of queued) {
      emitToContentScript(msg);
    }
  });

  function processBinaryFrame(buf) {
    const decoded = decodeMsgpack(buf);
    binaryFramesDecoded += 1;
    const msgId = decoded && typeof decoded === "object" ? Number(decoded.id) : NaN;
    if (msgId === 130 || msgId === 137) {
      enqueueOrEmit(msgId, decoded.data);
    }
  }

  function inspectIncomingPayload(rawData) {
    try {
      if (rawData instanceof ArrayBuffer || ArrayBuffer.isView(rawData)) {
        processBinaryFrame(rawData);
      } else if (typeof Blob !== "undefined" && rawData instanceof Blob) {
        rawData
          .arrayBuffer()
          .then((buf) => {
            processBinaryFrame(buf);
          })
          .catch(() => {});
      }
    } catch (_err) {
      // Ignore non-msgpack, JSON text handshake frames, or malformed frames safely
    }
  }

  const NativeWebSocket = window.WebSocket;
  const HookedWebSocket = new Proxy(NativeWebSocket, {
    construct(target, args, newTarget) {
      const ws = Reflect.construct(target, args, newTarget || target);
      socketsSeen += 1;
      ws.addEventListener("message", (event) => {
        inspectIncomingPayload(event.data);
      });
      if (bridgeReady) {
        emitHookAck();
      }
      return ws;
    }
  });

  window.WebSocket = HookedWebSocket;
})();
