import { spawn } from 'node:child_process';
import ffmpegPath from '@ffmpeg-installer/ffmpeg';

// FFmpeg 转码进程管理与背压控制

const DEFAULT_CONFIG = Object.freeze({
  restartDelayMs: Number.parseInt(process.env.FFMPEG_RESTART_DELAY_MS || '1000', 10),
  maxQueueFrames: Number.parseInt(process.env.FFMPEG_MAX_QUEUE_FRAMES || '240', 10),
  maxQueueBytes: Number.parseInt(process.env.FFMPEG_MAX_QUEUE_BYTES || String(32 * 1024 * 1024), 10),
  maxFrameBytes: Number.parseInt(process.env.FFMPEG_MAX_FRAME_BYTES || String(8 * 1024 * 1024), 10),
});

let config = { ...DEFAULT_CONFIG };
let ffmpegProcess = null;
let onOutputCallback = null;
let onStatusCallback = null;
let expectedStop = false;
let restartTimer = null;
let backpressure = false;
let droppedFrames = 0;
let lastExitCode = null;
let lastExitSignal = null;

const inputQueue = [];
let inputQueueBytes = 0;

function snapshotState() {
  return {
    running: Boolean(ffmpegProcess && !ffmpegProcess.killed),
    backpressure,
    queueFrames: inputQueue.length,
    queueBytes: inputQueueBytes,
    droppedFrames,
    lastExitCode,
    lastExitSignal,
  };
}

function emitStatus(extra = {}) {
  if (typeof onStatusCallback === 'function') {
    onStatusCallback({ ...snapshotState(), ...extra });
  }
}

function clearRestartTimer() {
  if (restartTimer) {
    clearTimeout(restartTimer);
    restartTimer = null;
  }
}

function clearQueue() {
  inputQueue.length = 0;
  inputQueueBytes = 0;
}

function normalizeFrame(frame) {
  if (Buffer.isBuffer(frame)) return frame;
  if (frame instanceof Uint8Array) {
    return Buffer.from(frame.buffer, frame.byteOffset, frame.byteLength);
  }
  return Buffer.from(frame);
}

function writeToProcess(chunk) {
  if (!ffmpegProcess || !ffmpegProcess.stdin.writable) return false;
  try {
    const writable = ffmpegProcess.stdin.write(chunk);
    if (!writable) {
      backpressure = true;
    }
    return true;
  } catch (error) {
    if (error.code !== 'EPIPE') {
      console.error(`[FFmpeg] 写入失败: ${error.message}`);
    }
    return false;
  }
}

function enqueueFrame(chunk) {
  if (chunk.length > config.maxFrameBytes || chunk.length > config.maxQueueBytes) {
    droppedFrames += 1;
    console.warn(`[FFmpeg] 丢弃超大帧: ${chunk.length} bytes`);
    emitStatus();
    return false;
  }

  while (
    inputQueue.length >= config.maxQueueFrames ||
    inputQueueBytes + chunk.length > config.maxQueueBytes
  ) {
    const dropped = inputQueue.shift();
    if (!dropped) break;
    inputQueueBytes -= dropped.length;
    droppedFrames += 1;
  }

  inputQueue.push(chunk);
  inputQueueBytes += chunk.length;

  if (droppedFrames > 0 && droppedFrames % 30 === 0) {
    console.warn(`[FFmpeg] 已累计丢帧 ${droppedFrames}`);
  }

  emitStatus();
  return true;
}

function flushQueue() {
  if (!ffmpegProcess || !ffmpegProcess.stdin.writable || backpressure) return;

  while (inputQueue.length > 0 && ffmpegProcess && ffmpegProcess.stdin.writable && !backpressure) {
    const chunk = inputQueue.shift();
    inputQueueBytes -= chunk.length;
    const ok = writeToProcess(chunk);
    if (!ok) {
      inputQueue.unshift(chunk);
      inputQueueBytes += chunk.length;
      break;
    }
  }

  emitStatus();
}

let restartAttempts = 0;
const MAX_RESTART_DELAY_MS = 30000;

function scheduleRestart() {
  if (expectedStop || restartTimer) return;

  restartAttempts += 1;
  const delay = Math.min(config.restartDelayMs * Math.pow(2, restartAttempts - 1), MAX_RESTART_DELAY_MS);
  console.warn(`[FFmpeg] 第 ${restartAttempts} 次重启，延迟 ${delay}ms`);

  restartTimer = setTimeout(() => {
    restartTimer = null;
    if (!expectedStop) {
      startProcess();
    }
  }, delay);

  if (typeof restartTimer.unref === 'function') {
    restartTimer.unref();
  }
}

function startProcess() {
  if (ffmpegProcess) return ffmpegProcess;

  expectedStop = false;
  const args = [
    '-loglevel', 'warning',
    '-fflags', 'nobuffer',
    '-flags', 'low_delay',
    '-f', 'hevc',
    '-i', 'pipe:0',
    '-an',
    '-c:v', 'libx264',
    '-preset', 'ultrafast',
    '-tune', 'zerolatency',
    '-profile:v', 'baseline',
    '-level', '3.1',
    '-pix_fmt', 'yuv420p',
    '-b:v', '1500k',
    '-maxrate', '2000k',
    '-bufsize', '2000k',
    '-g', '30',
    '-keyint_min', '30',
    '-sc_threshold', '0',
    '-f', 'mp4',
    '-movflags', 'frag_keyframe+empty_moov+default_base_moof+faststart',
    '-frag_duration', '100000',
    'pipe:1',
  ];

  ffmpegProcess = spawn(ffmpegPath.path, args, {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  backpressure = false;
  lastExitCode = null;
  lastExitSignal = null;

  ffmpegProcess.stdout.on('data', (chunk) => {
    restartAttempts = 0;
    if (typeof onOutputCallback === 'function') {
      onOutputCallback(chunk);
    }
  });

  ffmpegProcess.stderr.on('data', (data) => {
    const message = data.toString().trim();
    if (message) {
      console.log(`[FFmpeg] ${message}`);
    }
  });

  ffmpegProcess.stdin.on('drain', () => {
    backpressure = false;
    flushQueue();
  });

  ffmpegProcess.stdin.on('error', (error) => {
    if (error.code !== 'EPIPE') {
      console.error(`[FFmpeg] stdin 错误: ${error.message}`);
    }
  });

  ffmpegProcess.on('error', (error) => {
    console.error(`[FFmpeg] 进程错误: ${error.message}`);
    emitStatus({ phase: 'error', error: error.message });
  });

  ffmpegProcess.on('close', (code) => {
    lastExitCode = code;
    lastExitSignal = null;
    ffmpegProcess = null;
    backpressure = false;
    emitStatus({ phase: 'closed' });

    if (!expectedStop) {
      console.error(`[FFmpeg] 异常退出 code=${code}`);
      scheduleRestart();
    }
  });

  console.log(`[FFmpeg] 转码器已启动 (${ffmpegPath.path})`);
  emitStatus({ phase: 'started' });
  flushQueue();
  return ffmpegProcess;
}

export function createTranscoder(customConfig = {}) {
  config = {
    ...DEFAULT_CONFIG,
    ...customConfig,
  };
  clearRestartTimer();
  return startProcess();
}

export function writeFrame(frame) {
  if (frame == null) return false;

  let chunk;
  try {
    chunk = normalizeFrame(frame);
  } catch (error) {
    console.error(`[FFmpeg] 非法输入帧: ${error.message}`);
    return false;
  }

  if (!ffmpegProcess || !ffmpegProcess.stdin.writable || backpressure || inputQueue.length > 0) {
    const queued = enqueueFrame(chunk);
    if (queued && ffmpegProcess && ffmpegProcess.stdin.writable && !backpressure) {
      flushQueue();
    }
    return queued;
  }

  const ok = writeToProcess(chunk);
  if (!ok) {
    return enqueueFrame(chunk);
  }

  emitStatus();
  return true;
}

export function onOutput(callback) {
  onOutputCallback = typeof callback === 'function' ? callback : null;
}

export function onStatus(callback) {
  onStatusCallback = typeof callback === 'function' ? callback : null;
  emitStatus();
}

export function getState() {
  return snapshotState();
}

export function closeTranscoder() {
  expectedStop = true;
  clearRestartTimer();
  clearQueue();

  if (!ffmpegProcess) {
    emitStatus({ phase: 'stopped' });
    return;
  }

  const target = ffmpegProcess;
  ffmpegProcess = null;
  backpressure = false;

  try {
    if (target.stdin.writable) {
      target.stdin.end();
    }
  } catch (error) {
    console.error(`[FFmpeg] 关闭 stdin 失败: ${error.message}`);
  }

  const killTimer = setTimeout(() => {
    if (!target.killed) {
      target.kill('SIGKILL');
    }
  }, 2000);

  target.once('close', () => {
    clearTimeout(killTimer);
  });

  target.kill('SIGTERM');
  emitStatus({ phase: 'stopping' });
}
