// 视频播放器 - MSE + Canvas HUD 叠加（准星 + 弹道落点预测）
import React, { useRef, useEffect, useState } from 'react';
import useGameStore from '../stores/gameStore';

const BUFFER_TRIM_THRESHOLD = 30;
const BUFFER_KEEP_SEC = 5;

// 弹道物理常量 (与 vision_25/tools/trajectory.cpp 一致)
const GRAVITY = 9.7833;
// 默认弹速：17mm ≈ 23 m/s, 42mm ≈ 15 m/s
const BULLET_SPEED_17MM = 23;
const BULLET_SPEED_42MM = 15;
// BDC 标尺距离档位 (米)
const BDC_DISTANCES = [2, 4, 6, 8, 10];
// 假设相机垂直 FOV (基于 vision_25 标定: fy≈1818, h≈1080 → half_fov≈16.5°)
const CAMERA_HALF_VFOV_RAD = 16.5 * Math.PI / 180;

function calcGravityDrop(v0, distance) {
  if (v0 <= 0 || distance <= 0) return 0;
  const t = distance / v0;
  return 0.5 * GRAVITY * t * t;
}

const VideoPlayer = ({ onVideoRef }) => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const sourceBufferRef = useRef(null);
  const mediaSourceRef = useRef(null);
  const queueRef = useRef([]);
  const statsRef = useRef({ frames: 0, bytes: 0, lastTime: Date.now() });
  const [fps, setFps] = useState(0);
  const [videoReady, setVideoReady] = useState(false);

  // 从 store 获取机器人类型以决定弹速
  const robotType = useGameStore((s) => s.robotStatic.robot_type);
  const bulletSpeed = robotType === 1 ? BULLET_SPEED_42MM : BULLET_SPEED_17MM;

  const syncToBufferedRange = () => {
    const video = videoRef.current;
    if (!video || video.buffered.length === 0) return;

    const start = video.buffered.start(0);
    const end = video.buffered.end(video.buffered.length - 1);
    const target = Math.max(start, end - 0.25);

    if (video.currentTime < start || video.currentTime > end) {
      try {
        video.currentTime = target;
      } catch (_) {}
    }
  };

  const ensurePlayback = () => {
    const video = videoRef.current;
    if (!video || !video.paused) return;

    void video.play().then(() => {
      setVideoReady(true);
    }).catch(() => {});
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const ms = new MediaSource();
    mediaSourceRef.current = ms;
    video.src = URL.createObjectURL(ms);

    ms.addEventListener('sourceopen', () => {
      try {
        const sb = ms.addSourceBuffer('video/mp4; codecs="avc1.42E01E"');
        sb.mode = 'sequence';
        sourceBufferRef.current = sb;

        sb.addEventListener('updateend', () => {
          syncToBufferedRange();
          ensurePlayback();

          try {
            if (sb.buffered.length > 0 && video.currentTime > BUFFER_KEEP_SEC) {
              const buffStart = sb.buffered.start(0);
              const trimEnd = video.currentTime - BUFFER_KEEP_SEC;
              if (trimEnd > buffStart && !sb.updating) {
                sb.remove(buffStart, trimEnd);
                return;
              }
            }
          } catch (_) {}

          if (queueRef.current.length > 0 && !sb.updating) {
            sb.appendBuffer(queueRef.current.shift());
          }
        });
      } catch (e) {
        console.error('MSE 初始化失败:', e);
      }
    });

    const handlePlaying = () => setVideoReady(true);
    const handleWaiting = () => setVideoReady(false);
    const handleLoadedData = () => {
      syncToBufferedRange();
      ensurePlayback();
    };
    video.addEventListener('playing', handlePlaying);
    video.addEventListener('waiting', handleWaiting);
    video.addEventListener('loadeddata', handleLoadedData);
    ensurePlayback();

    return () => {
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('waiting', handleWaiting);
      video.removeEventListener('loadeddata', handleLoadedData);
      if (ms.readyState === 'open') {
        try { ms.endOfStream(); } catch (_) {}
      }
    };
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      const s = statsRef.current;
      const now = Date.now();
      const elapsed = (now - s.lastTime) / 1000;
      if (elapsed > 0) {
        setFps(Math.round(s.frames / elapsed));
        s.frames = 0;
        s.lastTime = now;
      }
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!onVideoRef) return;

    onVideoRef((data) => {
      const sb = sourceBufferRef.current;
      if (!sb) return;

      statsRef.current.frames++;
      statsRef.current.bytes += data.length;

      const buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);

      if (sb.updating || queueRef.current.length > 0) {
        queueRef.current.push(buffer);
        while (queueRef.current.length > BUFFER_TRIM_THRESHOLD) {
          queueRef.current.shift();
        }
      } else {
        try {
          sb.appendBuffer(buffer);
          syncToBufferedRange();
          ensurePlayback();
        } catch (e) {
          if (e.name === 'QuotaExceededError') {
            try {
              if (sb.buffered.length > 0 && !sb.updating) {
                const end = Math.max(0, videoRef.current.currentTime - 1);
                sb.remove(sb.buffered.start(0), end);
              }
            } catch (_) {}
          }
          queueRef.current.push(buffer);
        }
      }
    });
  }, [onVideoRef]);

  // HUD 准星 + BDC 弹道落点标尺 (DPR 适配)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.offsetWidth;
      const h = canvas.offsetHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);

      const cx = w / 2;
      const cy = h / 2;

      // --- 十字准星 ---
      ctx.strokeStyle = 'rgba(0, 255, 255, 0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 20, cy); ctx.lineTo(cx - 8, cy);
      ctx.moveTo(cx + 8, cy); ctx.lineTo(cx + 20, cy);
      ctx.moveTo(cx, cy - 20); ctx.lineTo(cx, cy - 8);
      ctx.moveTo(cx, cy + 8); ctx.lineTo(cx, cy + 20);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 0, 0, 0.8)';
      ctx.beginPath();
      ctx.arc(cx, cy, 2, 0, Math.PI * 2);
      ctx.fill();

      // --- BDC 弹道落点预测标尺 ---
      // 每个距离档位计算重力落差，换算为画面像素偏移
      const halfH = h / 2;
      ctx.font = '9px monospace';
      ctx.textAlign = 'left';

      for (const dist of BDC_DISTANCES) {
        const drop = calcGravityDrop(bulletSpeed, dist);
        const dropAngle = Math.atan2(drop, dist);
        const pxOffset = (dropAngle / CAMERA_HALF_VFOV_RAD) * halfH;
        const y = cy + pxOffset;

        if (y > h - 10) continue;

        // 水平刻度线
        ctx.strokeStyle = 'rgba(255, 200, 0, 0.4)';
        ctx.lineWidth = 0.8;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(cx - 14, y);
        ctx.lineTo(cx + 14, y);
        ctx.stroke();
        ctx.setLineDash([]);

        // 小圆点
        ctx.fillStyle = 'rgba(255, 200, 0, 0.6)';
        ctx.beginPath();
        ctx.arc(cx, y, 1.5, 0, Math.PI * 2);
        ctx.fill();

        // 距离标签
        ctx.fillStyle = 'rgba(255, 200, 0, 0.5)';
        ctx.fillText(`${dist}m`, cx + 18, y + 3);
      }

      // 连接弹道曲线 (抛物线连线)
      ctx.strokeStyle = 'rgba(255, 200, 0, 0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      let started = false;
      for (let d = 0.5; d <= 12; d += 0.5) {
        const drop = calcGravityDrop(bulletSpeed, d);
        const dropAngle = Math.atan2(drop, d);
        const pxOffset = (dropAngle / CAMERA_HALF_VFOV_RAD) * halfH;
        const y = cy + pxOffset;
        if (y > h - 5) break;
        if (!started) { ctx.moveTo(cx, y); started = true; }
        else ctx.lineTo(cx, y);
      }
      ctx.stroke();
    };

    const handleResize = () => draw();
    window.addEventListener('resize', handleResize);
    draw();
    return () => window.removeEventListener('resize', handleResize);
  }, [bulletSpeed]);

  return (
    <div className="w-full h-full relative bg-gray-950">
      {!videoReady && (
        <div className="absolute inset-0 flex items-center justify-center z-0">
          <div className="flex flex-col items-center gap-2">
            <div className="w-8 h-8 border-3 border-gray-600 border-t-cyan-500 rounded-full animate-spin" />
            <span className="text-gray-500 font-mono text-sm">等待视频流...</span>
          </div>
        </div>
      )}

      <video
        ref={videoRef}
        className="w-full h-full object-contain relative z-10"
        autoPlay
        muted
        playsInline
      />

      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full z-20 pointer-events-none"
      />

      <div className="absolute top-2 left-2 z-30 bg-black/70 px-2 py-1 rounded text-[10px] text-cyan-400 font-mono border border-gray-700/50">
        FPS: {fps} | H.264 | {bulletSpeed}m/s
      </div>
    </div>
  );
};

export default VideoPlayer;
