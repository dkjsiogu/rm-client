// 比赛状态面板 - 比分、阶段、倒计时、全局单位、后勤
import React from 'react';
import useGameStore from '../stores/gameStore';

const STAGE_MAP = {
  0: { label: '未开始', color: 'text-gray-400', dot: 'bg-gray-500' },
  1: { label: '准备阶段', color: 'text-yellow-400', dot: 'bg-yellow-500' },
  2: { label: '自检中', color: 'text-yellow-400', dot: 'bg-yellow-500' },
  3: { label: '倒计时', color: 'text-orange-400', dot: 'bg-orange-500' },
  4: { label: '比赛中', color: 'text-green-400', dot: 'bg-green-500' },
  5: { label: '结算中', color: 'text-purple-400', dot: 'bg-purple-500' },
};

const formatTime = (sec) => {
  const m = Math.floor(Math.abs(sec) / 60);
  const s = Math.abs(sec) % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};

const HealthBar = ({ label, value, max, color }) => {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="flex items-center gap-2 text-[11px]">
      <span className="text-gray-400 w-16 shrink-0">{label}</span>
      <div className="flex-1 progress-bar">
        <div className={`progress-fill ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-gray-300 font-mono w-12 text-right">{value}</span>
    </div>
  );
};

const GameStatusPanel = () => {
  const gs = useGameStore((s) => s.gameStatus);
  const gu = useGameStore((s) => s.globalUnit);
  const logistics = useGameStore((s) => s.logistics);

  const stage = STAGE_MAP[gs.current_stage] || STAGE_MAP[0];

  return (
    <div className="panel">
      <div className="panel-title flex justify-between items-center">
        <span>比赛状态</span>
        <span className="text-[10px] text-gray-500 normal-case">
          第 {gs.current_round}/{gs.total_rounds} 局
        </span>
      </div>

      <div className="p-3 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex flex-col items-center">
            <span className="text-red-500 font-bold text-2xl font-mono">{gs.red_score}</span>
            <span className="text-[10px] text-red-400">RED</span>
          </div>

          <div className="flex flex-col items-center gap-1">
            <span className="text-white font-mono text-xl font-bold tracking-wider">
              {formatTime(gs.stage_countdown_sec)}
            </span>
            <div className="flex items-center gap-1.5">
              <div className={`w-2 h-2 rounded-full ${stage.dot} ${gs.current_stage === 4 ? 'animate-pulse' : ''}`} />
              <span className={`text-[10px] font-mono ${stage.color}`}>
                {stage.label}
                {gs.is_paused && ' [暂停]'}
              </span>
            </div>
          </div>

          <div className="flex flex-col items-center">
            <span className="text-blue-500 font-bold text-2xl font-mono">{gs.blue_score}</span>
            <span className="text-[10px] text-blue-400">BLUE</span>
          </div>
        </div>

        <div className="border-t border-gray-700/50 pt-2 space-y-1.5">
          <div className="text-[10px] text-gray-500 uppercase tracking-wider mb-1">建筑状态</div>
          <HealthBar label="己方基地" value={gu.base_health} max={5000} color="bg-green-500" />
          {gu.base_shield > 0 && (
            <HealthBar label="基地护盾" value={gu.base_shield} max={1000} color="bg-cyan-500" />
          )}
          <HealthBar label="己方前哨" value={gu.outpost_health} max={3000} color="bg-green-500" />
          <HealthBar label="敌方基地" value={gu.enemy_base_health} max={5000} color="bg-red-500" />
          <HealthBar label="敌方前哨" value={gu.enemy_outpost_health} max={3000} color="bg-red-500" />
        </div>

        <div className="border-t border-gray-700/50 pt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
          <div className="text-[10px] text-gray-500 uppercase tracking-wider col-span-2 mb-0.5">后勤</div>
          <div className="flex justify-between">
            <span className="text-gray-400">经济</span>
            <span className="text-yellow-400 font-mono">{logistics.remaining_economy}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-400">科技等级</span>
            <span className="text-cyan-400 font-mono">Lv.{logistics.tech_level}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-400">总伤害(己)</span>
            <span className="text-green-400 font-mono">{gu.total_damage_ally}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-400">总伤害(敌)</span>
            <span className="text-red-400 font-mono">{gu.total_damage_enemy}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GameStatusPanel;
