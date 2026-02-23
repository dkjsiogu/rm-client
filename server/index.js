import { loadProto, UPLINK_TOPICS } from './proto-handler.js';
import { createMqttClient, onData as onMqttData, onStatus as onMqttStatus, publishCommand, getState as getMqttState, disconnect as disconnectMqtt } from './mqtt-client.js';
import { createUdpReceiver, onFrame, onStatus as onUdpStatus, getState as getUdpState, closeUdp } from './udp-receiver.js';
import { createTranscoder, writeFrame, onOutput, onStatus as onTranscoderStatus, getState as getTranscoderState, closeTranscoder } from './video-transcoder.js';
import { createWsServer, onCommand, broadcastData, broadcastVideo, broadcastStatus, getState as getWsState, closeWs } from './ws-server.js';

// 后端主入口与服务编排
const DEV_MODE = /^true$/i.test(process.env.DEV_MODE ?? '');
const WS_PORT = Number.parseInt(process.env.WS_PORT || '8080', 10);
const MQTT_HOST = DEV_MODE ? process.env.MQTT_HOST || '127.0.0.1' : process.env.MQTT_HOST || '192.168.12.1';
const MQTT_PORT = Number.parseInt(process.env.MQTT_PORT || '3333', 10);
const UDP_PORT = Number.parseInt(process.env.UDP_PORT || '3334', 10);
const STATUS_INTERVAL_MS = Number.parseInt(process.env.STATUS_INTERVAL_MS || '2000', 10);

let statusTimer = null;
let shuttingDown = false;

function buildStatus() {
  const mqttState = getMqttState();
  const udpState = getUdpState();
  const transcoderState = getTranscoderState();
  const wsState = getWsState();
  return {
    mqtt: mqttState.connected,
    udp: udpState.healthy,
    ws: wsState.listening,
    transcoder: transcoderState.running,
    wsClients: wsState.clientCount,
    udpBufferedFrames: udpState.bufferedFrames,
    transcoderQueueFrames: transcoderState.queueFrames,
  };
}

function pushStatus() {
  broadcastStatus(buildStatus());
}

async function shutdown(signal = 'SIGTERM', exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[SYS] 收到 ${signal}，正在关闭服务`);

  if (statusTimer) {
    clearInterval(statusTimer);
    statusTimer = null;
  }

  closeTranscoder();
  await Promise.allSettled([closeUdp(), disconnectMqtt(), closeWs()]);
  console.log('[SYS] 关闭完成');
  process.exit(exitCode);
}

async function main() {
  console.log('=== RoboMaster 2026 自定义客户端后端 ===');
  console.log(`运行模式: ${DEV_MODE ? 'DEV_MODE 本地 mock' : '赛事服务器 192.168.12.1'}`);

  await loadProto();

  createWsServer(WS_PORT, {
    allowedTopics: UPLINK_TOPICS,
  });

  onMqttData((topic, data) => {
    broadcastData(topic, data);
  });

  onFrame((frame) => {
    writeFrame(frame);
  });

  onOutput((chunk) => {
    broadcastVideo(chunk);
  });

  onCommand(async (topic, data) => publishCommand(topic, data));
  onMqttStatus(() => pushStatus());
  onUdpStatus(() => pushStatus());
  onTranscoderStatus(() => pushStatus());

  await createMqttClient({
    host: MQTT_HOST,
    port: MQTT_PORT,
    clientId: DEV_MODE ? 'rm_custom_client_dev' : 'rm_custom_client',
  });

  createUdpReceiver({
    host: '0.0.0.0',
    port: UDP_PORT,
    allowedSource: DEV_MODE ? '' : '192.168.12.1',
  });

  createTranscoder();

  statusTimer = setInterval(() => {
    pushStatus();
  }, STATUS_INTERVAL_MS);
  if (typeof statusTimer.unref === 'function') {
    statusTimer.unref();
  }

  pushStatus();
  console.log(`[SYS] WebSocket: ws://0.0.0.0:${WS_PORT}`);
  console.log(`[SYS] MQTT: ${MQTT_HOST}:${MQTT_PORT}`);
  console.log(`[SYS] UDP: 0.0.0.0:${UDP_PORT}`);
}

process.on('SIGINT', () => {
  void shutdown('SIGINT', 0);
});
process.on('SIGTERM', () => {
  void shutdown('SIGTERM', 0);
});
process.on('uncaughtException', (error) => {
  console.error(`[SYS] 未捕获异常: ${error.stack || error.message}`);
  void shutdown('uncaughtException', 1);
});
process.on('unhandledRejection', (reason) => {
  const message = reason instanceof Error ? reason.stack || reason.message : String(reason);
  console.error(`[SYS] 未处理 Promise 异常: ${message}`);
  void shutdown('unhandledRejection', 1);
});

main().catch((error) => {
  console.error(`[SYS] 启动失败: ${error.stack || error.message}`);
  void shutdown('startup_failure', 1);
});
