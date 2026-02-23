# RoboMaster 2026 自定义客户端

基于 Web 技术栈的 RoboMaster 机甲大师高校系列赛自定义客户端，替代官方 Unity 客户端。

## 技术栈

**前端**: React 18 + Zustand + Tailwind CSS + Vite

**后端**: Node.js + MQTT + Protobuf v3 + WebSocket + FFmpeg

## 架构

```
赛事服务器 (192.168.12.1)
├── MQTT :3333 ──→ mqtt-client ──→ proto-handler ──→ ws-server ──→ 浏览器
│   (Protobuf v3, 35 消息类型)                         (JSON)
└── UDP  :3334 ──→ udp-receiver ──→ video-transcoder ──→ ws-server ──→ 浏览器
    (HEVC H.265)                   (H.264 fMP4)          (Binary)      (MSE)
```

- **mqtt-client**: MQTT 连接管理，订阅 35 个下行 topic，解码 Protobuf 转发
- **udp-receiver**: UDP 视频帧重组（大端序 8 字节头），LRU 逐出，帧完整性校验
- **video-transcoder**: FFmpeg HEVC→H.264 fMP4 转码，背压队列，指数退避重启
- **ws-server**: WebSocket 网关，上行命令白名单校验，下行数据/视频广播
- **proto-handler**: Protobuf 加载/编解码，topic 路由

## 快速开始

```bash
npm install

# 开发模式 (本地 mock)
DEV_MODE=true npm run dev

# 赛事模式 (连接 192.168.12.1)
npm run dev
```

启动后访问 http://localhost:5173

## 环境变量

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `DEV_MODE` | `false` | 开发模式，MQTT 连 127.0.0.1 |
| `WS_PORT` | `8080` | WebSocket 端口 |
| `MQTT_HOST` | `192.168.12.1` | MQTT 服务器地址 |
| `MQTT_PORT` | `3333` | MQTT 端口 |
| `UDP_PORT` | `3334` | UDP 视频流端口 |

## 协议参考

基于 [RoboMaster 2026 机甲大师高校系列赛通信协议 V1.2.0](https://www.robomaster.com)
