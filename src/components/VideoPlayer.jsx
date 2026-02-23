// 视频播放器 - MSE + Canvas HUD 叠加
import React, { useRef, useEffect, useState } from 'react';

const BUFFER_TRIM_THRESHOLD = 30;
const BUFFER_KEEP_SEC = 5;

const VideoPlayer = ({ onVideoRef }) => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const sourceBufferRef = useRef(null);
  const mediaSourceRef = useRef(null);
  const queueRef = useRef([]);
  const statsRef = useRef({ frames: 0, bytes: 0, lastTime: Date.now() });
  const [fps, setFps] = useState(0);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const ms = new MediaSource();
    mediaSourceRef.current = ms;
    video.src = URL.createObjectURL(ms);

    ms.addEventListener('sourceopen', () => {
      try {
        const sb = ms.addSourceBuffer('video/mp4; codecs="avc1.42E01E"');
        sourceBufferRef.current = sb;

        sb.addEventListener('updateend', () => {
          // 清理已播放的旧缓冲数据，防止内存溢出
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

    return () => {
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

  // HUD 准星绘制 (DPR 适配)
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
    };

    const handleResize = () => draw();
    window.addEventListener('resize', handleResize);
    draw();
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <div className="w-full h-full relative bg-gray-950">
      <div className="absolute inset-0 flex items-center justify-center z-0">
        <div className="flex flex-col items-center gap-2">
          <div className="w-8 h-8 border-3 border-gray-600 border-t-cyan-500 rounded-full animate-spin" />
          <span className="text-gray-500 font-mono text-sm">等待视频流...</span>
        </div>
      </div>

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
        FPS: {fps} | H.264
      </div>
    </div>
  );
};

export default VideoPlayer;
