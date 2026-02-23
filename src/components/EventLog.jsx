// 事件日志 - 实时事件流
import React, { memo } from 'react';
import useGameStore from '../stores/gameStore';

const EVENT_MAP = {
  1: { label: '击杀', color: 'text-red-400', icon: 'x' },
  2: { label: '建筑摧毁', color: 'text-red-500', icon: '!' },
  3: { label: '能量机关次数变化', color: 'text-yellow-400', icon: '~' },
  4: { label: '能量机关可激活', color: 'text-yellow-400', icon: '*' },
  5: { label: '灯臂激活', color: 'text-cyan-400', icon: '+' },
  6: { label: '能量机关已激活', color: 'text-green-400', icon: '#' },
  7: { label: '英雄部署模式', color: 'text-purple-400', icon: '>' },
  8: { label: '己方英雄狙击', color: 'text-green-400', icon: '!' },
  9: { label: '敌方英雄狙击', color: 'text-red-400', icon: '!' },
  10: { label: '己方空中支援', color: 'text-cyan-400', icon: '^' },
  11: { label: '己方空支打断', color: 'text-orange-400', icon: 'x' },
  12: { label: '敌方空中支援', color: 'text-red-400', icon: '^' },
  13: { label: '敌方空支打断', color: 'text-yellow-400', icon: 'x' },
  14: { label: '飞镖命中', color: 'text-green-400', icon: '!' },
  15: { label: '飞镖闸门开启', color: 'text-cyan-400', icon: '>' },
  16: { label: '基地遭攻击', color: 'text-red-500', icon: '!!' },
  17: { label: '前哨站停转', color: 'text-orange-400', icon: '!' },
  18: { label: '基地护甲展开', color: 'text-yellow-400', icon: '>' },
};

const formatTs = (ts) => {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
};

const EventItem = memo(({ evt }) => {
  const info = EVENT_MAP[evt.event_id] || { label: `事件#${evt.event_id}`, color: 'text-gray-400', icon: '?' };
  return (
    <div className="flex items-center gap-2 py-0.5 text-[11px] hover:bg-gray-800/50 rounded px-1">
      <span className="text-gray-600 font-mono text-[10px] shrink-0">{formatTs(evt.timestamp)}</span>
      <span className={`font-mono shrink-0 w-4 text-center ${info.color}`}>{info.icon}</span>
      <span className={`font-medium ${info.color}`}>{info.label}</span>
      {evt.param && <span className="text-gray-500 truncate">{evt.param}</span>}
    </div>
  );
});

const EventLog = () => {
  const events = useGameStore((s) => s.events);

  return (
    <div className="panel h-full flex flex-col">
      <div className="panel-title flex justify-between items-center">
        <span>事件日志</span>
        <span className="text-[10px] text-gray-500 normal-case font-normal">{events.length} 条</span>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-1 space-y-0.5">
        {events.length === 0 ? (
          <div className="flex items-center justify-center h-full text-gray-600 text-xs">暂无事件</div>
        ) : (
          events.map((evt) => (
            <EventItem key={`${evt.timestamp}_${evt.event_id}`} evt={evt} />
          ))
        )}
      </div>
    </div>
  );
};

export default EventLog;
