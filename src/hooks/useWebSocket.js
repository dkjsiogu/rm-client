// WebSocket 连接管理 Hook
import { useEffect, useRef, useCallback } from 'react';
import useGameStore from '../stores/gameStore.js';

const WS_URL = `ws://${window.location.hostname}:8080`;
const VIDEO_MARKER = 0x01;

export default function useWebSocket(onVideoData) {
  const wsRef = useRef(null);
  const reconnectTimer = useRef(null);
  const retryCount = useRef(0);
  const handleMessage = useGameStore((s) => s.handleMessage);
  const updateConnection = useGameStore((s) => s.updateConnection);

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    const ws = new WebSocket(WS_URL);
    ws.binaryType = 'arraybuffer';

    ws.onopen = () => {
      updateConnection({ ws: true });
      retryCount.current = 0;
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current);
        reconnectTimer.current = null;
      }
    };

    ws.onmessage = (event) => {
      if (event.data instanceof ArrayBuffer) {
        const view = new Uint8Array(event.data);
        if (view[0] === VIDEO_MARKER && onVideoData) {
          onVideoData(view.slice(1));
        }
      } else {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'data') {
            handleMessage(msg.topic, msg.data);
          } else if (msg.type === 'status') {
            updateConnection({ mqtt: msg.mqtt, udp: msg.udp });
          }
        } catch (_) {}
      }
    };

    ws.onclose = () => {
      updateConnection({ ws: false });
      const delay = Math.min(1000 * Math.pow(2, retryCount.current), 30000);
      reconnectTimer.current = setTimeout(connect, delay);
      retryCount.current++;
    };

    ws.onerror = () => {
      ws.close();
    };

    wsRef.current = ws;
  }, [handleMessage, updateConnection, onVideoData]);

  const sendCommand = useCallback((topic, data) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'command', topic, data }));
    }
  }, []);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [connect]);

  return { sendCommand };
}
