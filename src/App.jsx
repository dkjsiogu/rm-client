// 应用主布局 - 全屏 HUD 风格
import React, { useCallback } from 'react';
import ConnectionBar from './components/ConnectionBar';
import VideoPlayer from './components/VideoPlayer';
import GameStatusPanel from './components/GameStatusPanel';
import EnemyInfoPanel from './components/EnemyInfoPanel';
import RobotPanel from './components/RobotPanel';
import ControlPanel from './components/ControlPanel';
import EventLog from './components/EventLog';
import MiniMap from './components/MiniMap';
import Toast from './components/Toast';
import useWebSocket from './hooks/useWebSocket';

const App = () => {
  const videoDataRef = React.useRef(null);

  const handleVideoData = useCallback((data) => {
    if (videoDataRef.current) {
      videoDataRef.current(data);
    }
  }, []);

  const { sendCommand } = useWebSocket(handleVideoData);

  return (
    <div className="flex flex-col h-screen w-screen p-2 gap-2">
      <ConnectionBar />
      <Toast />

      <div className="flex flex-1 gap-2 overflow-hidden flex-col lg:flex-row">
        <div className="flex flex-col w-full lg:w-[60%] gap-2 h-full min-h-0">
          <div className="flex-1 relative rounded-lg overflow-hidden border border-gray-700 bg-black">
            <VideoPlayer onVideoRef={(fn) => { videoDataRef.current = fn; }} />
          </div>
          <div className="h-40 shrink-0">
            <EventLog />
          </div>
        </div>

        <div className="w-full lg:w-[40%] flex flex-col gap-2 overflow-y-auto pr-1 min-h-0">
          <GameStatusPanel />
          <EnemyInfoPanel />
          <div className="h-52 shrink-0">
            <MiniMap />
          </div>
          <RobotPanel />
          <ControlPanel sendCommand={sendCommand} />
        </div>
      </div>
    </div>
  );
};

export default App;
