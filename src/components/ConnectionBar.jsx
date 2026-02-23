// 顶部连接状态栏
import React from 'react';
import useGameStore from '../stores/gameStore';

const Indicator = ({ label, connected }) => (
  <div className="flex items-center gap-2 bg-gray-800 px-3 py-1 rounded-full border border-gray-700">
    <div className={`w-2.5 h-2.5 rounded-full ${
      connected
        ? 'bg-green-500 shadow-[0_0_6px_rgba(34,197,94,0.8)]'
        : 'bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.8)]'
    }`} />
    <span className="text-xs font-mono text-gray-300">{label}</span>
  </div>
);

const ConnectionBar = () => {
  const conn = useGameStore((s) => s.connection);

  return (
    <div className="flex justify-between items-center bg-gray-900 border border-gray-700 rounded-lg px-4 py-1.5 shrink-0">
      <div className="flex items-center gap-3">
        <span className="text-cyan-400 font-bold tracking-widest text-lg">RM 2026 CLIENT</span>
        <span className="text-[10px] text-gray-500 font-mono">V1.2.0</span>
      </div>
      <div className="flex gap-3">
        <Indicator label="MQTT" connected={conn.mqtt} />
        <Indicator label="UDP" connected={conn.udp} />
        <Indicator label="WS" connected={conn.ws} />
      </div>
    </div>
  );
};

export default ConnectionBar;
