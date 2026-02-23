// 机器人状态面板 - 属性、血量、热量、弹药、模块、Buff
import React, { memo } from 'react';
import useGameStore from '../stores/gameStore';
import { useShallow } from 'zustand/react/shallow';

const ROBOT_TYPE = { 0: '未知', 1: '英雄', 2: '工程', 3: '步兵', 4: '飞机', 5: '哨兵', 6: '飞镖', 7: '雷达' };
const ALIVE_STATE = { 0: '未知', 1: '存活', 2: '战亡' };
const CONN_STATE = { 0: '离线', 1: '在线' };
const MODULE_STATE = { 0: '离线', 1: '在线', 2: '异常' };
const MODULE_COLOR = { 0: 'text-red-400', 1: 'text-green-400', 2: 'text-yellow-400' };
const BUFF_TYPE = { 1: '攻击', 2: '防御', 3: '冷却', 4: '功率', 5: '回血', 6: '弹量', 7: '跨越' };

const MODULE_LABELS = [
  ['power_manager', '电管'], ['main_controller', '主控'], ['rfid', 'RFID'],
  ['small_shooter', '小弹丸'], ['big_shooter', '大弹丸'], ['armor', '装甲'],
  ['uwb', 'UWB'], ['video_transmission', '图传'], ['capacitor', '超级电容'],
  ['light_strip', '灯条'], ['laser_detection_module', '激光'],
];

const Bar = ({ label, value, max, color, unit = '' }) => {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="space-y-0.5">
      <div className="flex justify-between text-[10px]">
        <span className="text-gray-400">{label}</span>
        <span className="text-gray-300 font-mono">{Math.round(value)}/{max}{unit}</span>
      </div>
      <div className="progress-bar">
        <div className={`progress-fill ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
};

const RobotPanel = memo(() => {
  const { rs, rd, rm, buffs, respawn } = useGameStore(useShallow((s) => ({
    rs: s.robotStatic,
    rd: s.robotDynamic,
    rm: s.robotModules,
    buffs: s.buffs,
    respawn: s.respawnStatus,
  })));

  const isAlive = rs.alive_state === 1;
  const robotBuffs = buffs.filter((b) => b.robot_id === rs.robot_id);

  return (
    <div className="panel">
      <div className="panel-title flex justify-between items-center">
        <span>机器人状态</span>
        <div className="flex items-center gap-2 normal-case">
          <span className={`text-[10px] font-mono ${rs.connection_state ? 'text-green-400' : 'text-red-400'}`}>
            {CONN_STATE[rs.connection_state] || '离线'}
          </span>
          <span className={`text-[10px] font-mono ${isAlive ? 'text-green-400' : 'text-red-400'}`}>
            {ALIVE_STATE[rs.alive_state] || '未知'}
          </span>
        </div>
      </div>

      <div className="p-3 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-cyan-400 font-bold text-sm">
              {ROBOT_TYPE[rs.robot_type] || '未知'} #{rs.robot_id}
            </span>
            <span className="text-[10px] text-gray-500 font-mono">Lv.{rs.level}</span>
          </div>
          {rd.is_out_of_combat && (
            <span className="text-[10px] text-yellow-400 font-mono">
              脱战 {rd.out_of_combat_countdown}s
            </span>
          )}
        </div>

        <div className="space-y-1.5">
          <Bar label="血量" value={rd.current_health} max={rs.max_health} color="bg-red-500" />
          <Bar label="热量" value={rd.current_heat} max={rs.max_heat} color="bg-orange-500" />
          <Bar label="缓冲能量" value={rd.current_buffer_energy} max={rs.max_buffer_energy} color="bg-purple-500" />
          {rs.max_chassis_energy > 0 && (
            <Bar label="底盘能量" value={rd.current_chassis_energy} max={rs.max_chassis_energy} color="bg-blue-500" />
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 text-[10px] border-t border-gray-700/50 pt-2">
          <div className="text-center">
            <div className="text-gray-500">弹量</div>
            <div className="text-yellow-400 font-mono font-bold">{rd.remaining_ammo}</div>
          </div>
          <div className="text-center">
            <div className="text-gray-500">冷却率</div>
            <div className="text-cyan-400 font-mono">{rs.heat_cooldown_rate?.toFixed(1)}</div>
          </div>
          <div className="text-center">
            <div className="text-gray-500">射速</div>
            <div className="text-orange-400 font-mono">{rd.last_projectile_fire_rate?.toFixed(1)}</div>
          </div>
          <div className="text-center">
            <div className="text-gray-500">已发射</div>
            <div className="text-gray-300 font-mono">{rd.total_projectiles_fired}</div>
          </div>
          <div className="text-center">
            <div className="text-gray-500">经验</div>
            <div className="text-green-400 font-mono">{rd.current_experience}/{rd.experience_for_upgrade}</div>
          </div>
          <div className="text-center">
            <div className="text-gray-500">功率上限</div>
            <div className="text-purple-400 font-mono">{rs.max_power}W</div>
          </div>
        </div>

        {respawn?.is_pending_respawn && (
          <div className="border-t border-gray-700/50 pt-2">
            <div className="flex justify-between text-[10px] mb-1">
              <span className="text-yellow-400">复活进度</span>
              <span className="text-gray-300 font-mono">
                {respawn.current_respawn_progress}/{respawn.total_respawn_progress}
              </span>
            </div>
            <div className="progress-bar">
              <div
                className="progress-fill bg-yellow-500"
                style={{ width: `${(respawn.current_respawn_progress / respawn.total_respawn_progress) * 100}%` }}
              />
            </div>
          </div>
        )}

        {robotBuffs.length > 0 && (
          <div className="border-t border-gray-700/50 pt-2">
            <div className="text-[10px] text-gray-500 uppercase tracking-wider mb-1">BUFF</div>
            <div className="flex flex-wrap gap-1">
              {robotBuffs.map((b, i) => (
                <span
                  key={i}
                  className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-cyan-900/50 text-cyan-300 border border-cyan-800/50"
                >
                  {BUFF_TYPE[b.buff_type] || b.buff_type} Lv{b.buff_level} ({b.buff_left_time}s)
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="border-t border-gray-700/50 pt-2">
          <div className="text-[10px] text-gray-500 uppercase tracking-wider mb-1">模块</div>
          <div className="grid grid-cols-4 gap-1">
            {MODULE_LABELS.map(([key, label]) => {
              const state = rm[key] ?? 0;
              return (
                <div key={key} className="flex items-center gap-1 text-[10px]">
                  <div className={`w-1.5 h-1.5 rounded-full ${state === 1 ? 'bg-green-500' : state === 2 ? 'bg-yellow-500' : 'bg-red-500'}`} />
                  <span className={MODULE_COLOR[state] || 'text-gray-500'}>{label}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex gap-2 text-[10px] border-t border-gray-700/50 pt-2">
          {rd.can_remote_heal && (
            <span className="px-1.5 py-0.5 rounded bg-green-900/50 text-green-400 border border-green-800/50">可远程回血</span>
          )}
          {rd.can_remote_ammo && (
            <span className="px-1.5 py-0.5 rounded bg-blue-900/50 text-blue-400 border border-blue-800/50">可远程补弹</span>
          )}
        </div>
      </div>
    </div>
  );
});

export default RobotPanel;
