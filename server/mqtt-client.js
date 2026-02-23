import mqtt from 'mqtt';
import { decode, encode, DOWNLINK_TOPICS, isUplinkTopic } from './proto-handler.js';

// MQTT 客户端管理与上下行桥接
const DEFAULT_CONFIG = Object.freeze({
  host: process.env.MQTT_HOST || '192.168.12.1',
  port: Number.parseInt(process.env.MQTT_PORT || '3333', 10),
  clientId: process.env.CLIENT_ID || 'rm_custom_client',
  reconnectPeriod: Number.parseInt(process.env.MQTT_RECONNECT_MS || '3000', 10),
  connectTimeout: Number.parseInt(process.env.MQTT_CONNECT_TIMEOUT_MS || '10000', 10),
});

let client = null;
let onDataCallback = null;
let onStatusCallback = null;
let currentConfig = { ...DEFAULT_CONFIG };
let lastErrorMessage = '';

function snapshotState() {
  return {
    connected: Boolean(client?.connected),
    reconnecting: Boolean(client?.reconnecting),
    host: currentConfig.host,
    port: currentConfig.port,
    clientId: currentConfig.clientId,
    lastError: lastErrorMessage,
  };
}

function emitStatus(extra = {}) {
  if (typeof onStatusCallback === 'function') {
    onStatusCallback({ ...snapshotState(), ...extra });
  }
}

function closeClient(targetClient, force = false) {
  return new Promise((resolve) => {
    if (!targetClient) {
      resolve();
      return;
    }

    let settled = false;
    const finalize = () => {
      if (settled) return;
      settled = true;
      targetClient.removeAllListeners();
      resolve();
    };

    const timer = setTimeout(finalize, 1500);
    const done = () => {
      clearTimeout(timer);
      finalize();
    };

    targetClient.once('close', done);

    try {
      targetClient.end(force, done);
    } catch (error) {
      clearTimeout(timer);
      console.error(`[MQTT] 关闭异常: ${error.message}`);
      finalize();
    }
  });
}

export async function createMqttClient(config = {}) {
  await disconnect();

  currentConfig = {
    ...DEFAULT_CONFIG,
    ...config,
    port: Number.parseInt(String(config.port ?? DEFAULT_CONFIG.port), 10) || DEFAULT_CONFIG.port,
  };

  const url = `mqtt://${currentConfig.host}:${currentConfig.port}`;
  const nextClient = mqtt.connect(url, {
    clientId: currentConfig.clientId,
    clean: true,
    reconnectPeriod: currentConfig.reconnectPeriod,
    connectTimeout: currentConfig.connectTimeout,
    keepalive: 20,
  });

  client = nextClient;
  lastErrorMessage = '';
  console.log(`[MQTT] 连接 ${url} (clientId: ${currentConfig.clientId})`);
  emitStatus({ phase: 'connecting' });

  nextClient.on('connect', () => {
    if (client !== nextClient) return;

    nextClient.subscribe(DOWNLINK_TOPICS, { qos: 1 }, (error, granted) => {
      if (error) {
        lastErrorMessage = `订阅失败: ${error.message}`;
        console.error(`[MQTT] ${lastErrorMessage}`);
      } else {
        console.log(`[MQTT] 已订阅 ${granted.length} 个下行 topic`);
      }
      emitStatus({ phase: 'connected' });
    });
  });

  nextClient.on('message', (topic, payload) => {
    if (client !== nextClient) return;
    try {
      const data = decode(topic, payload);
      if (data && typeof onDataCallback === 'function') {
        onDataCallback(topic, data);
      }
    } catch (error) {
      console.error(`[MQTT] 解码失败 [${topic}]: ${error.message}`);
    }
  });

  nextClient.on('reconnect', () => {
    if (client !== nextClient) return;
    emitStatus({ phase: 'reconnecting' });
  });

  nextClient.on('offline', () => {
    if (client !== nextClient) return;
    emitStatus({ phase: 'offline' });
  });

  nextClient.on('error', (error) => {
    if (client !== nextClient) return;
    lastErrorMessage = error.message;
    console.error(`[MQTT] 错误: ${error.message}`);
    emitStatus({ phase: 'error' });
  });

  nextClient.on('close', () => {
    if (client !== nextClient) return;
    emitStatus({ phase: 'closed' });
  });

  return nextClient;
}

export function publishCommand(topic, data = {}) {
  if (!isUplinkTopic(topic)) {
    console.warn(`[MQTT] 拒绝发布未知上行 topic: ${topic}`);
    return Promise.resolve(false);
  }

  if (!client || !client.connected) {
    return Promise.resolve(false);
  }

  let payload;
  try {
    payload = encode(topic, data);
  } catch (error) {
    console.error(`[MQTT] 编码失败 [${topic}]: ${error.message}`);
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    client.publish(topic, payload, { qos: 1 }, (error) => {
      if (error) {
        console.error(`[MQTT] 发布失败 [${topic}]: ${error.message}`);
        resolve(false);
        return;
      }
      resolve(true);
    });
  });
}

export function onData(callback) {
  onDataCallback = typeof callback === 'function' ? callback : null;
}

export function onStatus(callback) {
  onStatusCallback = typeof callback === 'function' ? callback : null;
  emitStatus();
}

export function isConnected() {
  return Boolean(client?.connected);
}

export function getState() {
  return snapshotState();
}

export async function disconnect() {
  if (!client) return;
  const targetClient = client;
  client = null;
  await closeClient(targetClient, false);
  emitStatus({ phase: 'disconnected' });
}
