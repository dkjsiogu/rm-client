// 全局 Toast 通知 - 指令回执、系统提示
import React from 'react';
import useGameStore from '../stores/gameStore';

const TYPE_STYLE = {
  success: 'bg-green-900/90 border-green-600 text-green-300',
  error: 'bg-red-900/90 border-red-600 text-red-300',
  info: 'bg-cyan-900/90 border-cyan-600 text-cyan-300',
  warn: 'bg-yellow-900/90 border-yellow-600 text-yellow-300',
};

const TYPE_ICON = {
  success: '\u2713',
  error: '\u2717',
  info: '\u2139',
  warn: '\u26A0',
};

const Toast = () => {
  const toasts = useGameStore((s) => s.toasts);
  const removeToast = useGameStore((s) => s.removeToast);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-14 right-4 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-mono backdrop-blur-sm shadow-lg animate-slide-in ${TYPE_STYLE[t.type] || TYPE_STYLE.info}`}
          onClick={() => removeToast(t.id)}
        >
          <span className="text-sm">{TYPE_ICON[t.type] || TYPE_ICON.info}</span>
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
};

export default Toast;
