// 敌方信息面板 - 敌方机器人血量、残弹、阈值报警
import React, { memo } from 'react';
import useGameStore from '../stores/gameStore';
import { useShallow } from 'zustand/react/shallow';

// 机器人类型 (slot index 0-6 映射)
const SLOT_LABELS = ['英雄', '工程', '步兵3', '步兵4', '步兵5', '空中', '哨兵'];
// 各槽位默认满血量 (RM 2026 标准值，实际由等级/性能体系决定)
const SLOT_MAX_HP = [600, 400, 400, 400, 400, 400, 600];

const AMMO_CRITICAL = 0;
const HP_CRITICAL_PCT = 0.2;

const EnemyInfoPanel = memo(() => {
  const { robotHealth, robotBullets, selfId, encLevel } = useGameStore(useShallow((s) => ({
    robotHealth: s.globalUnit.robot_health,
    robotBullets: s.globalUnit.robot_bullets,
    selfId: s.robotStatic.robot_id,
    encLevel: s.logistics.encryption_level,
  })));

  // 判断己方阵营: robot_id < 100 为红方，>=100 为蓝方
  const isRedTeam = selfId > 0 && selfId < 100;
  // 敌方数据在数组中的偏移: 红方看蓝方 (index 7-13), 蓝方看红方 (index 0-6)
  const enemyOffset = isRedTeam ? 7 : 0;
  const enemyColor = isRedTeam ? 'text-blue-400' : 'text-red-400';
  const enemyTeamLabel = isRedTeam ? 'BLUE' : 'RED';
  const barColor = isRedTeam ? 'bg-blue-500' : 'bg-red-500';

  const enemies = SLOT_LABELS.map((label, i) => {
    const idx = enemyOffset + i;
    const hp = robotHealth?.[idx] ?? -1;
    const bullets = robotBullets?.[idx] ?? -1;
    const maxHp = SLOT_MAX_HP[i];
    const hpPct = maxHp > 0 ? hp / maxHp : 0;
    const hpCritical = hp >= 0 && hpPct <= HP_CRITICAL_PCT && hp > 0;
    const ammoCritical = bullets === AMMO_CRITICAL;
    const dead = hp === 0;
    return { label, hp, bullets, maxHp, hpPct, hpCritical, ammoCritical, dead };
  });

  const hasData = robotHealth?.length > 0;

  return (
    <div className="panel">
      <div className="panel-title flex justify-between items-center">
        <span>敌方信息</span>
        <div className="flex items-center gap-2 normal-case">
          <span className={`text-[10px] font-mono ${enemyColor}`}>{enemyTeamLabel}</span>
          <span className="text-[10px] text-gray-500 font-mono">解密Lv.{encLevel}</span>
        </div>
      </div>

      <div className="p-2 space-y-1">
        {!hasData ? (
          <div className="text-center text-gray-600 text-xs py-3">等待数据...</div>
        ) : (
          enemies.map((e, i) => (
            <div
              key={i}
              className={`flex items-center gap-2 px-2 py-1 rounded text-[11px] transition-colors
                ${e.dead ? 'opacity-40' : ''}
                ${e.hpCritical ? 'alert-bg-flash' : ''}
                ${e.ammoCritical && !e.dead ? 'alert-border-pulse' : ''}
              `}
            >
              <span className={`w-10 shrink-0 font-medium ${e.dead ? 'text-gray-600 line-through' : enemyColor}`}>
                {e.label}
              </span>

              {/* 血量条 */}
              <div className="flex-1 min-w-0">
                <div className="progress-bar h-1.5">
                  <div
                    className={`progress-fill ${e.dead ? 'bg-gray-600' : e.hpCritical ? 'bg-red-500 animate-pulse' : barColor}`}
                    style={{ width: `${Math.min(100, Math.max(0, e.hpPct * 100))}%` }}
                  />
                </div>
              </div>

              {/* 血量数值 */}
              <span className={`w-10 text-right font-mono shrink-0 ${
                e.dead ? 'text-gray-600' : e.hpCritical ? 'text-red-400 font-bold' : 'text-gray-300'
              }`}>
                {e.hp >= 0 ? e.hp : '--'}
              </span>

              {/* 弹量 */}
              <span className={`w-10 text-right font-mono shrink-0 ${
                e.dead ? 'text-gray-600' :
                e.ammoCritical ? 'text-yellow-400 font-bold alert-text-flash' : 'text-gray-400'
              }`}>
                {e.bullets >= 0 ? (e.ammoCritical && !e.dead ? '弹尽' : `${e.bullets}发`) : '--'}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
});

export default EnemyInfoPanel;
