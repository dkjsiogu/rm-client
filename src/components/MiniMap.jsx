// 小地图 - 显示机器人位置和雷达信息
import React, { useRef, useEffect } from 'react';
import useGameStore from '../stores/gameStore';

const FIELD_W = 28.0;
const FIELD_H = 15.0;

const ROBOT_COLORS = {};
for (let i = 1; i <= 11; i++) ROBOT_COLORS[i] = '#ef4444';
for (let i = 101; i <= 111; i++) ROBOT_COLORS[i] = '#3b82f6';

const ROBOT_TYPE_SHORT = { 1: 'H', 2: 'E', 3: 'I', 4: 'A', 5: 'S', 6: 'D', 7: 'R' };

const getRobotLabel = (id) => {
  const base = id > 100 ? id - 100 : id;
  return ROBOT_TYPE_SHORT[base] || String(base);
};

const MiniMap = () => {
  const canvasRef = useRef(null);
  const dataRef = useRef({ selfPos: { x: 0, y: 0, yaw: 0 }, radarInfo: [], robotId: 0 });
  const rafRef = useRef(null);

  // Zustand transient 订阅，绕过 React 渲染管线
  useEffect(() => {
    const state = useGameStore.getState();
    dataRef.current.selfPos = state.robotPosition;
    dataRef.current.radarInfo = state.radarInfo;
    dataRef.current.robotId = state.robotStatic.robot_id;

    const unsub = useGameStore.subscribe((state) => {
      dataRef.current.selfPos = state.robotPosition;
      dataRef.current.radarInfo = state.radarInfo;
      dataRef.current.robotId = state.robotStatic.robot_id;
    });

    return () => unsub();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);

      const w = rect.width;
      const h = rect.height;
      const pad = 8;
      const mapW = w - pad * 2;
      const mapH = h - pad * 2;

      const toScreen = (x, y) => [
        pad + (x / FIELD_W) * mapW,
        pad + (1 - y / FIELD_H) * mapH,
      ];

      ctx.fillStyle = '#0a0f1a';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(51, 65, 85, 0.4)';
      ctx.lineWidth = 0.5;
      for (let gx = 0; gx <= FIELD_W; gx += 2) {
        const [sx] = toScreen(gx, 0);
        ctx.beginPath(); ctx.moveTo(sx, pad); ctx.lineTo(sx, h - pad); ctx.stroke();
      }
      for (let gy = 0; gy <= FIELD_H; gy += 2) {
        const [, sy] = toScreen(0, gy);
        ctx.beginPath(); ctx.moveTo(pad, sy); ctx.lineTo(w - pad, sy); ctx.stroke();
      }

      ctx.strokeStyle = 'rgba(100, 116, 139, 0.6)';
      ctx.lineWidth = 1;
      ctx.strokeRect(pad, pad, mapW, mapH);

      ctx.strokeStyle = 'rgba(100, 116, 139, 0.3)';
      ctx.setLineDash([4, 4]);
      const [mx] = toScreen(FIELD_W / 2, 0);
      ctx.beginPath(); ctx.moveTo(mx, pad); ctx.lineTo(mx, h - pad); ctx.stroke();
      ctx.setLineDash([]);

      const { selfPos, radarInfo, robotId } = dataRef.current;

      radarInfo.forEach((r) => {
        const [rx, ry] = toScreen(r.target_pos_x, r.target_pos_y);
        const color = ROBOT_COLORS[r.target_robot_id] || '#94a3b8';

        if (r.is_high_light === 1) {
          ctx.strokeStyle = color;
          ctx.globalAlpha = 0.3;
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(rx, ry, 10, 0, Math.PI * 2); ctx.stroke();
          ctx.globalAlpha = 1;
        }

        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(rx, ry, 4, 0, Math.PI * 2); ctx.fill();

        if (r.torward_angle != null) {
          const rad = (r.torward_angle * Math.PI) / 180;
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx + Math.cos(rad) * 8, ry - Math.sin(rad) * 8);
          ctx.stroke();
        }

        ctx.fillStyle = color;
        ctx.font = '9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(getRobotLabel(r.target_robot_id), rx, ry - 7);
      });

      if (robotId > 0) {
        const [sx, sy] = toScreen(selfPos.x, selfPos.y);
        const selfColor = ROBOT_COLORS[robotId] || '#22d3ee';

        ctx.strokeStyle = selfColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx - 5, sy + 5);
        ctx.lineTo(sx, sy - 6);
        ctx.lineTo(sx + 5, sy + 5);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = selfColor;
        ctx.globalAlpha = 0.4;
        ctx.fill();
        ctx.globalAlpha = 1;

        if (selfPos.yaw != null) {
          const rad = (selfPos.yaw * Math.PI) / 180;
          ctx.strokeStyle = '#22d3ee';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + Math.cos(rad) * 12, sy - Math.sin(rad) * 12);
          ctx.stroke();
        }
      }

      ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
      ctx.font = '8px monospace';
      ctx.textAlign = 'left';
      ctx.fillText('0,0', pad + 2, h - pad - 2);
      ctx.textAlign = 'right';
      ctx.fillText(`${FIELD_W},${FIELD_H}`, w - pad - 2, pad + 10);

      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);

    const onResize = () => {
      // resize 时 raf 循环自动处理新尺寸
    };
    window.addEventListener('resize', onResize);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const radarCount = useGameStore((s) => s.radarInfo.length);

  return (
    <div className="panel h-full flex flex-col">
      <div className="panel-title flex justify-between items-center">
        <span>小地图</span>
        <span className="text-[10px] text-gray-500 normal-case font-normal">
          {radarCount} 目标
        </span>
      </div>
      <div className="flex-1 relative">
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
      </div>
    </div>
  );
};

export default MiniMap;
