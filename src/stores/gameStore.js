// 全局游戏状态管理
import { create } from 'zustand';

const RADAR_EMA_ALPHA = 0.3;
let toastIdCounter = 0;

const useGameStore = create((set, get) => ({
  // 连接状态
  connection: { mqtt: false, udp: false, ws: false },

  // 比赛状态
  gameStatus: {
    current_round: 0, total_rounds: 0,
    red_score: 0, blue_score: 0,
    current_stage: 0, stage_countdown_sec: 0, stage_elapsed_sec: 0,
    is_paused: false,
  },

  // 全局单位状态
  globalUnit: {
    base_health: 0, base_status: 0, base_shield: 0,
    outpost_health: 0, outpost_status: 0,
    enemy_base_health: 0, enemy_base_status: 0, enemy_base_shield: 0,
    enemy_outpost_health: 0, enemy_outpost_status: 0,
    robot_health: [], robot_bullets: [],
    total_damage_ally: 0, total_damage_enemy: 0,
  },

  // 后勤状态
  logistics: {
    remaining_economy: 0, total_economy_obtained: 0,
    tech_level: 0, encryption_level: 0,
  },

  // 机器人静态状态
  robotStatic: {
    connection_state: 0, field_state: 0, alive_state: 0,
    robot_id: 0, robot_type: 0,
    performance_system_shooter: 0, performance_system_chassis: 0,
    level: 0, max_health: 0, max_heat: 0, heat_cooldown_rate: 0,
    max_power: 0, max_buffer_energy: 0, max_chassis_energy: 0,
  },

  // 机器人动态状态
  robotDynamic: {
    current_health: 0, current_heat: 0, last_projectile_fire_rate: 0,
    current_chassis_energy: 0, current_buffer_energy: 0,
    current_experience: 0, experience_for_upgrade: 0,
    total_projectiles_fired: 0, remaining_ammo: 0,
    is_out_of_combat: false, out_of_combat_countdown: 0,
    can_remote_heal: false, can_remote_ammo: false,
  },

  // 机器人模块状态
  robotModules: {},

  // 机器人位置
  robotPosition: { x: 0, y: 0, z: 0, yaw: 0 },

  // Buff 列表
  buffs: [],

  // 判罚信息
  penalty: null,

  // 复活状态
  respawnStatus: null,

  // 受伤统计
  injuryStat: null,

  // 事件日志
  events: [],

  // 雷达信息
  radarInfo: [],

  // 哨兵状态
  sentryStatus: { posture_id: 0, is_weakened: false },

  // 飞镖状态
  dartStatus: { target_id: 0, open: 0 },

  // 空中支援状态
  airSupport: { airsupport_status: 0, left_time: 0, cost_coins: 0 },

  // 科技核心
  techCore: { maximum_difficulty_level: 0, status: 0 },

  // 能量机关
  runeStatus: { rune_status: 0, activated_arms: 0, average_rings: 0 },

  // 性能体系
  performanceSync: { shooter: 0, chassis: 0, sentry_control: 0 },

  // 部署模式
  deployMode: { status: 0 },

  // 指令回执（哨兵控制结果）
  cmdFeedback: null,

  // Toast 通知队列
  toasts: [],

  // 更新方法
  updateConnection: (status) => set({ connection: { ...get().connection, ...status } }),

  addToast: (message, type = 'info') => {
    const id = ++toastIdCounter;
    const toast = { id, message, type, timestamp: Date.now() };
    set({ toasts: [...get().toasts, toast] });
    setTimeout(() => {
      set({ toasts: get().toasts.filter((t) => t.id !== id) });
    }, 3000);
  },

  removeToast: (id) => {
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },

  handleMessage: (topic, data) => {
    const handlers = {
      GameStatus: () => set({ gameStatus: data }),
      GlobalUnitStatus: () => set({ globalUnit: data }),
      GlobalLogisticsStatus: () => set({ logistics: data }),
      GlobalSpecialMechanism: () => set({ specialMechanism: data }),
      RobotStaticStatus: () => set({ robotStatic: data }),
      RobotDynamicStatus: () => set({ robotDynamic: data }),
      RobotModuleStatus: () => set({ robotModules: data }),
      RobotPosition: () => set({ robotPosition: data }),
      RobotRespawnStatus: () => set({ respawnStatus: data }),
      RobotInjuryStat: () => set({ injuryStat: data }),
      PenaltyInfo: () => set({ penalty: data }),
      SentryStatusSync: () => set({ sentryStatus: data }),
      DartSelectTargetStatusSync: () => set({ dartStatus: data }),
      AirSupportStatusSync: () => set({ airSupport: data }),
      TechCoreMotionStateSync: () => set({ techCore: data }),
      RuneStatusSync: () => set({ runeStatus: data }),
      RobotPerformanceSelectionSync: () => set({ performanceSync: data }),
      DeployModeStatusSync: () => set({ deployMode: data }),
      Buff: () => {
        const buffs = [...get().buffs];
        const idx = buffs.findIndex(b => b.robot_id === data.robot_id && b.buff_type === data.buff_type);
        if (idx >= 0) {
          if (data.buff_left_time > 0) buffs[idx] = data;
          else buffs.splice(idx, 1);
        } else if (data.buff_left_time > 0) {
          buffs.push(data);
        }
        set({ buffs });
      },
      Event: () => {
        const events = [{ ...data, timestamp: Date.now() }, ...get().events].slice(0, 100);
        set({ events });
      },
      RadarInfoToClient: () => {
        const radarInfo = [...get().radarInfo];
        const idx = radarInfo.findIndex(r => r.target_robot_id === data.target_robot_id);
        if (idx >= 0) {
          const old = radarInfo[idx];
          radarInfo[idx] = {
            ...data,
            target_pos_x: RADAR_EMA_ALPHA * data.target_pos_x + (1 - RADAR_EMA_ALPHA) * old.target_pos_x,
            target_pos_y: RADAR_EMA_ALPHA * data.target_pos_y + (1 - RADAR_EMA_ALPHA) * old.target_pos_y,
          };
        } else {
          radarInfo.push(data);
        }
        set({ radarInfo });
      },
      SentryCtrlResult: () => {
        set({ cmdFeedback: { ...data, timestamp: Date.now() } });
        const SENTRY_CMD_NAMES = {
          1: '补血点补弹', 2: '补给站补弹', 3: '远程补弹', 4: '远程回血',
          5: '确认复活', 6: '金币复活', 7: '地图标点',
          8: '进攻姿态', 9: '防御姿态', 10: '移动姿态',
        };
        const cmdName = SENTRY_CMD_NAMES[data.command_id] || `指令#${data.command_id}`;
        if (data.result_code === 0) {
          get().addToast(`哨兵 ${cmdName} 执行成功`, 'success');
        } else {
          get().addToast(`哨兵 ${cmdName} 执行失败 (code: ${data.result_code})`, 'error');
        }
      },
    };

    const handler = handlers[topic];
    if (handler) handler();
  },
}));

export default useGameStore;
