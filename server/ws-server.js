import { WebSocketServer } from 'ws';
import { UPLINK_TOPICS } from './proto-handler.js';
import { createMp4InitSegmentCache } from './mp4-init-segment-cache.js';

// WebSocket 网关与上行命令白名单校验

const OPEN_STATE = 1;
const VIDEO_MARKER = 0x01;
const MAX_BUFFERED_AMOUNT = 2 * 1024 * 1024;
const DEFAULT_CONFIG = Object.freeze({
  maxPayload: Number.parseInt(process.env.WS_MAX_PAYLOAD || String(64 * 1024), 10),
});

let wss = null;
let commandHandler = null;
let allowedTopicSet = new Set(UPLINK_TOPICS);
const videoInitCache = createMp4InitSegmentCache();

function snapshotState() {
  return {
    listening: Boolean(wss),
    clientCount: wss ? wss.clients.size : 0,
  };
}

function safeSend(ws, data, options = {}) {
  if (!ws || ws.readyState !== OPEN_STATE) return;
  if (ws.bufferedAmount > MAX_BUFFERED_AMOUNT) return;
  try {
    ws.send(data, options, (error) => {
      if (error) {
        console.error(`[WS] 发送失败: ${error.message}`);
      }
    });
  } catch (error) {
    console.error(`[WS] 发送异常: ${error.message}`);
  }
}

function buildVideoPacket(chunk) {
  const payload = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
  const packet = Buffer.allocUnsafe(1 + payload.length);
  packet[0] = VIDEO_MARKER;
  payload.copy(packet, 1);
  return packet;
}

function sendError(ws, code, message) {
  safeSend(ws, JSON.stringify({ type: 'error', code, message, ts: Date.now() }));
}

function validateCommandPayload(message) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) {
    return { ok: false, code: 'bad_request', message: '请求体格式错误' };
  }
  if (message.type !== 'command') {
    return { ok: false, code: 'bad_type', message: '仅支持 command 消息' };
  }
  if (typeof message.topic !== 'string' || message.topic.length === 0) {
    return { ok: false, code: 'bad_topic', message: 'topic 不能为空' };
  }
  if (!allowedTopicSet.has(message.topic)) {
    return { ok: false, code: 'forbidden_topic', message: `不允许的 topic: ${message.topic}` };
  }
  const data = message.data ?? {};
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return { ok: false, code: 'bad_data', message: 'data 必须是对象' };
  }
  return { ok: true, topic: message.topic, data };
}

export function createWsServer(port = 8080, options = {}) {
  if (wss) return wss;

  const maxPayload =
    Number.parseInt(String(options.maxPayload ?? DEFAULT_CONFIG.maxPayload), 10) || DEFAULT_CONFIG.maxPayload;
  const topics =
    Array.isArray(options.allowedTopics) && options.allowedTopics.length > 0
      ? options.allowedTopics
      : UPLINK_TOPICS;

  allowedTopicSet = new Set(topics);
  wss = new WebSocketServer({ port, maxPayload });

  wss.on('error', (error) => {
    console.error(`[WS] 服务器错误: ${error.message}`);
  });

  wss.on('connection', (ws, request) => {
    const remote = request?.socket?.remoteAddress || 'unknown';
    console.log(`[WS] 客户端连接 ${remote} (总计: ${wss.clients.size})`);
    const initSegment = videoInitCache.getInitSegment();

    if (initSegment?.length) {
      safeSend(ws, buildVideoPacket(initSegment), { binary: true });
    }

    ws.on('error', (error) => {
      console.error(`[WS] 客户端错误: ${error.message}`);
    });

    ws.on('message', async (raw, isBinary) => {
      if (isBinary) {
        sendError(ws, 'binary_unsupported', '客户端上行仅支持 JSON 文本');
        return;
      }

      let parsed;
      try {
        parsed = JSON.parse(raw.toString());
      } catch (_) {
        sendError(ws, 'invalid_json', 'JSON 解析失败');
        return;
      }

      const validated = validateCommandPayload(parsed);
      if (!validated.ok) {
        sendError(ws, validated.code, validated.message);
        return;
      }

      if (typeof commandHandler !== 'function') {
        sendError(ws, 'service_unavailable', '命令通道未就绪');
        return;
      }

      try {
        const accepted = await Promise.resolve(commandHandler(validated.topic, validated.data, ws));
        if (accepted === false) {
          sendError(ws, 'command_rejected', '命令被拒绝');
        }
      } catch (error) {
        console.error(`[WS] 命令处理异常 [${validated.topic}]: ${error.message}`);
        sendError(ws, 'command_failed', '命令处理失败');
      }
    });

    ws.on('close', () => {
      console.log(`[WS] 客户端断开 (剩余: ${wss ? wss.clients.size : 0})`);
    });
  });

  console.log(`[WS] 服务器启动 ws://0.0.0.0:${port}`);
  return wss;
}

function broadcastJson(payload) {
  if (!wss) return;
  const message = JSON.stringify(payload);
  for (const ws of wss.clients) {
    safeSend(ws, message);
  }
}

export function broadcastData(topic, data) {
  broadcastJson({ type: 'data', topic, data });
}

export function broadcastStatus(status) {
  broadcastJson({ type: 'status', ...status });
}

export function broadcastVideo(chunk) {
  if (!wss) return;
  const payload = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
  videoInitCache.observe(payload);
  const packet = buildVideoPacket(payload);
  for (const ws of wss.clients) {
    safeSend(ws, packet, { binary: true });
  }
}

export function onCommand(callback) {
  commandHandler = typeof callback === 'function' ? callback : null;
}

export function getState() {
  return snapshotState();
}

export async function closeWs() {
  const target = wss;
  wss = null;
  videoInitCache.reset();

  if (!target) return;

  for (const ws of target.clients) {
    try {
      ws.close(1001, 'server shutdown');
    } catch (error) {
      console.error(`[WS] 关闭客户端失败: ${error.message}`);
    }
  }

  await new Promise((resolve) => {
    let settled = false;
    const finalize = () => {
      if (settled) return;
      settled = true;
      target.removeAllListeners();
      resolve();
    };

    const timer = setTimeout(finalize, 1000);
    target.close(() => {
      clearTimeout(timer);
      finalize();
    });
  });
}
