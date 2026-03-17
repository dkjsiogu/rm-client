import protobuf from 'protobufjs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// 协议编解码与主题白名单
const PROTO_PATH = join(__dirname, '..', 'proto', 'messages.proto');

export const UPLINK_TOPICS = Object.freeze([
  'KeyboardMouseControl',
  'CustomControl',
  'MapClickInfoNotify',
  'AssemblyCommand',
  'RobotPerformanceSelectionCommand',
  'CommonCommand',
  'HeroDeployModeEventCommand',
  'RuneActivateCommand',
  'DartCommand',
  'SentryCtrlCommand',
  'AirSupportCommand',
]);

export const DOWNLINK_TOPICS = Object.freeze([
  'GameStatus',
  'GlobalUnitStatus',
  'GlobalLogisticsStatus',
  'GlobalSpecialMechanism',
  'Event',
  'RobotInjuryStat',
  'RobotRespawnStatus',
  'RobotStaticStatus',
  'RobotDynamicStatus',
  'RobotModuleStatus',
  'RobotPosition',
  'Buff',
  'PenaltyInfo',
  'RobotPathPlanInfo',
  'RadarInfoToClient',
  'CustomByteBlock',
  'TechCoreMotionStateSync',
  'RobotPerformanceSelectionSync',
  'DeployModeStatusSync',
  'RuneStatusSync',
  'SentryStatusSync',
  'DartSelectTargetStatusSync',
  'SentryCtrlResult',
  'AirSupportStatusSync',
]);

export const ALL_TOPICS = Object.freeze([...UPLINK_TOPICS, ...DOWNLINK_TOPICS]);
const uplinkSet = new Set(UPLINK_TOPICS);
const downlinkSet = new Set(DOWNLINK_TOPICS);

let root = null;
let loadPromise = null;
const typeMap = new Map();

function snakeToCamel(key) {
  return key.replace(/_([a-z])/g, (_, char) => char.toUpperCase());
}

function camelToSnake(key) {
  return key.replace(/([A-Z])/g, '_$1').toLowerCase();
}

function mapObjectKeys(value, transformKey) {
  if (Array.isArray(value)) {
    return value.map((item) => mapObjectKeys(item, transformKey));
  }
  if (!value || typeof value !== 'object' || Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return value;
  }

  const next = {};
  for (const [key, nestedValue] of Object.entries(value)) {
    next[transformKey(key)] = mapObjectKeys(nestedValue, transformKey);
  }
  return next;
}

function ensureLoaded() {
  if (!root || typeMap.size !== ALL_TOPICS.length) {
    throw new Error('Proto 未加载，请先调用 loadProto()');
  }
}

export async function loadProto() {
  if (root && typeMap.size === ALL_TOPICS.length) {
    return root;
  }

  if (!loadPromise) {
    loadPromise = (async () => {
      const loadedRoot = await protobuf.load(PROTO_PATH);
      const nextTypeMap = new Map();

      for (const topic of ALL_TOPICS) {
        nextTypeMap.set(topic, loadedRoot.lookupType(topic));
      }

      root = loadedRoot;
      typeMap.clear();
      for (const [topic, messageType] of nextTypeMap.entries()) {
        typeMap.set(topic, messageType);
      }

      console.log(`[Proto] 已加载 ${typeMap.size} 个消息类型`);
      return root;
    })().finally(() => {
      loadPromise = null;
    });
  }

  return loadPromise;
}

export function getMessageType(topic) {
  if (typeof topic !== 'string') return null;
  return typeMap.get(topic) || null;
}

export function isUplinkTopic(topic) {
  return typeof topic === 'string' && uplinkSet.has(topic);
}

export function isDownlinkTopic(topic) {
  return typeof topic === 'string' && downlinkSet.has(topic);
}

export function encode(topic, payload = {}) {
  ensureLoaded();
  const messageType = getMessageType(topic);
  if (!messageType) {
    throw new Error(`未知消息类型: ${topic}`);
  }

  const candidate = mapObjectKeys(payload ?? {}, snakeToCamel);
  const verifyError = messageType.verify(candidate);
  if (verifyError) {
    throw new Error(`消息验证失败 [${topic}]: ${verifyError}`);
  }

  const message = messageType.create(candidate);
  return Buffer.from(messageType.encode(message).finish());
}

export function decode(topic, binary) {
  ensureLoaded();
  const messageType = getMessageType(topic);
  if (!messageType) return null;

  const raw = Buffer.isBuffer(binary) ? binary : Buffer.from(binary);
  const decoded = messageType.decode(raw);
  const normalized = messageType.toObject(decoded, {
    defaults: true,
    enums: Number,
    longs: Number,
    bytes: String,
    oneofs: true,
  });
  return mapObjectKeys(normalized, camelToSnake);
}
