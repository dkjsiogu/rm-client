import dgram from 'node:dgram';

// UDP 视频分片接收与帧重组

const DEFAULT_CONFIG = Object.freeze({
  port: Number.parseInt(process.env.UDP_PORT || '3334', 10),
  host: process.env.UDP_BIND_HOST || '0.0.0.0',
  allowedSource: process.env.UDP_ALLOWED_SOURCE || '192.168.12.1',
  frameTimeoutMs: Number.parseInt(process.env.UDP_FRAME_TIMEOUT_MS || '2000', 10),
  maxBufferedFrames: Number.parseInt(process.env.UDP_MAX_BUFFERED_FRAMES || '64', 10),
  maxFrameBytes: Number.parseInt(process.env.UDP_MAX_FRAME_BYTES || String(6 * 1024 * 1024), 10),
  maxSlicesPerFrame: Number.parseInt(process.env.UDP_MAX_SLICES_PER_FRAME || '4096', 10),
  healthyGapMs: Number.parseInt(process.env.UDP_HEALTHY_GAP_MS || '3000', 10),
  cleanupIntervalMs: Number.parseInt(process.env.UDP_CLEANUP_INTERVAL_MS || '500', 10),
});

let socket = null;
let onFrameCallback = null;
let onStatusCallback = null;
let cleanupTimer = null;
let config = { ...DEFAULT_CONFIG };

const frameBuffer = new Map();
let isBound = false;
let lastPacketAt = 0;
let droppedPackets = 0;
let droppedFrames = 0;

function snapshotState() {
  const age = lastPacketAt > 0 ? Date.now() - lastPacketAt : Number.POSITIVE_INFINITY;
  return {
    bound: isBound,
    healthy: isBound && age <= config.healthyGapMs,
    lastPacketAt,
    bufferedFrames: frameBuffer.size,
    droppedPackets,
    droppedFrames,
    port: config.port,
    host: config.host,
  };
}

function emitStatus(extra = {}) {
  if (typeof onStatusCallback === 'function') {
    onStatusCallback({ ...snapshotState(), ...extra });
  }
}

function dropFrame(frameId, reason = '') {
  if (frameBuffer.delete(frameId)) {
    droppedFrames += 1;
    if (reason) {
      console.warn(`[UDP] 丢弃帧 ${frameId}: ${reason}`);
    }
  }
}

function evictOldestFrame() {
  let oldestId = null;
  let oldestTime = Number.POSITIVE_INFINITY;

  for (const [id, frame] of frameBuffer.entries()) {
    if (frame.updatedAt < oldestTime) {
      oldestTime = frame.updatedAt;
      oldestId = id;
    }
  }

  if (oldestId !== null) {
    dropFrame(oldestId, '缓存超限');
  }
}

function tryAssembleFrame(frameId, frame) {
  if (frame.receivedBytes !== frame.totalBytes) return;

  const orderedSlices = Array.from(frame.slices.entries()).sort((a, b) => a[0] - b[0]);
  const chunks = orderedSlices.map(([, chunk]) => chunk);
  const completeFrame = Buffer.concat(chunks, frame.totalBytes);
  frameBuffer.delete(frameId);

  if (completeFrame.length !== frame.totalBytes) {
    droppedFrames += 1;
    console.warn(`[UDP] 丢弃帧 ${frameId}: 重组长度不一致`);
    emitStatus();
    return;
  }

  if (typeof onFrameCallback === 'function') {
    onFrameCallback(completeFrame, frameId);
  }
}

function ingestPacket(msg) {
  if (msg.length < 9) {
    droppedPackets += 1;
    return;
  }

  const frameId = msg.readUInt16BE(0);
  const sliceId = msg.readUInt16BE(2);
  const totalBytes = msg.readUInt32BE(4);
  const payload = msg.subarray(8);

  if (totalBytes <= 0 || totalBytes > config.maxFrameBytes || payload.length === 0) {
    droppedPackets += 1;
    return;
  }

  const ts = Date.now();
  lastPacketAt = ts;

  let frame = frameBuffer.get(frameId);
  if (!frame) {
    if (frameBuffer.size >= config.maxBufferedFrames) {
      evictOldestFrame();
    }
    frame = {
      totalBytes,
      receivedBytes: 0,
      slices: new Map(),
      createdAt: ts,
      updatedAt: ts,
    };
    frameBuffer.set(frameId, frame);
  } else if (frame.totalBytes !== totalBytes) {
    droppedPackets += 1;
    dropFrame(frameId, 'totalBytes 不一致');
    emitStatus();
    return;
  }

  frame.updatedAt = ts;

  if (!frame.slices.has(sliceId)) {
    if (frame.slices.size >= config.maxSlicesPerFrame) {
      droppedPackets += 1;
      dropFrame(frameId, `分片数超过上限 ${config.maxSlicesPerFrame}`);
      emitStatus();
      return;
    }
    frame.slices.set(sliceId, payload);
    frame.receivedBytes += payload.length;
  }

  if (frame.receivedBytes > frame.totalBytes) {
    droppedPackets += 1;
    dropFrame(frameId, '累计字节超过 totalBytes');
    emitStatus();
    return;
  }

  tryAssembleFrame(frameId, frame);
}

function cleanupFrames() {
  const ts = Date.now();
  for (const [frameId, frame] of frameBuffer.entries()) {
    if (ts - frame.updatedAt > config.frameTimeoutMs) {
      dropFrame(frameId, '分片超时');
    }
  }

  while (frameBuffer.size > config.maxBufferedFrames) {
    evictOldestFrame();
  }

  emitStatus();
}

export function createUdpReceiver(customConfig = {}) {
  if (socket) return socket;

  config = {
    ...DEFAULT_CONFIG,
    ...customConfig,
    port: Number.parseInt(String(customConfig.port ?? DEFAULT_CONFIG.port), 10) || DEFAULT_CONFIG.port,
  };

  frameBuffer.clear();
  droppedPackets = 0;
  droppedFrames = 0;
  lastPacketAt = 0;
  isBound = false;

  socket = dgram.createSocket('udp4');

  socket.on('listening', () => {
    isBound = true;
    try {
      socket.setRecvBufferSize(20 * 1024 * 1024);
    } catch (error) {
      console.warn(`[UDP] 设置接收缓冲失败: ${error.message}`);
    }
    const address = socket.address();
    console.log(`[UDP] 监听 ${address.address}:${address.port}`);
    emitStatus({ phase: 'listening' });
  });

  socket.on('message', (msg, rinfo) => {
    if (config.allowedSource && rinfo.address !== config.allowedSource) {
      droppedPackets += 1;
      return;
    }
    ingestPacket(msg);
  });

  socket.on('error', (error) => {
    console.error(`[UDP] 错误: ${error.message}`);
    emitStatus({ phase: 'error', error: error.message });
  });

  socket.on('close', () => {
    isBound = false;
    emitStatus({ phase: 'closed' });
  });

  socket.bind(config.port, config.host);

  cleanupTimer = setInterval(cleanupFrames, config.cleanupIntervalMs);
  if (typeof cleanupTimer.unref === 'function') {
    cleanupTimer.unref();
  }

  return socket;
}

export function onFrame(callback) {
  onFrameCallback = typeof callback === 'function' ? callback : null;
}

export function onStatus(callback) {
  onStatusCallback = typeof callback === 'function' ? callback : null;
  emitStatus();
}

export function getState() {
  return snapshotState();
}

export async function closeUdp() {
  if (cleanupTimer) {
    clearInterval(cleanupTimer);
    cleanupTimer = null;
  }

  frameBuffer.clear();
  lastPacketAt = 0;
  isBound = false;

  const targetSocket = socket;
  socket = null;

  if (!targetSocket) {
    emitStatus({ phase: 'closed' });
    return;
  }

  await new Promise((resolve) => {
    let settled = false;
    const finalize = () => {
      if (settled) return;
      settled = true;
      targetSocket.removeAllListeners();
      resolve();
    };

    const timer = setTimeout(finalize, 1000);
    targetSocket.once('close', () => {
      clearTimeout(timer);
      finalize();
    });

    try {
      targetSocket.close();
    } catch (error) {
      clearTimeout(timer);
      console.error(`[UDP] 关闭异常: ${error.message}`);
      finalize();
    }
  });

  emitStatus({ phase: 'closed' });
}
