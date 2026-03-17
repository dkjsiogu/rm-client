// 操控面板 - 所有上行指令控制 + 雷达双倍易伤 + 指令反馈
import React, { useState, useCallback } from 'react';
import useGameStore from '../stores/gameStore';

const Section = ({ title, children }) => (
  <div className="space-y-1.5">
    <div className="text-[10px] text-gray-500 uppercase tracking-wider">{title}</div>
    {children}
  </div>
);

const ControlPanel = ({ sendCommand }) => {
  const [dartTarget, setDartTarget] = useState(1);
  const [sentryPosture, setSentryPosture] = useState(8);
  const [perfShooter, setPerfShooter] = useState(1);
  const [perfChassis, setPerfChassis] = useState(1);
  const [radarTarget, setRadarTarget] = useState(1);

  const addToast = useGameStore((s) => s.addToast);

  const send = useCallback((topic, data = {}) => {
    if (sendCommand) {
      sendCommand(topic, data);
      addToast(`已发送: ${topic}`, 'info');
    }
  }, [sendCommand, addToast]);

  return (
    <div className="panel">
      <div className="panel-title">操控面板</div>

      <div className="p-3 space-y-3">
        <Section title="常用指令">
          <div className="grid grid-cols-3 gap-1.5">
            <button className="btn btn-primary" onClick={() => send('CommonCommand', { cmd_type: 1 })}>兑换17mm弹</button>
            <button className="btn btn-primary" onClick={() => send('CommonCommand', { cmd_type: 2 })}>兑换42mm弹</button>
            <button className="btn btn-secondary" onClick={() => send('CommonCommand', { cmd_type: 3 })}>确认复活</button>
            <button className="btn btn-danger" onClick={() => send('CommonCommand', { cmd_type: 4 })}>付费复活</button>
            <button className="btn btn-secondary" onClick={() => send('CommonCommand', { cmd_type: 5 })}>远程补弹</button>
            <button className="btn btn-secondary" onClick={() => send('CommonCommand', { cmd_type: 6 })}>远程回血</button>
          </div>
        </Section>

        <Section title="性能体系">
          <div className="flex gap-2 items-end">
            <div className="flex-1 space-y-1">
              <label htmlFor="perf-shooter" className="text-[10px] text-gray-400">发射机构</label>
              <select
                id="perf-shooter"
                className="w-full bg-gray-800 border border-gray-600 rounded text-xs px-2 py-1 text-gray-200"
                value={perfShooter}
                onChange={(e) => setPerfShooter(Number(e.target.value))}
              >
                <option value={1}>冷却优先</option>
                <option value={2}>爆发优先</option>
                <option value={3}>英雄近战</option>
                <option value={4}>英雄远程</option>
              </select>
            </div>
            <div className="flex-1 space-y-1">
              <label htmlFor="perf-chassis" className="text-[10px] text-gray-400">底盘</label>
              <select
                id="perf-chassis"
                className="w-full bg-gray-800 border border-gray-600 rounded text-xs px-2 py-1 text-gray-200"
                value={perfChassis}
                onChange={(e) => setPerfChassis(Number(e.target.value))}
              >
                <option value={1}>血量优先</option>
                <option value={2}>功率优先</option>
                <option value={3}>英雄近战</option>
                <option value={4}>英雄远程</option>
              </select>
            </div>
            <button
              className="btn btn-primary shrink-0"
              onClick={() => send('RobotPerformanceSelectionCommand', { shooter: perfShooter, chassis: perfChassis })}
            >
              应用
            </button>
          </div>
        </Section>

        <Section title="哨兵控制">
          <div className="flex gap-1.5 flex-wrap">
            {[
              [8, '进攻'], [9, '防御'], [10, '移动'],
              [1, '补血点补弹'], [2, '补给站补弹'], [3, '远程补弹'],
              [4, '远程回血'], [5, '确认复活'], [6, '金币复活'],
            ].map(([id, label]) => (
              <button
                key={id}
                className={`btn ${sentryPosture === id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => { setSentryPosture(id); send('SentryCtrlCommand', { command_id: id }); }}
              >
                {label}
              </button>
            ))}
          </div>
        </Section>

        <Section title="雷达 · 双倍易伤">
          <div className="flex gap-2 items-end">
            <label htmlFor="radar-target" className="sr-only">选择标记目标</label>
            <select
              id="radar-target"
              className="flex-1 bg-gray-800 border border-gray-600 rounded text-xs px-2 py-1 text-gray-200"
              value={radarTarget}
              onChange={(e) => setRadarTarget(Number(e.target.value))}
            >
              <option value={1}>英雄</option>
              <option value={2}>工程</option>
              <option value={3}>步兵3</option>
              <option value={4}>步兵4</option>
              <option value={5}>步兵5</option>
              <option value={6}>空中</option>
              <option value={7}>哨兵</option>
            </select>
            <button
              className="btn btn-danger shrink-0"
              onClick={() => send('MapClickInfoNotify', {
                is_send_all: 2,
                robot_id: new Uint8Array([]),
                mode: 2,
                enemy_id: radarTarget,
                type: 1,
                ascii: 0,
                screen_x: 0, screen_y: 0,
                map_x: 0, map_y: 0,
              })}
            >
              标记双倍易伤
            </button>
          </div>
        </Section>

        <Section title="飞镖">
          <div className="flex gap-2 items-end">
            <label htmlFor="dart-target" className="sr-only">选择飞镖目标</label>
            <select
              id="dart-target"
              className="flex-1 bg-gray-800 border border-gray-600 rounded text-xs px-2 py-1 text-gray-200"
              value={dartTarget}
              onChange={(e) => setDartTarget(Number(e.target.value))}
            >
              <option value={1}>前哨站</option>
              <option value={2}>基地固定</option>
              <option value={3}>基地随机固定</option>
              <option value={4}>基地随机移动</option>
              <option value={5}>基地末端移动</option>
            </select>
            <button className="btn btn-secondary" onClick={() => send('DartCommand', { target_id: dartTarget, open: true })}>
              开闸
            </button>
            <button className="btn btn-danger" onClick={() => send('DartCommand', { target_id: dartTarget, launch_confirm: true })}>
              发射
            </button>
          </div>
        </Section>

        <Section title="其他">
          <div className="flex gap-1.5 flex-wrap">
            <button className="btn btn-secondary" onClick={() => send('HeroDeployModeEventCommand', { mode: 1 })}>
              英雄部署
            </button>
            <button className="btn btn-secondary" onClick={() => send('HeroDeployModeEventCommand', { mode: 0 })}>
              退出部署
            </button>
            <button className="btn btn-secondary" onClick={() => send('RuneActivateCommand', { activate: 1 })}>
              激活能量机关
            </button>
            <button className="btn btn-primary" onClick={() => send('AirSupportCommand', { command_id: 1 })}>
              免费空支
            </button>
            <button className="btn btn-danger" onClick={() => send('AirSupportCommand', { command_id: 2 })}>
              金币空支
            </button>
            <button className="btn btn-secondary" onClick={() => send('AirSupportCommand', { command_id: 3 })}>
              中断空支
            </button>
          </div>
        </Section>
      </div>
    </div>
  );
};

export default ControlPanel;
