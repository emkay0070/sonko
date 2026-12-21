import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Pause,
  PlayCircle,
  RotateCcw,
  Settings,
  Smartphone,
  Volume2,
  VolumeX,
  Footprints,
  Home,
  ShoppingBag,
  Wind,
  Globe,
  Heart,
  Target,
  Timer,
  Trophy,
} from 'lucide-react';
import { AchievementsModal, AchievementGlyph } from './AchievementsModal';
import { AchievementToast } from './AchievementToast';
import { GameplayToasts } from './hud/GameplayToasts';
import { VirtualGameController } from './hud/VirtualGameController';
import { PerfDiagnosticsPanel } from './dev/PerfDiagnosticsPanel';
import { AdSimulatorModal } from './AdSimulatorModal';
import { CharacterCustomizerModal } from './CharacterCustomizerModal';
import { ConsentBanner } from './ConsentBanner';
import { CourtyardStallModal, CowrieIcon } from './CourtyardStallModal';
import { GameLoadingScreen } from './GameLoadingScreen';
import {
  DailyStreakModal,
  JustClaimedDailyInfo,
} from './DailyStreakModal';
import { LobbyHomeOverlay } from './lobby/LobbyHomeOverlay';
import { LobbyTabId, LobbyTopBar } from './lobby/LobbyTopBar';
import {
  CompeteExperienceView,
  CompetePillarId,
  CompeteViewState,
} from './lobby/CompeteExperienceView';
import {
  getExperienceIdForMode,
  PlayExperienceId,
  PlayExperienceView,
  PlaySubView,
} from './lobby/PlayExperienceView';
import {
  SocialExperienceView,
  SocialSubView,
  triggerCompanionSocialReaction,
} from './lobby/SocialExperienceView';
import { WorldExperienceView, WorldSubView } from './lobby/WorldExperienceView';
import { OfflineIndicator } from './OfflineIndicator';
import { OnlineLobbyModal } from './OnlineLobbyModal';
import { PWAInstallButton } from './PWAInstallButton';
import { QuickMatchModal } from './QuickMatchModal';
import { SettingsModal } from './SettingsModal';
import { AdvancedToolsModal } from './AdvancedToolsModal';
import { TourModal } from './TourModal';
import { UpdateNotification } from './UpdateNotification';
import { PlayerHudAvatar, UI_BORDER, UI_CONTROL, UI_SURFACE } from './ui';
import { TraditionalOrdinarySandboxOverlay } from './TraditionalOrdinarySandboxOverlay';
import type { AgreedChanceAllowance } from '../game/architecture/rulesetRegistry';
import type { TraditionalSandboxSnapshot } from '../scene3d/traditionalSandboxDriver';
import {
  CharacterViewportPose,
  CompoundCameraPreset,
  GraphicsSettingsPayload,
  LobbyPreviewState,
  RoamNavMode,
  SpeechState,
  UgandanCompoundHandle,
  UgandanCompoundViewport,
} from './UgandanCompoundViewport';
import { SceneLoadProgress } from '../scene3d/assetProgress';
import { useDeviceTilt } from '../hooks/useDeviceTilt';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { checkForUpdates } from '../game/appUpdate';
import {
  buildTraditionalCompoundPreviewData,
  type TraditionalCourtPreviewMode,
} from '../game/architecture/traditionalPreviewPreset';
import { adService, applyAdConsentPreference } from '../game/adService';
import { sonkoAudio } from '../game/audio';
import { sonkoVoice } from '../game/voiceEngine';
import { OnlineRoomState, sonkoOnline } from '../game/onlineClient';
import {
  ACHIEVEMENT_CATALOG,
  AchievementSpec,
  evaluateAchievements,
  LiveAchievementContext,
} from '../game/achievements';
import {
  applyDailyMissionReroll,
  DailyMissionSpec,
  evaluateDailyMissionMatch,
  syncDailyMissionForToday,
} from '../game/dailyMission';
import { applyDailyLoginCheckIn, getLocalDateKey } from '../game/dailyStreak';
import {
  getOrCreateLeaderboardPlayerId,
  loadPlayerDisplayName,
  savePlayerDisplayName,
  submitGlobalLeaderboardScore,
} from '../game/leaderboard';
import {
  AvatarCustomization,
  COURT_VENUES,
  getPlaceSpec,
  getVenueSpec,
  loadProgression,
  OUTFIT_CATALOG,
  ProgressionData,
  saveProgression,
  STENCIL_CATALOG,
  STONE_CATALOG,
  WORLD_PLACES,
  WorldPlaceId,
} from '../game/progression';
import {
  applyLoadoutToProgression,
  hydrateAvatarLoadout,
  scheduleAvatarLoadoutSync,
} from '../game/avatarLoadoutService';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  PeriodPreset,
  saveSettings,
  SonkoSettings,
} from '../game/settings';
import {
  loadMatchPreferences,
  type PlayableRulesetId,
  saveMatchPreferences,
} from '../game/matchPreferences';
import {
  countActiveModifiers,
  createDefaultModifiers,
  getActiveModifierSpecs,
} from '../game/difficulty';
import { getDifficultyLabel } from '../game/matchLabels';
import {
  ChallengeModifierId,
  ChallengeModifiers,
  CourtSize,
  CourtVenueId,
  Difficulty,
  GameScreen,
  HudSnapshot,
  MatchRewardSummary,
  MonetizationStatus,
  OutfitId,
  PlayerState,
  PlayMode,
  StencilId,
  StoneId,
  WeatherMode,
} from '../game/types';

const INITIAL_HUD: HudSnapshot = {
  screen: 'TITLE_MENU',
  mode: 'VS_BOT',
  difficulty: 'NORMAL',
  challengeModifiers: createDefaultModifiers(),
  courtSize: 10,
  venue: 'kampala_murram',
  windX: 0,
  puddleSquares: [],
  weatherCondition: 'clear',
  weatherMode: 'auto',
  weatherLabel: 'Clear Sky',
  activePlayerIndex: 0,
  players: [
    {
      id: 0,
      teamId: 0,
      name: 'Player 1',
      isBot: false,
      hairStyle: 'braids',
      skinTone: '#6B3A24',
      primaryColor: '#15803D',
      accentColor: '#FBBF24',
      targetSquare: 1,
      cyclesCompleted: 0,
      score: 0,
      housesOwned: [],
      streak: 0,
      bestStreak: 0,
      perfectTosses: 0,
      fouls: 0,
      roundsCleared: 0,
      lives: 0,
      maxLives: 0,
    },
    {
      id: 1,
      teamId: 1,
      name: 'Amina (Bot)',
      isBot: true,
      hairStyle: 'bun',
      skinTone: '#7A4329',
      primaryColor: '#B91C1C',
      accentColor: '#FDE047',
      targetSquare: 1,
      cyclesCompleted: 0,
      score: 0,
      housesOwned: [],
      streak: 0,
      bestStreak: 0,
      perfectTosses: 0,
      fouls: 0,
      roundsCleared: 0,
      lives: 0,
      maxLives: 0,
    },
  ],
  teamScores: [0, 0],
  teamTargets: [1, 1],
  teamLives: [0, 0],
  livesEnabled: false,
  maxLives: 0,
  phase: 'TOSS_AIM',
  balance: 100,
  balanceSway: 0,
  isBalancingOneFoot: false,
  hopNextStepLabel: null,
  hopTimerRemaining: null,
  hopTimerMax: null,
  scoopCheckActive: false,
  scoopGaugePos: 0.5,
  scoopSweetCenter: 0.5,
  scoopSweetWidth: 0.36,
  scoopAttemptsLeft: 0,
  landingPreviewMode: 'full',
  aimPower: 0.06,
  isCharging: false,
  statusBanner: 'Hold Click or Space — Release inside Square 1',
  foulReason: null,
  winnerTeamId: null,
  winnerLabel: null,
  winReason: null,
  houses: {},
  turnCount: 1,
  lastMatchReward: null,
};

const ALL_INSPECT_CAMERAS: Array<{ id: CompoundCameraPreset; label: string }> = [
  { id: 'lobby_home', label: 'Hero Stage' },
  { id: 'lobby_world', label: 'Wide Yard' },
  { id: 'characters', label: 'Cast Lineup' },
  { id: 'courtyard', label: 'Courtyard' },
  { id: 'gate_path', label: 'Gate Trail' },
  { id: 'east_clearing', label: 'East Clearing' },
  { id: 'east_neighbor', label: 'East Neighbour' },
  { id: 'terraced_hills', label: 'Terraced Hills' },
  { id: 'forest_ridge', label: 'Forest Ridge' },
  { id: 'far_overlook', label: 'Far Hills' },
  { id: 'drone_vista', label: 'Drone Vista' },
  { id: 'play', label: 'Dynamic' },
  { id: 'eye_view', label: 'Eye View' },
  { id: 'aim_target', label: 'Aim Focus' },
  { id: 'top_aim', label: 'Top-Down' },
  { id: 'ground_low', label: 'Ground Low' },
  { id: 'veranda', label: 'Veranda' },
  { id: 'overhead', label: 'Overhead' },
];

function getCameraPresetForSocialSubView(subView: SocialSubView): CompoundCameraPreset {
  switch (subView) {
    case 'MY_IDENTITY':
      return 'lobby_identity';
    case 'COURTYARD_LIFE':
      return 'characters';
    case 'PLAY_TOGETHER':
    default:
      return 'lobby_home';
  }
}

function getCameraPresetForLobbyTab(
  tab: LobbyTabId,
  socialSubView: SocialSubView = 'MY_IDENTITY'
): CompoundCameraPreset {
  switch (tab) {
    case 'PLAY':
      return 'lobby_play';
    case 'COMPETE':
      return 'lobby_compete';
    case 'WORLD':
      return 'lobby_world';
    case 'SOCIAL':
      return getCameraPresetForSocialSubView(socialSubView);
    case 'HOME':
    default:
      return 'lobby_home';
  }
}

export function SonkoGameExperience() {
  const compoundRef = useRef<UgandanCompoundHandle | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const hudScreenRef = useRef<GameScreen>(INITIAL_HUD.screen);
  hudScreenRef.current = hud.screen;
  const [initialMatchPrefs] = useState(() => loadMatchPreferences());
  const [selectedRulesetId, setSelectedRulesetId] = useState<PlayableRulesetId>(
    initialMatchPrefs.rulesetId
  );
  const [selectedOrdinaryChances, setSelectedOrdinaryChances] = useState<AgreedChanceAllowance>(0);
  const [selectedMode, setSelectedMode] = useState<PlayMode>(initialMatchPrefs.mode);
  const [selectedPlayExpId, setSelectedPlayExpId] = useState<PlayExperienceId>(() =>
    getExperienceIdForMode(initialMatchPrefs.mode)
  );
  const [selectedDifficulty, setSelectedDifficulty] = useState<Difficulty>(initialMatchPrefs.difficulty);
  const [selectedModifiers, setSelectedModifiers] = useState<ChallengeModifiers>(
    initialMatchPrefs.modifiers
  );
  const [selectedCourtSize, setSelectedCourtSize] = useState<CourtSize>(initialMatchPrefs.courtSize);
  const [selectedPlace, setSelectedPlace] = useState<WorldPlaceId>(initialMatchPrefs.place);
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodPreset>(initialMatchPrefs.period);
  const [selectedWeatherMode, setSelectedWeatherMode] = useState<WeatherMode>(
    initialMatchPrefs.weatherMode
  );
  const [selectedVenue, setSelectedVenue] = useState<CourtVenueId>(initialMatchPrefs.venue);

  const handleSelectRulesetId = useCallback((nextId: PlayableRulesetId) => {
    setSelectedRulesetId(nextId);
    if (nextId === 'digital_classic_10') {
      setSelectedCourtSize(10);
    } else if (nextId === 'digital_quick_5') {
      setSelectedCourtSize(5);
    }
  }, []);

  const handleSelectMode = useCallback((mode: PlayMode) => {
    setSelectedMode(mode);
    setSelectedPlayExpId((prev) => {
      if (mode === 'VS_BOT' && prev === 'uganda_tour') return prev;
      return getExperienceIdForMode(mode);
    });
  }, []);

  useEffect(() => {
    saveMatchPreferences({
      rulesetId: selectedRulesetId,
      mode: selectedMode,
      difficulty: selectedDifficulty,
      modifiers: selectedModifiers,
      courtSize: selectedCourtSize,
      place: selectedPlace,
      venue: selectedVenue,
      period: selectedPeriod,
      weatherMode: selectedWeatherMode,
    });
  }, [
    selectedRulesetId,
    selectedMode,
    selectedDifficulty,
    selectedModifiers,
    selectedCourtSize,
    selectedPlace,
    selectedVenue,
    selectedPeriod,
    selectedWeatherMode,
  ]);

  const handleToggleModifier = useCallback((id: ChallengeModifierId) => {
    setSelectedModifiers((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  }, []);

  const handleClearModifiers = useCallback(() => {
    setSelectedModifiers(createDefaultModifiers());
  }, []);
  const [settings, setSettings] = useState<SonkoSettings>(() => loadSettings());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [muted, setMuted] = useState(false);
  const [titlePeekMode, setTitlePeekMode] = useState(false);
  const titlePeekModeRef = useRef(false);
  titlePeekModeRef.current = titlePeekMode;
  const [roamPlayingMode, setRoamPlayingMode] = useState(false);
  const [roamMode, setRoamMode] = useState<RoamNavMode>('walk');
  const [lobbyTab, setLobbyTab] = useState<LobbyTabId>('HOME');
  const lobbyTabRef = useRef<LobbyTabId>('HOME');
  lobbyTabRef.current = lobbyTab;
  const [worldSubView, setWorldSubView] = useState<WorldSubView>('COURTYARDS');
  const [socialSubView, setSocialSubView] = useState<SocialSubView>('MY_IDENTITY');
  const socialSubViewRef = useRef<SocialSubView>('MY_IDENTITY');
  socialSubViewRef.current = socialSubView;
  const [hoveredPlayExpId, setHoveredPlayExpId] = useState<PlayExperienceId | null>(null);
  const [playSubView, setPlaySubView] = useState<PlaySubView>('EXPERIENCES');
  const [competeViewState, setCompeteViewState] = useState<CompeteViewState>('HUB');
  const [competePillarId, setCompetePillarId] = useState<CompetePillarId>('ARENA');
  const [matchCamera, setMatchCamera] = useState<CompoundCameraPreset>('lobby_home');
  const matchCameraRef = useRef<CompoundCameraPreset>('lobby_home');
  matchCameraRef.current = matchCamera;
  const [progression, setProgression] = useState<ProgressionData>(() => loadProgression());
  const progressionRef = useRef<ProgressionData>(progression);
  progressionRef.current = progression;
  const [stallOpen, setStallOpen] = useState(false);
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [quickMatchOpen, setQuickMatchOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [achievementsOpen, setAchievementsOpen] = useState(false);
  const [dailyStreakOpen, setDailyStreakOpen] = useState(false);
  const [justClaimedDaily, setJustClaimedDaily] = useState<JustClaimedDailyInfo | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [advancedToolsOpen, setAdvancedToolsOpen] = useState(false);
  const [traditionalPreviewMode, setTraditionalPreviewMode] =
    useState<TraditionalCourtPreviewMode>('off');
  const [traditionalSandboxOpen, setTraditionalSandboxOpen] = useState(false);
  const [traditionalSandboxSnapshot, setTraditionalSandboxSnapshot] =
    useState<TraditionalSandboxSnapshot | null>(null);
  const [sceneLoading, setSceneLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState<SceneLoadProgress>({
    progress: 4,
    stageLabel: 'Preparing Courtyard...',
    loadedItems: 0,
    totalItems: 1,
  });
  const [toastAchievements, setToastAchievements] = useState<AchievementSpec[]>([]);
  const [lastMatchBadges, setLastMatchBadges] = useState<AchievementSpec[]>([]);
  const [lastMatchMission, setLastMatchMission] = useState<DailyMissionSpec | null>(null);
  const lastLiveMilestoneRef = useRef<string>('');
  const dailyCheckDoneRef = useRef(false);
  const toastTimersRef = useRef<number[]>([]);

  // Online 1v1 & Global Leaderboard identity state
  const [leaderboardPlayerId] = useState<string>(() => getOrCreateLeaderboardPlayerId());
  const [onlineLobbyOpen, setOnlineLobbyOpen] = useState(false);
  const [onlineName, setOnlineName] = useState<string>(() => loadPlayerDisplayName());
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomState | null>(null);
  const [onlineSlot, setOnlineSlot] = useState<0 | 1 | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [inviteJoinCode, setInviteJoinCode] = useState('');
  const onlineLobbyOpenRef = useRef(onlineLobbyOpen);
  onlineLobbyOpenRef.current = onlineLobbyOpen;
  const onlineSlotRef = useRef(onlineSlot);
  onlineSlotRef.current = onlineSlot;
  const isOnline = useOnlineStatus();

  // Phase 1 Monetization state
  const [monetizationStatus, setMonetizationStatus] = useState<MonetizationStatus | null>(null);
  const [currentMatchId, setCurrentMatchId] = useState<string | null>(null);
  const [doubleMatchLoading, setDoubleMatchLoading] = useState(false);
  const [doubleMatchClaimedAmount, setDoubleMatchClaimedAmount] = useState<number | null>(null);
  const [doubleMatchError, setDoubleMatchError] = useState<string | null>(null);
  const [rerollLoading, setRerollLoading] = useState(false);
  const [rerollMessage, setRerollMessage] = useState<string | null>(null);
  const [bonusChestLoading, setBonusChestLoading] = useState(false);
  const [bonusChestReward, setBonusChestReward] = useState<number | null>(null);
  const [bonusChestError, setBonusChestError] = useState<string | null>(null);
  const [interstitialBusy, setInterstitialBusy] = useState(false);

  const handlePlayerNameChange = useCallback((nextName: string) => {
    const saved = savePlayerDisplayName(nextName);
    setOnlineName(saved);
  }, []);

  const updateSettings = useCallback((patch: Partial<SonkoSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const resetSettings = useCallback(() => {
    saveSettings(DEFAULT_SETTINGS);
    setSettings(DEFAULT_SETTINGS);
  }, []);

  const [lastUserActivityAt, setLastUserActivityAt] = useState<number>(() => Date.now());
  const markUserActivity = useCallback(() => {
    setLastUserActivityAt(Date.now());
  }, []);

  const tilt = useDeviceTilt({
    enabled: settings.tiltEnabled && hud.screen === 'PLAYING',
    sensitivity: settings.tiltSensitivity,
    smoothing: settings.tiltSmoothing,
    invert: settings.tiltInvert,
    onAxisChange: useCallback((axis: number) => {
      compoundRef.current?.setTiltAxis(axis);
    }, []),
    onUnavailableOrDenied: useCallback(() => {
      updateSettings({ tiltEnabled: false });
    }, [updateSettings]),
  });

  const handleToggleTilt = useCallback(() => {
    if (settingsRef.current.tiltEnabled) {
      updateSettings({ tiltEnabled: false });
    } else {
      void tilt.requestAndEnable().then((ok) => {
        updateSettings({ tiltEnabled: ok });
      });
    }
  }, [tilt, updateSettings]);

  // Sync Audio, Voice, Subtitle & Ad Consent preferences whenever settings or mute state change
  useEffect(() => {
    sonkoAudio.setVolume(settings.sfxVolume);
    sonkoVoice.setVolume(settings.voiceVolume);
    sonkoVoice.setSubtitleMode(settings.dialogToastMode);
    sonkoAudio.setMuted(muted);
    sonkoVoice.setMuted(muted);
    applyAdConsentPreference(settings.adPersonalizationConsent);
  }, [
    settings.sfxVolume,
    settings.voiceVolume,
    settings.dialogToastMode,
    settings.adPersonalizationConsent,
    muted,
  ]);

  const handleSelectPlace = useCallback((placeId: WorldPlaceId) => {
    setSelectedPlace(placeId);
    setSelectedVenue(getPlaceSpec(placeId).venueId);
  }, []);

  const handleSelectVenue = useCallback((venueId: CourtVenueId) => {
    setSelectedVenue(venueId);
    const matchingPlace = WORLD_PLACES.find((p) => p.venueId === venueId);
    if (matchingPlace) {
      setSelectedPlace(matchingPlace.id);
    }
  }, []);

  const enqueueAchievementToasts = useCallback(
    (unlocked: AchievementSpec[], playChime = true) => {
      if (unlocked.length === 0) return;
      if (playChime) {
        sonkoAudio.playHouseClaim();
      }
      setToastAchievements((prev) => {
        const existing = new Set(prev.map((a) => a.id));
        const additions = unlocked.filter((a) => !existing.has(a.id));
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
      const idsToClear = new Set(unlocked.map((u) => u.id));
      const timer = window.setTimeout(() => {
        setToastAchievements((prev) => prev.filter((a) => !idsToClear.has(a.id)));
      }, 4200);
      toastTimersRef.current.push(timer);
    },
    []
  );

  useEffect(() => {
    return () => {
      for (const id of toastTimersRef.current) {
        window.clearTimeout(id);
      }
      toastTimersRef.current = [];
    };
  }, []);

  const updateProgression = useCallback(
    (
      updater: (prev: ProgressionData) => ProgressionData,
      options?: {
        live?: LiveAchievementContext;
        playChime?: boolean;
        recordMatchBadges?: boolean;
      }
    ) => {
      const updated = updater(progressionRef.current);
      const { next, newlyUnlocked } = evaluateAchievements(updated, options?.live);
      progressionRef.current = next;
      saveProgression(next);
      setProgression(next);
      scheduleAvatarLoadoutSync(leaderboardPlayerId, next);
      if (newlyUnlocked.length > 0) {
        if (!options?.recordMatchBadges && !options?.live) {
          enqueueAchievementToasts(newlyUnlocked, options?.playChime ?? true);
        }
        if (options?.recordMatchBadges) {
          setLastMatchBadges((prev) => {
            const seen = new Set(prev.map((b) => b.id));
            const unique = newlyUnlocked.filter((b) => !seen.has(b.id));
            return unique.length > 0 ? [...prev, ...unique] : prev;
          });
        }
      }
      return newlyUnlocked;
    },
    [enqueueAchievementToasts, leaderboardPlayerId]
  );

  // Hydrate avatar customization & unlocked equipment from IndexedDB / server persistence
  useEffect(() => {
    let cancelled = false;
    void hydrateAvatarLoadout(leaderboardPlayerId, progressionRef.current).then((hydratedLoadout) => {
      if (cancelled || !hydratedLoadout) return;
      const merged = applyLoadoutToProgression(progressionRef.current, hydratedLoadout);
      progressionRef.current = merged;
      saveProgression(merged);
      setProgression(merged);
    });
    return () => {
      cancelled = true;
    };
  }, [leaderboardPlayerId]);

  // Daily login streak check-in + retroactive career badge check on startup
  useEffect(() => {
    if (dailyCheckDoneRef.current) return;
    dailyCheckDoneRef.current = true;
    let claimedPayload: JustClaimedDailyInfo | null = null;
    updateProgression(
      (prev) => {
        const syncedMission = syncDailyMissionForToday(prev.dailyMission);
        const res = applyDailyLoginCheckIn(prev.dailyStreak);
        if (!res.claimedNow) {
          return syncedMission === prev.dailyMission
            ? prev
            : { ...prev, dailyMission: syncedMission };
        }
        claimedPayload = {
          streak: res.nextStreak.currentStreak,
          cowries: res.rewardCowries,
          cycleDay: res.cycleDay,
          weekBonus: res.weekBonus,
          wasReset: res.wasReset,
        };
        return {
          ...prev,
          cowries: prev.cowries + res.rewardCowries,
          dailyStreak: res.nextStreak,
          dailyMission: syncedMission,
        };
      },
      { playChime: false }
    );
    if (claimedPayload) {
      setJustClaimedDaily(claimedPayload);
    }
  }, [updateProgression]);

  const handleSceneLoadProgress = useCallback((info: SceneLoadProgress) => {
    setLoadProgress(info);
  }, []);

  const handleSceneReady = useCallback(() => {
    setSceneLoading(false);
  }, []);

  // Preload ad provider adapter & hydrate server monetization state
  useEffect(() => {
    adService.preload();
    let cancelled = false;
    void adService.fetchStatus(leaderboardPlayerId).then((status) => {
      if (!cancelled && status) {
        setMonetizationStatus(status);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [leaderboardPlayerId]);

  const handleHudChange = useCallback(
    (snapshot: HudSnapshot) => {
      const prevScreen = hudScreenRef.current;
      if (prevScreen !== snapshot.screen) {
        hudScreenRef.current = snapshot.screen;
        if (snapshot.screen === 'PLAYING' && prevScreen === 'TITLE_MENU') {
          const cam = settingsRef.current.defaultCamera;
          matchCameraRef.current = cam;
          setMatchCamera(cam);
          compoundRef.current?.setCameraPreset(cam);
          setLastMatchBadges([]);
          setLastMatchMission(null);
          setCurrentMatchId(null);
          setDoubleMatchClaimedAmount(null);
          setDoubleMatchError(null);
          lastLiveMilestoneRef.current = '';
        } else if (snapshot.screen === 'TITLE_MENU') {
          setLobbyTab('HOME');
          titlePeekModeRef.current = false;
          setTitlePeekMode(false);
          matchCameraRef.current = 'lobby_home';
          setMatchCamera('lobby_home');
          setLastMatchBadges([]);
          setLastMatchMission(null);
          setCurrentMatchId(null);
          setDoubleMatchClaimedAmount(null);
          setDoubleMatchError(null);
          lastLiveMilestoneRef.current = '';
        } else if (snapshot.screen === 'PLAYING' && prevScreen === 'GAME_OVER') {
          setLastMatchBadges([]);
          setLastMatchMission(null);
          setCurrentMatchId(null);
          setDoubleMatchClaimedAmount(null);
          setDoubleMatchError(null);
          lastLiveMilestoneRef.current = '';
        }
      }
      setHud(snapshot);

      if (snapshot.screen === 'PLAYING') {
        const localSlot = snapshot.mode === 'ONLINE_1V1' ? (snapshot.onlineLocalSlot ?? 0) : 0;
        const humanTeam = snapshot.players.filter((pl) => pl.teamId === localSlot);
        const bullseyes = humanTeam.reduce((s, pl) => s + pl.perfectTosses, 0);
        const houses = humanTeam.reduce((s, pl) => s + pl.housesOwned.length, 0);
        const bestStreak = humanTeam.reduce((m, pl) => Math.max(m, pl.bestStreak), 0);
        const score = snapshot.teamScores[localSlot] ?? 0;
        const key = `${bullseyes > 0 ? 1 : 0}-${houses > 0 ? 1 : 0}-${bestStreak >= 4 ? 1 : 0}-${score >= 1000 ? 1 : 0}`;
        if (key !== '0-0-0-0' && key !== lastLiveMilestoneRef.current) {
          lastLiveMilestoneRef.current = key;
          updateProgression((prev) => prev, {
            live: { bullseyes, houses, bestStreak, score },
            playChime: true,
            recordMatchBadges: true,
          });
        }
      }
    },
    [updateProgression]
  );

  const handleMatchComplete = useCallback(
    (
      reward: MatchRewardSummary,
      won: boolean,
      humanStats: PlayerState,
      venue: CourtVenueId,
      meta?: { mode: PlayMode; difficulty: Difficulty; modifiers: ChallengeModifiers }
    ) => {
      const isCleanWin = won && humanStats.fouls === 0;
      const isHardWin =
        won &&
        (meta?.difficulty === 'HARD' || meta?.difficulty === 'MASTER') &&
        (meta.mode === 'VS_BOT' || meta.mode === 'TEAM_2V2');
      const isMasterWin =
        won &&
        meta?.difficulty === 'MASTER' &&
        (meta.mode === 'VS_BOT' || meta.mode === 'TEAM_2V2');
      const isModifierWin =
        won && countActiveModifiers(meta?.modifiers ?? createDefaultModifiers()) > 0;
      const isOnlineWin = won && meta?.mode === 'ONLINE_1V1';
      const matchId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `match_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

      setCurrentMatchId(matchId);
      setDoubleMatchClaimedAmount(null);
      setDoubleMatchError(null);
      void adService.recordMatchResult(leaderboardPlayerId, matchId, reward.totalEarned);

      let completedMissionSpec: DailyMissionSpec | null = null;
      updateProgression(
        (prev) => {
          const missionEval = evaluateDailyMissionMatch(prev.dailyMission, {
            won,
            score: humanStats.score,
            fouls: humanStats.fouls,
            perfectTosses: humanStats.perfectTosses,
            housesClaimed: humanStats.housesOwned.length,
            bestStreak: humanStats.bestStreak,
            roundsCleared: humanStats.roundsCleared,
          });
          if (missionEval.completedNow) {
            completedMissionSpec = missionEval.spec;
          }
          return {
            ...prev,
            cowries: prev.cowries + reward.totalEarned + missionEval.rewardCowries,
            dailyMission: missionEval.nextState,
            monetization: {
              ...prev.monetization,
              matchesCompletedSinceInterstitial:
                meta?.mode === 'ONLINE_1V1'
                  ? prev.monetization.matchesCompletedSinceInterstitial
                  : prev.monetization.matchesCompletedSinceInterstitial + 1,
            },
            tourWins: {
              ...prev.tourWins,
              [venue]: (prev.tourWins[venue] ?? 0) + (won ? 1 : 0),
            },
            stats: {
              matchesPlayed: prev.stats.matchesPlayed + 1,
              matchesWon: prev.stats.matchesWon + (won ? 1 : 0),
              totalBullseyes: prev.stats.totalBullseyes + humanStats.perfectTosses,
              totalHouses: prev.stats.totalHouses + humanStats.housesOwned.length,
              bestScore: Math.max(prev.stats.bestScore, humanStats.score),
              bestStreak: Math.max(prev.stats.bestStreak, humanStats.bestStreak),
              cleanMatchesWon: prev.stats.cleanMatchesWon + (isCleanWin ? 1 : 0),
              hardWins: prev.stats.hardWins + (isHardWin ? 1 : 0),
              masterWins: prev.stats.masterWins + (isMasterWin ? 1 : 0),
              modifierWins: prev.stats.modifierWins + (isModifierWin ? 1 : 0),
              onlineWins: prev.stats.onlineWins + (isOnlineWin ? 1 : 0),
            },
          };
        },
        { playChime: false, recordMatchBadges: true }
      );
      if (completedMissionSpec) {
        sonkoAudio.playHouseClaim();
        setLastMatchMission(completedMissionSpec);
      }

      if (humanStats.score > 0) {
        const latest = progressionRef.current;
        void submitGlobalLeaderboardScore({
          playerId: leaderboardPlayerId,
          name: onlineName,
          score: humanStats.score,
          venue,
          mode: meta?.mode ?? 'VS_BOT',
          wins: latest.stats.matchesWon,
          bullseyes: latest.stats.totalBullseyes,
          houses: latest.stats.totalHouses,
        }).catch(() => {
          // Non-blocking: ignore offline or transient network failures
        });
      }
    },
    [leaderboardPlayerId, onlineName, updateProgression]
  );

  const handleDoubleMatchCowries = useCallback(async () => {
    if (doubleMatchLoading || !currentMatchId || !hud.lastMatchReward || hud.lastMatchReward.totalEarned <= 0) {
      return;
    }
    setDoubleMatchError(null);
    setDoubleMatchLoading(true);
    try {
      const res = await adService.runRewardedPlacement({
        playerId: leaderboardPlayerId,
        placement: 'double_match',
        matchId: currentMatchId,
        baseCowries: hud.lastMatchReward.totalEarned,
        rewardLabel: `+${hud.lastMatchReward.totalEarned} Cowries`,
      });
      if (res.status) {
        setMonetizationStatus(res.status);
      }
      if (!res.ok) {
        setDoubleMatchError(res.error ?? 'Unable to claim 2x match bonus.');
        return;
      }
      sonkoAudio.playHouseClaim();
      setDoubleMatchClaimedAmount(res.cowriesGranted);
      updateProgression(
        (prev) => ({
          ...prev,
          cowries: prev.cowries + res.cowriesGranted,
          monetization: {
            ...prev.monetization,
            claimedDoubleMatchIds: prev.monetization.claimedDoubleMatchIds.includes(currentMatchId)
              ? prev.monetization.claimedDoubleMatchIds
              : [...prev.monetization.claimedDoubleMatchIds, currentMatchId].slice(-80),
          },
        }),
        { playChime: false }
      );
    } finally {
      setDoubleMatchLoading(false);
    }
  }, [currentMatchId, doubleMatchLoading, hud.lastMatchReward, leaderboardPlayerId, updateProgression]);

  const handleRerollDailyMission = useCallback(async () => {
    if (rerollLoading || progressionRef.current.dailyMission.completed) return;
    setRerollMessage(null);
    setRerollLoading(true);
    try {
      const res = await adService.runRewardedPlacement({
        playerId: leaderboardPlayerId,
        placement: 'mission_reroll',
        currentMissionId: progressionRef.current.dailyMission.missionId,
        rewardLabel: 'Fresh Daily Mission',
      });
      if (res.status) {
        setMonetizationStatus(res.status);
      }
      if (!res.ok || !res.nextMissionId) {
        setRerollMessage(res.error ?? 'Could not reroll Daily Mission.');
        return;
      }
      const nextMissionId = res.nextMissionId;
      const todayKey = getLocalDateKey();
      sonkoAudio.playHouseClaim();
      setRerollMessage('New Daily Mission dealt!');
      updateProgression(
        (prev) => ({
          ...prev,
          dailyMission: applyDailyMissionReroll(prev.dailyMission, nextMissionId),
          monetization: {
            ...prev.monetization,
            missionRerollDates: prev.monetization.missionRerollDates.includes(todayKey)
              ? prev.monetization.missionRerollDates
              : [...prev.monetization.missionRerollDates, todayKey].slice(-30),
          },
        }),
        { playChime: false }
      );
    } finally {
      setRerollLoading(false);
    }
  }, [leaderboardPlayerId, rerollLoading, updateProgression]);

  const handleClaimBonusChest = useCallback(async () => {
    if (bonusChestLoading) return;
    setBonusChestError(null);
    setBonusChestLoading(true);
    try {
      const res = await adService.runRewardedPlacement({
        playerId: leaderboardPlayerId,
        placement: 'bonus_chest',
        rewardLabel: '+30 to +50 Cowries',
      });
      if (res.status) {
        setMonetizationStatus(res.status);
      }
      if (!res.ok) {
        setBonusChestError(res.error ?? 'Could not open Bonus Treasure Chest.');
        return;
      }
      const todayKey = getLocalDateKey();
      sonkoAudio.playHouseClaim();
      setBonusChestReward(res.cowriesGranted);
      updateProgression(
        (prev) => ({
          ...prev,
          cowries: prev.cowries + res.cowriesGranted,
          monetization: {
            ...prev.monetization,
            bonusChestClaimedDates: prev.monetization.bonusChestClaimedDates.includes(todayKey)
              ? prev.monetization.bonusChestClaimedDates
              : [...prev.monetization.bonusChestClaimedDates, todayKey].slice(-30),
          },
        }),
        { playChime: false }
      );
    } finally {
      setBonusChestLoading(false);
    }
  }, [bonusChestLoading, leaderboardPlayerId, updateProgression]);

  const runPostMatchTransition = useCallback(
    async (action: () => void) => {
      if (interstitialBusy) return;
      const mon = progressionRef.current.monetization;
      const shouldPlayBreak = adService.shouldShowInterstitial({
        mode: hud.mode,
        matchesCompletedSinceInterstitial: mon.matchesCompletedSinceInterstitial,
        lastInterstitialAt: mon.lastInterstitialAt,
      });
      if (!shouldPlayBreak) {
        action();
        return;
      }
      setInterstitialBusy(true);
      try {
        await adService.showInterstitialBreak(leaderboardPlayerId);
        const nowTs = Date.now();
        updateProgression(
          (prev) => ({
            ...prev,
            monetization: {
              ...prev.monetization,
              matchesCompletedSinceInterstitial: 0,
              lastInterstitialAt: nowTs,
            },
          }),
          { playChime: false }
        );
      } finally {
        setInterstitialBusy(false);
        action();
      }
    },
    [hud.mode, interstitialBusy, leaderboardPlayerId, updateProgression]
  );

  const handleBuyOrEquipStone = useCallback(
    (id: StoneId) => {
      const item = STONE_CATALOG.find((s) => s.id === id);
      if (!item) return;
      updateProgression((prev) => {
        if (prev.unlockedStones.includes(id)) {
          sonkoAudio.playPickup();
          return { ...prev, equippedStone: id };
        }
        if (prev.cowries < item.price) return prev;
        sonkoAudio.playHouseClaim();
        return {
          ...prev,
          cowries: prev.cowries - item.price,
          unlockedStones: [...prev.unlockedStones, id],
          equippedStone: id,
        };
      });
    },
    [updateProgression]
  );

  const handleBuyOrEquipOutfit = useCallback(
    (id: OutfitId) => {
      const item = OUTFIT_CATALOG.find((o) => o.id === id);
      if (!item) return;
      updateProgression((prev) => {
        if (prev.unlockedOutfits.includes(id)) {
          sonkoAudio.playPickup();
          return {
            ...prev,
            equippedOutfit: id,
            avatar: {
              ...prev.avatar,
              primaryColor: item.primaryColor,
              accentColor: item.accentColor,
            },
          };
        }
        if (prev.cowries < item.price) return prev;
        sonkoAudio.playHouseClaim();
        return {
          ...prev,
          cowries: prev.cowries - item.price,
          unlockedOutfits: [...prev.unlockedOutfits, id],
          equippedOutfit: id,
          avatar: {
            ...prev.avatar,
            primaryColor: item.primaryColor,
            accentColor: item.accentColor,
          },
        };
      });
    },
    [updateProgression]
  );

  const handleUpdateAvatar = useCallback(
    (patch: Partial<AvatarCustomization>, playFeedback = true) => {
      if (playFeedback) {
        sonkoAudio.playPickup();
      }
      updateProgression((prev) => ({
        ...prev,
        avatar: {
          ...prev.avatar,
          ...patch,
        },
      }));
    },
    [updateProgression]
  );

  const handleBuyOrEquipStencil = useCallback(
    (id: StencilId) => {
      const item = STENCIL_CATALOG.find((st) => st.id === id);
      if (!item) return;
      updateProgression((prev) => {
        if (prev.unlockedStencils.includes(id)) {
          sonkoAudio.playPickup();
          return { ...prev, equippedStencil: id };
        }
        if (prev.cowries < item.price) return prev;
        sonkoAudio.playHouseClaim();
        return {
          ...prev,
          cowries: prev.cowries - item.price,
          unlockedStencils: [...prev.unlockedStencils, id],
          equippedStencil: id,
        };
      });
    },
    [updateProgression]
  );

  const launchTraditionalMatch = useCallback(
    (mode: PlayMode, venueId: CourtVenueId) => {
      const driver = compoundRef.current?.getTraditionalSandbox();
      if (!driver) return;
      setQuickMatchOpen(false);
      setTourOpen(false);
      setTitlePeekMode(false);
      setTraditionalPreviewMode('off');
      setRoamPlayingMode(false);
      setTraditionalSandboxOpen(true);
      const cam = settingsRef.current.defaultCamera;
      setMatchCamera(cam);
      compoundRef.current?.setCameraPreset(cam);
      driver.startMatch({
        mode: mode === 'ONLINE_1V1' ? 'VS_BOT' : mode,
        venueId,
        playerName: onlineName,
        equippedStone: progression.equippedStone,
        equippedStencil: progression.equippedStencil,
        primaryColor: progression.avatar.primaryColor,
        accentColor: progression.avatar.accentColor,
        ordinaryChanceAllowance: selectedOrdinaryChances,
      });
      setTraditionalSandboxSnapshot(driver.getSnapshot());
    },
    [
      onlineName,
      progression.avatar.accentColor,
      progression.avatar.primaryColor,
      progression.equippedStencil,
      progression.equippedStone,
      selectedOrdinaryChances,
    ]
  );

  const handleStartQuickMatch = useCallback(() => {
    const mode = selectedMode === 'ONLINE_1V1' ? 'VS_BOT' : selectedMode;
    handleSelectMode(mode);
    if (selectedRulesetId === 'traditional_sonko_v1') {
      launchTraditionalMatch(mode, selectedVenue);
      return;
    }
    setQuickMatchOpen(false);
    setTitlePeekMode(false);
    setTraditionalPreviewMode('off');
    setRoamPlayingMode(false);
    const cam = settingsRef.current.defaultCamera;
    setMatchCamera(cam);
    compoundRef.current?.startGame(
      mode,
      selectedDifficulty,
      selectedCourtSize,
      selectedVenue,
      selectedModifiers
    );
    compoundRef.current?.setCameraPreset(cam);
  }, [
    handleSelectMode,
    launchTraditionalMatch,
    selectedRulesetId,
    selectedMode,
    selectedDifficulty,
    selectedCourtSize,
    selectedVenue,
    selectedModifiers,
  ]);

  const handleStartTourStop = useCallback(
    (venueId: CourtVenueId) => {
      handleSelectVenue(venueId);
      setSelectedMode('VS_BOT');
      setSelectedPlayExpId('uganda_tour');
      if (selectedRulesetId === 'traditional_sonko_v1') {
        launchTraditionalMatch('VS_BOT', venueId);
        return;
      }
      setTourOpen(false);
      setTitlePeekMode(false);
      setTraditionalPreviewMode('off');
      setRoamPlayingMode(false);
      const cam = settingsRef.current.defaultCamera;
      setMatchCamera(cam);
      compoundRef.current?.startGame(
        'VS_BOT',
        selectedDifficulty,
        selectedCourtSize,
        venueId,
        selectedModifiers
      );
      compoundRef.current?.setCameraPreset(cam);
    },
    [
      handleSelectVenue,
      launchTraditionalMatch,
      selectedRulesetId,
      selectedDifficulty,
      selectedCourtSize,
      selectedModifiers,
    ]
  );

  const handleOpenOnlineLobby = useCallback(() => {
    handleSelectMode('ONLINE_1V1');
    setOnlineError(
      isOnline ? null : 'You appear offline — reconnect to play Online 1v1, or choose Solo / vs Bot.'
    );
    if (isOnline) {
      sonkoOnline.connect();
    }
    setOnlineLobbyOpen(true);
  }, [handleSelectMode, isOnline]);

  // Auto-open Online Lobby if URL has ?room=CODE invite parameter
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam && roomParam.trim().length >= 4) {
      setSelectedMode('ONLINE_1V1');
      setInviteJoinCode(roomParam.trim().toUpperCase());
      sonkoOnline.connect();
      setOnlineLobbyOpen(true);
    }
  }, []);

  // Subscribe to Online Lobby events
  useEffect(() => {
    const unsub = sonkoOnline.subscribe((ev) => {
      if (ev.type === 'ws:status') {
        setWsConnected(ev.connected);
      } else if (ev.type === 'room:error') {
        setOnlineError(ev.message);
      } else if (ev.type === 'room:joined') {
        setOnlineError(null);
        setOnlineRoom(ev.room);
        setOnlineSlot(ev.yourSlot);
        onlineSlotRef.current = ev.yourSlot;
        if (ev.room.status === 'PLAYING') {
          setOnlineLobbyOpen(false);
          setTraditionalPreviewMode('off');
          compoundRef.current?.startOnlineGame(ev.room, ev.yourSlot);
        }
      } else if (ev.type === 'room:state') {
        setOnlineRoom(ev.room);
        const slot = onlineSlotRef.current;
        if (ev.room.status === 'PLAYING' && onlineLobbyOpenRef.current && slot !== null) {
          setOnlineLobbyOpen(false);
          setTraditionalPreviewMode('off');
          compoundRef.current?.startOnlineGame(ev.room, slot);
        }
      }
    });
    return unsub;
  }, []);

  const handleCreateOnlineRoom = useCallback(
    (isPublic: boolean) => {
      setOnlineError(null);
      sonkoOnline.createRoom(
        onlineName,
        selectedCourtSize,
        selectedVenue,
        {
          stoneId: progression.equippedStone,
          outfitId: progression.equippedOutfit,
          stencilId: progression.equippedStencil,
          hairStyle: progression.avatar.hairStyle,
          skinTone: '#6B3A24',
          primaryColor: progression.avatar.primaryColor,
          accentColor: progression.avatar.accentColor,
        },
        isPublic,
        selectedDifficulty,
        selectedModifiers,
        selectedPlace
      );
    },
    [
      onlineName,
      selectedCourtSize,
      selectedVenue,
      selectedPlace,
      progression,
      selectedDifficulty,
      selectedModifiers,
    ]
  );

  const handleJoinOnlineRoom = useCallback(
    (code: string) => {
      setOnlineError(null);
      sonkoOnline.joinRoom(code, onlineName, {
        stoneId: progression.equippedStone,
        outfitId: progression.equippedOutfit,
        stencilId: progression.equippedStencil,
        hairStyle: progression.avatar.hairStyle,
        skinTone: '#5C311C',
        primaryColor: progression.avatar.primaryColor,
        accentColor: progression.avatar.accentColor,
      });
    },
    [onlineName, progression]
  );

  const handleLeaveOnlineRoom = useCallback(() => {
    sonkoOnline.leaveRoom();
    setOnlineRoom(null);
    setOnlineSlot(null);
    setOnlineError(null);
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      sonkoAudio.setMuted(next);
      sonkoVoice.setMuted(next);
      return next;
    });
  }, []);

  const handleSelectLobbyTab = useCallback((nextTab: LobbyTabId) => {
    setTitlePeekMode(false);
    setHoveredPlayExpId(null);
    setPlaySubView('EXPERIENCES');
    setLobbyTab(nextTab);
    const nextCam = getCameraPresetForLobbyTab(nextTab, socialSubViewRef.current);
    matchCameraRef.current = nextCam;
    setMatchCamera(nextCam);
    compoundRef.current?.setCameraPreset(nextCam);
  }, []);

  const handleSelectSocialSubView = useCallback((nextSub: SocialSubView) => {
    socialSubViewRef.current = nextSub;
    setSocialSubView(nextSub);
    const nextCam = getCameraPresetForSocialSubView(nextSub);
    matchCameraRef.current = nextCam;
    setMatchCamera(nextCam);
    compoundRef.current?.setCameraPreset(nextCam);
  }, []);

  useEffect(() => {
    if (hud.screen !== 'PLAYING' && roamPlayingMode) {
      setRoamPlayingMode(false);
    }
  }, [hud.screen, roamPlayingMode]);

  const handleSelectRoamMode = useCallback((nextMode: RoamNavMode) => {
    setRoamMode(nextMode);
    compoundRef.current?.setRoamMode(nextMode);
  }, []);

  const handleSelectInspectCamera = useCallback((cam: CompoundCameraPreset) => {
    if (
      cam === 'terraced_hills' ||
      cam === 'forest_ridge' ||
      cam === 'far_overlook' ||
      cam === 'drone_vista' ||
      cam === 'overhead'
    ) {
      setRoamMode('drone');
      compoundRef.current?.setRoamMode('drone');
    } else if (
      cam === 'gate_path' ||
      cam === 'east_clearing' ||
      cam === 'east_neighbor' ||
      cam === 'courtyard'
    ) {
      setRoamMode('walk');
      compoundRef.current?.setRoamMode('walk');
    }
    setMatchCamera(cam);
    compoundRef.current?.setCameraPreset(cam);
  }, []);

  useEffect(() => {
    const exploring =
      (hud.screen === 'TITLE_MENU' && titlePeekMode) ||
      (hud.screen === 'PLAYING' && roamPlayingMode);
    compoundRef.current?.setOpenWorldRoam(exploring);
    if (exploring) {
      compoundRef.current?.setRoamMode(roamMode);
    } else {
      compoundRef.current?.setRoamPadVector(0, 0, 0);
    }
  }, [hud.screen, titlePeekMode, roamPlayingMode, roamMode]);

  const wasWardrobeInspectingRef = useRef(false);
  useEffect(() => {
    if (hud.screen !== 'TITLE_MENU') {
      wasWardrobeInspectingRef.current = false;
      return;
    }
    const inspectingWardrobe = customizerOpen || stallOpen;
    if (inspectingWardrobe) {
      wasWardrobeInspectingRef.current = true;
      setMatchCamera('lobby_wardrobe');
      compoundRef.current?.setCameraPreset('lobby_wardrobe');
    } else if (wasWardrobeInspectingRef.current) {
      wasWardrobeInspectingRef.current = false;
      const returnCam = getCameraPresetForLobbyTab(lobbyTabRef.current, socialSubViewRef.current);
      setMatchCamera(returnCam);
      compoundRef.current?.setCameraPreset(returnCam);
    }
  }, [hud.screen, customizerOpen, stallOpen]);

  // Enter / Space on bare HOME Lobby opens Quick Match; Escape closes active Lobby section drawer
  useEffect(() => {
    const onTitleKey = (e: KeyboardEvent) => {
      if (
        hud.screen !== 'TITLE_MENU' ||
        traditionalSandboxOpen ||
        stallOpen ||
        customizerOpen ||
        onlineLobbyOpen ||
        quickMatchOpen ||
        tourOpen ||
        achievementsOpen ||
        dailyStreakOpen ||
        settingsOpen
      ) {
        return;
      }
      if (e.key === 'Escape') {
        if (titlePeekMode) {
          e.preventDefault();
          setTitlePeekMode(false);
          const returnCam = getCameraPresetForLobbyTab(lobbyTabRef.current, socialSubViewRef.current);
          setMatchCamera(returnCam);
          compoundRef.current?.setCameraPreset(returnCam);
          return;
        }
        if (lobbyTab !== 'HOME') {
          e.preventDefault();
          handleSelectLobbyTab('HOME');
          return;
        }
      }
      if (lobbyTab !== 'HOME' || titlePeekMode) {
        return;
      }
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'Enter' || e.code === 'Space') {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === 'BUTTON' && document.activeElement?.id !== 'home-quick-match-btn') return;
        e.preventDefault();
        setQuickMatchOpen(true);
      }
    };
    window.addEventListener('keydown', onTitleKey);
    return () => window.removeEventListener('keydown', onTitleKey);
  }, [
    hud.screen,
    traditionalSandboxOpen,
    lobbyTab,
    stallOpen,
    customizerOpen,
    onlineLobbyOpen,
    quickMatchOpen,
    tourOpen,
    achievementsOpen,
    dailyStreakOpen,
    settingsOpen,
    titlePeekMode,
    handleSelectLobbyTab,
  ]);

  // Quick Match Camera Cycle shortcut ('C') during PLAYING or Traditional SONKO
  useEffect(() => {
    if (hud.screen !== 'PLAYING' && !traditionalSandboxOpen) return;
    const quickPresets: CompoundCameraPreset[] = ['play', 'eye_view', 'aim_target', 'top_aim', 'courtyard'];
    const onCamKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.code === 'KeyC' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        const idx = quickPresets.indexOf(matchCameraRef.current);
        const next = quickPresets[(idx + 1) % quickPresets.length];
        matchCameraRef.current = next;
        setMatchCamera(next);
        compoundRef.current?.setCameraPreset(next);
      }
    };
    window.addEventListener('keydown', onCamKey);
    return () => window.removeEventListener('keydown', onCamKey);
  }, [hud.screen, traditionalSandboxOpen]);

  // Reset idle instruction timer whenever phase/turn changes or player interacts via keyboard/pointer
  useEffect(() => {
    setLastUserActivityAt(Date.now());
  }, [hud.screen, hud.turnCount, hud.activePlayerIndex, hud.phase]);

  useEffect(() => {
    if (hud.screen !== 'PLAYING') return;
    const onPlayActivity = () => setLastUserActivityAt(Date.now());
    window.addEventListener('keydown', onPlayActivity, { passive: true });
    return () => window.removeEventListener('keydown', onPlayActivity);
  }, [hud.screen]);

  const activePlayer = hud.players[hud.activePlayerIndex] ?? hud.players[0];
  const balanceStateLabel =
    hud.balance >= 65 ? 'STEADY' : hud.balance >= 35 ? 'WOBBLE' : 'DANGER';
  const balanceTextColor =
    hud.balance >= 65
      ? 'text-emerald-300'
      : hud.balance >= 35
        ? 'text-amber-300'
        : 'text-red-300';

  const isHopPhase =
    hud.phase === 'HOP_OUT' ||
    hud.phase === 'HOP_BACK' ||
    hud.phase === 'HOP_EXIT' ||
    hud.phase === 'PICKUP_STONE';

  const isAimPhase = hud.phase === 'TOSS_AIM' || hud.phase === 'CLAIM_AIM';

  const isLocalTurn =
    !activePlayer.isBot &&
    !(hud.mode === 'ONLINE_1V1' && hud.activePlayerIndex !== hud.onlineLocalSlot);

  const isAimingOrThrowing =
    hud.screen === 'PLAYING' &&
    (hud.isCharging ||
      hud.phase === 'TOSS_AIM' ||
      hud.phase === 'STONE_FLIGHT' ||
      hud.phase === 'CLAIM_AIM' ||
      hud.phase === 'CLAIM_FLIGHT');

  const isBalancingOrHopping =
    hud.screen === 'PLAYING' &&
    (hud.isBalancingOneFoot ||
      hud.phase === 'HOP_OUT' ||
      hud.phase === 'TURN_HOME' ||
      hud.phase === 'HOP_BACK' ||
      hud.phase === 'PICKUP_STONE' ||
      hud.phase === 'HOP_EXIT');

  const isActiveMatch =
    hud.screen === 'PLAYING' ||
    hud.screen === 'PAUSED' ||
    hud.screen === 'ROUND_SUMMARY' ||
    isAimingOrThrowing ||
    isBalancingOrHopping;

  const isActiveOnlineSession =
    (hud.mode === 'ONLINE_1V1' && hud.screen !== 'TITLE_MENU') ||
    Boolean(onlineRoom && (onlineRoom.status === 'WAITING' || onlineRoom.status === 'PLAYING'));

  const isSafeToShowUpdatePrompt =
    !sceneLoading &&
    !interstitialBusy &&
    !isActiveMatch &&
    !isActiveOnlineSession &&
    (hud.screen === 'TITLE_MENU' || hud.screen === 'GAME_OVER');

  useEffect(() => {
    if (!sceneLoading && hud.screen === 'TITLE_MENU' && !isActiveOnlineSession) {
      void checkForUpdates();
    }
  }, [sceneLoading, hud.screen, isActiveOnlineSession]);

  const activeVenueSpec = getVenueSpec(hud.venue);
  const activePlaceSpec = getPlaceSpec(selectedPlace);
  const achievementsUnlockedCount = ACHIEVEMENT_CATALOG.filter((a) =>
    Boolean(progression.unlockedAchievements?.[a.id])
  ).length;

  const activeViewportPose: CharacterViewportPose =
    hud.screen === 'TITLE_MENU'
      ? 'idle'
      : hud.screen === 'GAME_OVER'
        ? hud.mode === 'SOLO' && hud.winnerTeamId !== 0
          ? 'idle'
          : 'victory'
        : hud.screen === 'PLAYING'
          ? hud.phase === 'ROUND_CLEAR' || hud.phase === 'TURN_HOME'
            ? 'landing'
            : isHopPhase
              ? hud.balance < 55
                ? 'balancing'
                : 'hopping'
              : 'idle'
          : 'idle';

  const activeSlotName = (['kato', 'namukasa', 'ssemakula', 'auma'] as const)[
    hud.activePlayerIndex % 4
  ];
  const activeViewportSpeech: SpeechState =
    hud.screen === 'TITLE_MENU'
      ? 'silent'
      : (hud.speechStates?.[activeSlotName] ?? 'silent');

  const todayDateKey = getLocalDateKey();
  const bonusChestAvailable =
    !progression.monetization.bonusChestClaimedDates.includes(todayDateKey) &&
    !(monetizationStatus?.dateKey === todayDateKey && monetizationStatus.bonusChestClaimedToday);
  const missionRerollAvailable =
    !progression.monetization.missionRerollDates.includes(todayDateKey) &&
    !(monetizationStatus?.dateKey === todayDateKey && monetizationStatus.missionRerollUsedToday) &&
    progression.dailyMission.rerolledOnDate !== todayDateKey;
  const isDoubleMatchClaimed = Boolean(
    doubleMatchClaimedAmount !== null ||
      (currentMatchId &&
        (progression.monetization.claimedDoubleMatchIds.includes(currentMatchId) ||
          monetizationStatus?.claimedMatchIds.includes(currentMatchId)))
  );

  const graphicsSettings = useMemo<GraphicsSettingsPayload>(
    () => ({
      shadowsEnabled: settings.shadowsEnabled,
      dustEnabled: settings.dustEnabled,
      dynamicWeather: settings.dynamicWeather,
      pixelRatioScale: settings.pixelRatioScale,
      cameraShake: settings.cameraShake,
      defaultCamera: settings.defaultCamera,
    }),
    [
      settings.shadowsEnabled,
      settings.dustEnabled,
      settings.dynamicWeather,
      settings.pixelRatioScale,
      settings.cameraShake,
      settings.defaultCamera,
    ]
  );

  const openTraditionalSandbox = useCallback(() => {
    if (selectedPlace !== 'kampala_compound') return;
    setTitlePeekMode(false);
    setTraditionalPreviewMode('off');
    setTraditionalSandboxOpen(true);
    const cam = settingsRef.current.defaultCamera;
    setMatchCamera(cam);
    compoundRef.current?.setCameraPreset(cam);
    const driver = compoundRef.current?.getTraditionalSandbox();
    if (driver) {
      driver.setActive(true, 'clean_court');
      setTraditionalSandboxSnapshot(driver.getSnapshot());
    }
  }, [selectedPlace]);

  const closeTraditionalSandbox = useCallback(() => {
    setTraditionalSandboxOpen(false);
    compoundRef.current?.getTraditionalSandbox()?.setActive(false);
  }, []);

  useEffect(() => {
    if (traditionalSandboxOpen && hud.screen !== 'TITLE_MENU') {
      setTraditionalSandboxOpen(false);
      compoundRef.current?.getTraditionalSandbox()?.setActive(false);
    }
  }, [traditionalSandboxOpen, hud.screen]);

  const traditionalCourtPreview = useMemo(() => {
    if (hud.screen !== 'TITLE_MENU' || traditionalSandboxOpen) return null;
    if (traditionalPreviewMode !== 'off') {
      return buildTraditionalCompoundPreviewData(traditionalPreviewMode);
    }
    if (selectedRulesetId === 'traditional_sonko_v1') {
      return buildTraditionalCompoundPreviewData('clean');
    }
    return null;
  }, [hud.screen, traditionalSandboxOpen, traditionalPreviewMode, selectedRulesetId]);

  const lobbyPreview = useMemo<LobbyPreviewState>(
    () => ({
      lobbyTab,
      playExperienceId:
        lobbyTab === 'PLAY' ? (hoveredPlayExpId ?? selectedPlayExpId) : selectedPlayExpId,
      playSubView,
      competeViewState,
      socialSubView,
      difficulty: selectedDifficulty,
      modifiers: selectedModifiers,
      drawerInspecting: customizerOpen || stallOpen,
      traditionalCourtPreview,
    }),
    [
      lobbyTab,
      hoveredPlayExpId,
      selectedPlayExpId,
      playSubView,
      competeViewState,
      socialSubView,
      selectedDifficulty,
      selectedModifiers,
      customizerOpen,
      stallOpen,
      traditionalCourtPreview,
    ]
  );

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0B0908] text-[#FAF3E8]">
      <h1 className="sr-only">Play Sonko — 3D Ugandan Courtyard Hopscotch</h1>
      {/* Unified Full-Viewport 3D Ugandan Compound & Game Engine */}
      <UgandanCompoundViewport
        ref={compoundRef}
        screen={hud.screen}
        pose={activeViewportPose}
        speechState={activeViewportSpeech}
        cameraPreset={matchCamera}
        onCameraPresetChange={setMatchCamera}
        daylight={selectedPeriod}
        onDaylightChange={setSelectedPeriod}
        weatherMode={selectedWeatherMode}
        onWeatherModeChange={setSelectedWeatherMode}
        graphicsSettings={graphicsSettings}
        equippedStone={progression.equippedStone}
        equippedOutfit={progression.equippedOutfit}
        equippedStencil={progression.equippedStencil}
        avatar={progression.avatar}
        previewVenue={selectedVenue}
        previewPlace={selectedPlace}
        previewCourtSize={selectedCourtSize}
        lobbyPreview={lobbyPreview}
        onHudChange={handleHudChange}
        onMatchComplete={handleMatchComplete}
        onLoadProgress={handleSceneLoadProgress}
        onReady={handleSceneReady}
        onTraditionalSandboxChange={setTraditionalSandboxSnapshot}
      />

      <GameLoadingScreen
        progress={loadProgress.progress}
        stageLabel={loadProgress.stageLabel}
        visible={sceneLoading}
      />

      {/* ACTIVE TRADITIONAL SONKO MATCH & HUD (ALL 5 COURTYARDS) */}
      {traditionalSandboxOpen &&
        hud.screen === 'TITLE_MENU' &&
        traditionalSandboxSnapshot && (
          <TraditionalOrdinarySandboxOverlay
            snapshot={traditionalSandboxSnapshot}
            driver={compoundRef.current?.getTraditionalSandbox() ?? null}
            cameraPreset={matchCamera}
            touchControlsMode={settings.touchControlsMode}
            controllerLayout={settings.touchControllerLayout}
            onSelectCamera={(cam: CompoundCameraPreset) => {
              setMatchCamera(cam);
              compoundRef.current?.setCameraPreset(cam);
            }}
            onExit={closeTraditionalSandbox}
          />
        )}

      {/* EQUATORIAL STAGE 3D GAME LOBBY (HOME · PLAY · COMPETE · WORLD · SOCIAL) */}
      {hud.screen === 'TITLE_MENU' && !traditionalSandboxOpen && (
        <section
          aria-label="Sonko Game Lobby"
          className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between overflow-hidden"
        >
          <LobbyTopBar
            activeTab={lobbyTab}
            onSelectTab={handleSelectLobbyTab}
            playerName={onlineName}
            cowries={progression.cowries}
            streakDays={progression.dailyStreak.currentStreak}
            muted={muted}
            titlePeekMode={titlePeekMode}
            onToggleMute={toggleMute}
            onTogglePeekMode={() => {
              const next = !titlePeekModeRef.current;
              titlePeekModeRef.current = next;
              setTitlePeekMode(next);
              if (!next) {
                const returnCam = getCameraPresetForLobbyTab(lobbyTab, socialSubViewRef.current);
                matchCameraRef.current = returnCam;
                setMatchCamera(returnCam);
                compoundRef.current?.setCameraPreset(returnCam);
              }
            }}
            onOpenStall={() => setStallOpen(true)}
            onOpenStreak={() => {
              setJustClaimedDaily(null);
              setDailyStreakOpen(true);
            }}
            onOpenSettings={() => setSettingsOpen(true)}
            tiltEnabled={settings.tiltEnabled}
            tiltSupported={tilt.supported}
            onToggleTilt={handleToggleTilt}
          />

          {titlePeekMode ? (
            /* Explore Open-World Mode: unobstructed view with On-Screen Roam Pad + Keyboard Hints + World & Area Camera bars */
            <div className="flex-1 flex flex-col justify-end gap-2 px-4 pb-16 md:pb-6 pointer-events-none">
              <div className="w-full flex flex-col md:flex-row items-center md:items-end justify-between gap-2.5">
                {/* On-Screen Roam Walk Pad (mouse & touch friendly alongside WASD/Arrows) */}
                <div
                  role="group"
                  aria-label="Walk around open world"
                  className={`pointer-events-auto ${UI_SURFACE.bar} border ${UI_BORDER.default} rounded-2xl p-2 flex items-center gap-2 shadow-xl`}
                >
                  <div className="grid grid-cols-3 gap-1">
                    <div />
                    <button
                      type="button"
                      aria-label="Walk forward (W / Up Arrow)"
                      onPointerDown={() => compoundRef.current?.setRoamPadVector(1, 0, 0)}
                      onPointerUp={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                      onPointerLeave={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                      onPointerCancel={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                      className="w-9 h-9 rounded-lg bg-white/10 hover:bg-amber-500/25 active:bg-amber-500/40 border border-white/15 flex items-center justify-center text-[#FAF3E8] cursor-pointer select-none"
                    >
                      <ArrowUp className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <div />
                    <button
                      type="button"
                      aria-label="Strafe left (A / Left Arrow)"
                      onPointerDown={() => compoundRef.current?.setRoamPadVector(0, -1, 0)}
                      onPointerUp={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                      onPointerLeave={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                      onPointerCancel={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                      className="w-9 h-9 rounded-lg bg-white/10 hover:bg-amber-500/25 active:bg-amber-500/40 border border-white/15 flex items-center justify-center text-[#FAF3E8] cursor-pointer select-none"
                    >
                      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Walk backward (S / Down Arrow)"
                      onPointerDown={() => compoundRef.current?.setRoamPadVector(-1, 0, 0)}
                      onPointerUp={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                      onPointerLeave={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                      onPointerCancel={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                      className="w-9 h-9 rounded-lg bg-white/10 hover:bg-amber-500/25 active:bg-amber-500/40 border border-white/15 flex items-center justify-center text-[#FAF3E8] cursor-pointer select-none"
                    >
                      <ArrowDown className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Strafe right (D / Right Arrow)"
                      onPointerDown={() => compoundRef.current?.setRoamPadVector(0, 1, 0)}
                      onPointerUp={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                      onPointerLeave={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                      onPointerCancel={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                      className="w-9 h-9 rounded-lg bg-white/10 hover:bg-amber-500/25 active:bg-amber-500/40 border border-white/15 flex items-center justify-center text-[#FAF3E8] cursor-pointer select-none"
                    >
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                  {roamMode === 'drone' && (
                    <div className="flex flex-col gap-1">
                      <button
                        type="button"
                        aria-label="Rise camera (E)"
                        title="Climb / Rise (E)"
                        onPointerDown={() => compoundRef.current?.setRoamPadVector(0, 0, 1)}
                        onPointerUp={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                        onPointerLeave={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                        onPointerCancel={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                        className="w-8 h-9 rounded-lg bg-white/10 hover:bg-amber-500/25 active:bg-amber-500/40 border border-white/15 flex items-center justify-center text-amber-200 cursor-pointer select-none"
                      >
                        <ChevronUp className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Lower camera (Q)"
                        title="Lower (Q)"
                        onPointerDown={() => compoundRef.current?.setRoamPadVector(0, 0, -1)}
                        onPointerUp={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                        onPointerLeave={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                        onPointerCancel={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                        className="w-8 h-9 rounded-lg bg-white/10 hover:bg-amber-500/25 active:bg-amber-500/40 border border-white/15 flex items-center justify-center text-amber-200 cursor-pointer select-none"
                      >
                        <ChevronDown className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Center Controls Hint + Mode Switcher + World/Areas Stacks */}
                <div className="flex-1 flex flex-col items-center gap-2">
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <div
                      role="group"
                      aria-label="Open world navigation mode"
                      className={`pointer-events-auto ${UI_SURFACE.bar} border ${UI_BORDER.default} rounded-xl p-1 flex items-center gap-1 shadow-lg`}
                    >
                      <button
                        type="button"
                        aria-pressed={roamMode === 'walk'}
                        onClick={() => handleSelectRoamMode('walk')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          roamMode === 'walk'
                            ? 'bg-[#F59E0B] text-[#140B06]'
                            : 'text-[#E5D3BE]/85 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        <Footprints className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Walk Avatar</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={roamMode === 'drone'}
                        onClick={() => handleSelectRoamMode('drone')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          roamMode === 'drone'
                            ? 'bg-sky-300 text-[#071520]'
                            : 'text-[#E5D3BE]/85 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Drone Cam</span>
                      </button>
                    </div>

                    <div
                      className={`pointer-events-none ${UI_SURFACE.bar} border ${UI_BORDER.subtle} rounded-xl px-3.5 py-1.5 text-[11px] font-medium text-[#E5D3BE]/90 shadow-lg text-center`}
                    >
                      {roamMode === 'walk' ? (
                        <>
                          Drag orbit · <span className="text-amber-300 font-semibold">WASD / Arrows</span> or Pad to walk ·{' '}
                          <span className="text-amber-300 font-semibold">Shift</span> sprint · Scroll zoom
                        </>
                      ) : (
                        <>
                          Drag look · <span className="text-amber-300 font-semibold">WASD / Arrows</span> fly ·{' '}
                          <span className="text-sky-300 font-semibold">Q/E</span> altitude ·{' '}
                          <span className="text-amber-300 font-semibold">Shift</span> boost
                        </>
                      )}
                    </div>
                  </div>

                  <div
                    role="group"
                    aria-label="Inspect 3D world places"
                    className={`pointer-events-auto ${UI_SURFACE.bar} border ${UI_BORDER.default} rounded-2xl p-1.5 flex items-center gap-1 flex-wrap justify-center max-w-3xl shadow-xl`}
                  >
                    <span className="inline-flex items-center gap-1.5 px-2.5 text-xs font-medium text-amber-300">
                      <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Worlds</span>
                    </span>
                    {WORLD_PLACES.map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => handleSelectPlace(pl.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          selectedPlace === pl.id
                            ? 'bg-[#F59E0B] text-[#140B06] font-semibold'
                            : 'text-[#E5D3BE]/85 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        {pl.shortName}
                      </button>
                    ))}
                  </div>

                  <div
                    role="group"
                    aria-label="Inspect 3D courtyard and open-world areas"
                    className={`pointer-events-auto ${UI_SURFACE.bar} border ${UI_BORDER.default} rounded-2xl p-1.5 flex items-center gap-1 flex-wrap justify-center max-w-4xl shadow-xl`}
                  >
                    <span className="inline-flex items-center gap-1.5 px-2.5 text-xs font-medium text-amber-300">
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Areas</span>
                    </span>
                    {ALL_INSPECT_CAMERAS.map((cam) => (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => handleSelectInspectCamera(cam.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          matchCamera === cam.id
                            ? 'bg-[#F59E0B] text-[#140B06] font-semibold'
                            : 'text-[#E5D3BE]/85 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        {cam.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : lobbyTab === 'HOME' ? (
            <LobbyHomeOverlay
              activePlaceSpec={activePlaceSpec}
              weatherLabel={hud.weatherLabel}
              selectedRulesetId={selectedRulesetId}
              selectedMode={selectedMode}
              onSelectMode={handleSelectMode}
              selectedCourtSize={selectedCourtSize}
              selectedDifficulty={selectedDifficulty}
              selectedModifiers={selectedModifiers}
              progression={progression}
              dailyMission={progression.dailyMission}
              missionRerollAvailable={missionRerollAvailable}
              rerollLoading={rerollLoading}
              rerollMessage={rerollMessage}
              onRerollDailyMission={handleRerollDailyMission}
              isOnline={isOnline}
              onPlayMatch={handleStartQuickMatch}
              onOpenQuickMatchSetup={() => setQuickMatchOpen(true)}
              onOpenWardrobe={() => setCustomizerOpen(true)}
              onOpenOnlineLobby={handleOpenOnlineLobby}
              onOpenTour={() => setTourOpen(true)}
              onExploreWorld={() => {
                setTitlePeekMode(true);
                setMatchCamera('gate_path');
                compoundRef.current?.setCameraPreset('gate_path');
              }}
              onNavigateTab={handleSelectLobbyTab}
            />
          ) : lobbyTab === 'PLAY' ? (
            <PlayExperienceView
              selectedRulesetId={selectedRulesetId}
              onSelectRulesetId={handleSelectRulesetId}
              selectedExperienceId={selectedPlayExpId}
              onSelectExperienceId={setSelectedPlayExpId}
              onPreviewExperienceChange={setHoveredPlayExpId}
              onSubViewChange={setPlaySubView}
              selectedMode={selectedMode}
              onSelectMode={handleSelectMode}
              selectedDifficulty={selectedDifficulty}
              onSelectDifficulty={setSelectedDifficulty}
              selectedModifiers={selectedModifiers}
              onToggleModifier={handleToggleModifier}
              onClearModifiers={handleClearModifiers}
              selectedCourtSize={selectedCourtSize}
              onSelectCourtSize={setSelectedCourtSize}
              selectedPlace={selectedPlace}
              onSelectPlace={handleSelectPlace}
              selectedPeriod={selectedPeriod}
              onSelectPeriod={setSelectedPeriod}
              selectedWeatherMode={selectedWeatherMode}
              onSelectWeatherMode={setSelectedWeatherMode}
              progression={progression}
              isOnline={isOnline}
              onStartMatch={handleStartQuickMatch}
              onStartQuickMode={(mode) => {
                handleSelectMode(mode);
                if (selectedRulesetId === 'traditional_sonko_v1') {
                  launchTraditionalMatch(mode, selectedVenue);
                  return;
                }
                setTitlePeekMode(false);
                setRoamPlayingMode(false);
                const cam = settingsRef.current.defaultCamera;
                setMatchCamera(cam);
                compoundRef.current?.startGame(
                  mode,
                  selectedDifficulty,
                  selectedCourtSize,
                  selectedVenue,
                  selectedModifiers
                );
                compoundRef.current?.setCameraPreset(cam);
              }}
              onStartTourStop={handleStartTourStop}
              onOpenTourModal={() => setTourOpen(true)}
              onOpenOnlineLobby={handleOpenOnlineLobby}
            />
          ) : lobbyTab === 'WORLD' ? (
            <WorldExperienceView
              subView={worldSubView}
              onSubViewChange={setWorldSubView}
              selectedPlace={selectedPlace}
              onSelectPlace={handleSelectPlace}
              selectedPeriod={selectedPeriod}
              onSelectPeriod={setSelectedPeriod}
              selectedWeatherMode={selectedWeatherMode}
              onSelectWeatherMode={setSelectedWeatherMode}
              cameraPreset={matchCamera}
              onSelectCamera={(cam) => {
                setMatchCamera(cam);
                compoundRef.current?.setCameraPreset(cam);
              }}
              weatherLabel={hud.weatherLabel}
              muted={muted}
              onToggleMute={toggleMute}
              progression={progression}
              traditionalPreviewMode={traditionalPreviewMode}
              onTraditionalPreviewModeChange={setTraditionalPreviewMode}
              onOpenTraditionalSandbox={
                selectedPlace === 'kampala_compound' ? openTraditionalSandbox : undefined
              }
              onOpenAdvancedTools={() => setAdvancedToolsOpen(true)}
              onExploreWorld={() => {
                setTitlePeekMode(true);
                setMatchCamera('gate_path');
                compoundRef.current?.setCameraPreset('gate_path');
              }}
              onPlayHere={() => handleSelectLobbyTab('PLAY')}
            />
          ) : lobbyTab === 'COMPETE' ? (
            <CompeteExperienceView
              viewState={competeViewState}
              onViewStateChange={setCompeteViewState}
              selectedPillarId={competePillarId}
              onSelectPillarId={setCompetePillarId}
              progression={progression}
              playerName={onlineName}
              onPlayerNameChange={handlePlayerNameChange}
              leaderboardPlayerId={leaderboardPlayerId}
              selectedPlace={selectedPlace}
              selectedMode={selectedMode}
              isOnline={isOnline}
              weatherLabel={hud.weatherLabel}
              missionRerollAvailable={missionRerollAvailable}
              rerollLoading={rerollLoading}
              rerollMessage={rerollMessage}
              bonusChestAvailable={bonusChestAvailable}
              onRerollDailyMission={handleRerollDailyMission}
              onOpenOnlineLobby={handleOpenOnlineLobby}
              onOpenTourModal={() => setTourOpen(true)}
              onOpenAchievementsModal={() => setAchievementsOpen(true)}
              onOpenDailyStreakModal={() => setDailyStreakOpen(true)}
              onStartCompetitiveTrial={() => {
                handleSelectMode('VS_BOT');
                setSelectedDifficulty((prev) =>
                  prev === 'EASY' || prev === 'NORMAL' ? 'HARD' : prev
                );
                handleSelectLobbyTab('PLAY');
              }}
              onGoToPlay={() => handleSelectLobbyTab('PLAY')}
            />
          ) : (
            <SocialExperienceView
              subView={socialSubView}
              onSubViewChange={handleSelectSocialSubView}
              playerName={onlineName}
              onPlayerNameChange={handlePlayerNameChange}
              progression={progression}
              selectedPlace={selectedPlace}
              selectedCourtSize={selectedCourtSize}
              selectedDifficulty={selectedDifficulty}
              isOnline={isOnline}
              wsConnected={wsConnected}
              muted={muted}
              onToggleMute={toggleMute}
              onOpenWardrobe={() => setCustomizerOpen(true)}
              onOpenStall={() => setStallOpen(true)}
              onOpenOnlineLobby={handleOpenOnlineLobby}
              onJoinOnlineInvite={(code) => {
                handleSelectMode('ONLINE_1V1');
                setInviteJoinCode(code);
                if (isOnline) {
                  sonkoOnline.connect();
                }
                setOnlineLobbyOpen(true);
              }}
              onStartQuickMode={(mode) => {
                handleSelectMode(mode);
                if (selectedRulesetId === 'traditional_sonko_v1') {
                  launchTraditionalMatch(mode, selectedVenue);
                  return;
                }
                setTitlePeekMode(false);
                const cam = settingsRef.current.defaultCamera;
                setMatchCamera(cam);
                compoundRef.current?.startGame(
                  mode,
                  selectedDifficulty,
                  selectedCourtSize,
                  selectedVenue,
                  selectedModifiers
                );
                compoundRef.current?.setCameraPreset(cam);
              }}
              onGoToPlay={() => handleSelectLobbyTab('PLAY')}
              onCompanionInteract={(slot, reaction) => {
                const { emotion, emoteMode } = triggerCompanionSocialReaction(slot, reaction);
                compoundRef.current?.interactCompanion(slot, emotion, 2.4, emoteMode);
              }}
            />
          )}
        </section>
      )}

      {/* ACTIVE PLAYING HUD (or Open-World Roam Overlay when toggled mid-match) */}
      {hud.screen === 'PLAYING' && roamPlayingMode && (
        <div className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
          <div className="flex items-start justify-end gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={() => setRoamPlayingMode(false)}
              className={`min-h-[40px] px-3.5 flex items-center gap-1.5 rounded-xl text-xs font-semibold cursor-pointer ${UI_CONTROL.primaryCta}`}
            >
              <PlayCircle className="w-4 h-4" aria-hidden="true" />
              <span>Back to Match</span>
            </button>
            <button
              type="button"
              onClick={() => compoundRef.current?.pauseGame()}
              aria-label="Pause game"
              className={`min-w-[40px] min-h-[40px] px-3 flex items-center gap-1.5 rounded-xl ${UI_SURFACE.hudGlass} hover:bg-white/[0.14] border border-white/14 text-xs font-medium text-[#FAF3E8] transition-colors cursor-pointer`}
            >
              <Pause className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Pause</span>
            </button>
          </div>

          <div className="w-full flex flex-col md:flex-row items-center md:items-end justify-between gap-2.5">
            <div
              role="group"
              aria-label="Walk around open world"
              className={`pointer-events-auto ${UI_SURFACE.bar} border ${UI_BORDER.default} rounded-2xl p-2 flex items-center gap-2 shadow-xl`}
            >
              <div className="grid grid-cols-3 gap-1">
                <div />
                <button
                  type="button"
                  aria-label="Walk forward (W / Up Arrow)"
                  onPointerDown={() => compoundRef.current?.setRoamPadVector(1, 0, 0)}
                  onPointerUp={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                  onPointerLeave={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                  onPointerCancel={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                  className="w-9 h-9 rounded-lg bg-white/10 hover:bg-amber-500/25 active:bg-amber-500/40 border border-white/15 flex items-center justify-center text-[#FAF3E8] cursor-pointer select-none"
                >
                  <ArrowUp className="w-4 h-4" aria-hidden="true" />
                </button>
                <div />
                <button
                  type="button"
                  aria-label="Strafe left (A / Left Arrow)"
                  onPointerDown={() => compoundRef.current?.setRoamPadVector(0, -1, 0)}
                  onPointerUp={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                  onPointerLeave={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                  onPointerCancel={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                  className="w-9 h-9 rounded-lg bg-white/10 hover:bg-amber-500/25 active:bg-amber-500/40 border border-white/15 flex items-center justify-center text-[#FAF3E8] cursor-pointer select-none"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Walk backward (S / Down Arrow)"
                  onPointerDown={() => compoundRef.current?.setRoamPadVector(-1, 0, 0)}
                  onPointerUp={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                  onPointerLeave={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                  onPointerCancel={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                  className="w-9 h-9 rounded-lg bg-white/10 hover:bg-amber-500/25 active:bg-amber-500/40 border border-white/15 flex items-center justify-center text-[#FAF3E8] cursor-pointer select-none"
                >
                  <ArrowDown className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Strafe right (D / Right Arrow)"
                  onPointerDown={() => compoundRef.current?.setRoamPadVector(0, 1, 0)}
                  onPointerUp={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                  onPointerLeave={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                  onPointerCancel={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                  className="w-9 h-9 rounded-lg bg-white/10 hover:bg-amber-500/25 active:bg-amber-500/40 border border-white/15 flex items-center justify-center text-[#FAF3E8] cursor-pointer select-none"
                >
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              {roamMode === 'drone' && (
                <div className="flex flex-col gap-1">
                  <button
                    type="button"
                    aria-label="Rise camera (E)"
                    onPointerDown={() => compoundRef.current?.setRoamPadVector(0, 0, 1)}
                    onPointerUp={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                    onPointerLeave={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                    onPointerCancel={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                    className="w-8 h-9 rounded-lg bg-white/10 hover:bg-amber-500/25 active:bg-amber-500/40 border border-white/15 flex items-center justify-center text-amber-200 cursor-pointer select-none"
                  >
                    <ChevronUp className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Lower camera (Q)"
                    onPointerDown={() => compoundRef.current?.setRoamPadVector(0, 0, -1)}
                    onPointerUp={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                    onPointerLeave={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                    onPointerCancel={() => compoundRef.current?.setRoamPadVector(0, 0, 0)}
                    className="w-8 h-9 rounded-lg bg-white/10 hover:bg-amber-500/25 active:bg-amber-500/40 border border-white/15 flex items-center justify-center text-amber-200 cursor-pointer select-none"
                  >
                    <ChevronDown className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 flex flex-col items-center gap-2">
              <div className="flex flex-wrap items-center justify-center gap-2">
                <div
                  role="group"
                  aria-label="Open world navigation mode"
                  className={`pointer-events-auto ${UI_SURFACE.bar} border ${UI_BORDER.default} rounded-xl p-1 flex items-center gap-1 shadow-lg`}
                >
                  <button
                    type="button"
                    aria-pressed={roamMode === 'walk'}
                    onClick={() => handleSelectRoamMode('walk')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      roamMode === 'walk'
                        ? 'bg-[#F59E0B] text-[#140B06]'
                        : 'text-[#E5D3BE]/85 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Footprints className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Walk Avatar</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={roamMode === 'drone'}
                    onClick={() => handleSelectRoamMode('drone')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      roamMode === 'drone'
                        ? 'bg-sky-300 text-[#071520]'
                        : 'text-[#E5D3BE]/85 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Drone Cam</span>
                  </button>
                </div>

                <div
                  className={`pointer-events-none ${UI_SURFACE.bar} border ${UI_BORDER.subtle} rounded-xl px-3.5 py-1.5 text-[11px] font-medium text-[#E5D3BE]/90 shadow-lg text-center`}
                >
                  {roamMode === 'walk' ? (
                    <>
                      Walk Avatar · Drag orbit · <span className="text-amber-300 font-semibold">WASD / Arrows</span> or Pad · Shift sprint
                    </>
                  ) : (
                    <>
                      Drone Cam · Drag look · <span className="text-amber-300 font-semibold">WASD / Arrows</span> fly · Q/E altitude
                    </>
                  )}
                </div>
              </div>

              <div
                role="group"
                aria-label="Explore open-world areas"
                className={`pointer-events-auto ${UI_SURFACE.bar} border ${UI_BORDER.default} rounded-2xl p-1.5 flex items-center gap-1 flex-wrap justify-center max-w-4xl shadow-xl`}
              >
                <span className="inline-flex items-center gap-1.5 px-2.5 text-xs font-medium text-amber-300">
                  <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Areas</span>
                </span>
                {ALL_INSPECT_CAMERAS.map((cam) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => handleSelectInspectCamera(cam.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      matchCamera === cam.id
                        ? 'bg-[#F59E0B] text-[#140B06] font-semibold'
                        : 'text-[#E5D3BE]/85 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {cam.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE PLAYING HUD (Premium minimal player avatar + count top bar) */}
      {hud.screen === 'PLAYING' && !roamPlayingMode && (
        <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
          {/* Top Perimeter Clusters */}
          <div className="flex items-start justify-between gap-3">
            {/* Top-Left: Minimal Player / Team Avatar + Score Capsules */}
            <div className="flex flex-wrap items-center gap-2">
              {hud.mode === 'TEAM_2V2' ? (
                ([0, 1] as const).map((teamId) => {
                  const isTeamTurn = activePlayer?.teamId === teamId;
                  const teamHouses = Object.values(hud.houses).filter((o) => o === teamId).length;
                  const rep =
                    (isTeamTurn ? activePlayer : hud.players.find((pl) => pl.teamId === teamId)) ??
                    hud.players[0];
                  const teamName =
                    teamId === 0 ? 'Cranes' : 'Waves';
                  return (
                    <div
                      key={teamId}
                      className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-2xl border transition-all ${UI_SURFACE.hudGlass} ${
                        isTeamTurn
                          ? 'border-amber-400/80 shadow-[0_0_20px_-6px_rgba(245,158,11,0.45)]'
                          : 'border-white/12 opacity-80'
                      }`}
                    >
                      <PlayerHudAvatar
                        hairStyle={rep.hairStyle}
                        skinTone={rep.skinTone}
                        primaryColor={rep.primaryColor}
                        accentColor={rep.accentColor}
                        active={isTeamTurn}
                        teamTone={teamId === 0 ? 'emerald' : 'crimson'}
                        sizeClass="w-8 h-8 sm:w-9 sm:h-9"
                      />
                      <div className="min-w-0 leading-tight">
                        <div className="text-[11px] sm:text-xs font-semibold text-[#FAF3E8] truncate max-w-[92px]">
                          {isTeamTurn ? rep.name.replace(' (Bot)', '') : teamName}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] font-mono-num text-[#E5D3BE]/70">
                          <span>
                            Sq {hud.teamTargets[teamId]}/{hud.courtSize}
                          </span>
                          {teamHouses > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-amber-300">
                              <Home className="w-2.5 h-2.5" aria-hidden="true" />
                              <span>{teamHouses}</span>
                            </span>
                          )}
                          {hud.livesEnabled && hud.maxLives > 0 && (
                            <span
                              className="inline-flex items-center gap-0.5 ml-0.5"
                              aria-label={`${hud.teamLives[teamId]} lives left`}
                            >
                              {Array.from({ length: hud.maxLives }).map((_, lifeIdx) => {
                                const alive = lifeIdx < (hud.teamLives[teamId] ?? 0);
                                return (
                                  <Heart
                                    key={lifeIdx}
                                    className={`w-2.5 h-2.5 ${
                                      alive ? 'text-rose-400 fill-rose-400' : 'text-white/20'
                                    }`}
                                    aria-hidden="true"
                                  />
                                );
                              })}
                            </span>
                          )}
                        </div>
                      </div>
                      <div
                        className={`pl-1.5 font-display font-extrabold font-mono-num tabular-nums text-base sm:text-lg leading-none ${
                          isTeamTurn ? 'text-amber-300' : 'text-[#FAF3E8]'
                        }`}
                      >
                        {hud.teamScores[teamId]}
                      </div>
                    </div>
                  );
                })
              ) : (
                hud.players.map((p, idx) => {
                  const isTurn = hud.activePlayerIndex === idx;
                  const shortName = p.name.replace(' (Bot)', '');
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-2xl border transition-all ${UI_SURFACE.hudGlass} ${
                        isTurn
                          ? 'border-amber-400/80 shadow-[0_0_20px_-6px_rgba(245,158,11,0.45)]'
                          : 'border-white/12 opacity-80'
                      }`}
                    >
                      <PlayerHudAvatar
                        hairStyle={p.hairStyle}
                        skinTone={p.skinTone}
                        primaryColor={p.primaryColor}
                        accentColor={p.accentColor}
                        active={isTurn}
                        teamTone={p.teamId === 0 ? 'emerald' : 'crimson'}
                        sizeClass="w-8 h-8 sm:w-9 sm:h-9"
                      />
                      <div className="min-w-0 leading-tight">
                        <div className="text-[11px] sm:text-xs font-semibold text-[#FAF3E8] truncate max-w-[92px]">
                          {shortName}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] font-mono-num text-[#E5D3BE]/70">
                          <span>
                            Sq {p.targetSquare}/{hud.courtSize}
                          </span>
                          {p.housesOwned.length > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-amber-300">
                              <Home className="w-2.5 h-2.5" aria-hidden="true" />
                              <span>{p.housesOwned.length}</span>
                            </span>
                          )}
                          {hud.livesEnabled && hud.maxLives > 0 && (
                            <span
                              className="inline-flex items-center gap-0.5 ml-0.5"
                              aria-label={`${p.lives} lives left`}
                            >
                              {Array.from({ length: hud.maxLives }).map((_, lifeIdx) => {
                                const alive = lifeIdx < p.lives;
                                return (
                                  <Heart
                                    key={lifeIdx}
                                    className={`w-2.5 h-2.5 ${
                                      alive ? 'text-rose-400 fill-rose-400' : 'text-white/20'
                                    }`}
                                    aria-hidden="true"
                                  />
                                );
                              })}
                            </span>
                          )}
                        </div>
                      </div>
                      <div
                        className={`pl-1.5 font-display font-extrabold font-mono-num tabular-nums text-base sm:text-lg leading-none ${
                          isTurn ? 'text-amber-300' : 'text-[#FAF3E8]'
                        }`}
                      >
                        {p.score}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Top-Right: Minimal Action Controls (+ critical alert only when needed) */}
            <div className="flex items-center gap-2 pointer-events-auto">
              {hud.mode === 'ONLINE_1V1' && hud.onlineRoomCode && (
                <div className={`hidden sm:flex items-center gap-1.5 ${UI_SURFACE.hudGlass} border border-amber-400/35 rounded-xl px-3 py-2 text-xs`}>
                  <Globe className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                  <span className="font-mono-num font-semibold text-amber-200">
                    {hud.onlineRoomCode}
                  </span>
                  {hud.onlineOpponentConnected === false && (
                    <span className="text-red-300">· Reconnecting</span>
                  )}
                </div>
              )}

              {Math.abs(hud.windX) > 0.008 && (
                <div
                  title={`Courtyard Wind (${activeVenueSpec.shortName})`}
                  className={`hidden md:flex items-center gap-1.5 ${UI_SURFACE.hudGlass} border border-white/12 rounded-xl px-2.5 py-2 text-xs text-sky-300 font-mono-num`}
                >
                  <Wind className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {hud.windX >= 0 ? '→' : '←'} {Math.round(Math.abs(hud.windX) * 100)}
                  </span>
                </div>
              )}

              {hud.balance < 65 && (
                <div className={`hidden sm:flex items-center gap-1.5 ${UI_SURFACE.hudGlass} border border-amber-400/40 rounded-xl px-3 py-2 text-xs`}>
                  <Footprints className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                  <span className={`font-mono-num font-semibold ${balanceTextColor}`}>
                    {hud.balance}% · {balanceStateLabel}
                  </span>
                </div>
              )}

              {(tilt.supported || settings.tiltEnabled) && (
                <div className="lg:hidden flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleToggleTilt}
                    aria-pressed={settings.tiltEnabled}
                    aria-label={
                      settings.tiltEnabled
                        ? 'Disable device tilt steering'
                        : 'Enable device tilt steering'
                    }
                    title={settings.tiltEnabled ? 'Tilt Steering On' : 'Enable Tilt Steering'}
                    className={`min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                      settings.tiltEnabled
                        ? tilt.status === 'active'
                          ? 'bg-amber-500/28 border-amber-400/75 text-amber-200'
                          : 'bg-amber-900/50 border-amber-400/45 text-amber-200'
                        : `${UI_SURFACE.hudGlass} hover:bg-white/[0.14] border-white/14 text-[#FAF3E8]`
                    }`}
                  >
                    <Smartphone className="w-4 h-4" aria-hidden="true" />
                  </button>
                  {settings.tiltEnabled && tilt.status === 'active' && (
                    <button
                      type="button"
                      onClick={tilt.calibrate}
                      aria-label="Calibrate neutral tilt center"
                      title="Recenter tilt"
                      className={`min-w-[38px] min-h-[42px] flex items-center justify-center rounded-xl ${UI_SURFACE.hudGlass} hover:bg-white/[0.14] border border-amber-400/35 text-amber-200 transition-colors cursor-pointer`}
                    >
                      <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setRoamPlayingMode(true);
                  setMatchCamera('gate_path');
                  compoundRef.current?.setCameraPreset('gate_path');
                }}
                aria-label="Explore Open World"
                title="Wander Open World (WASD / Drag)"
                className={`min-w-[42px] min-h-[42px] px-2.5 flex items-center justify-center gap-1.5 rounded-xl bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/45 text-xs font-semibold text-amber-200 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400`}
              >
                <Compass className="w-4 h-4 text-amber-300" aria-hidden="true" />
                <span className="hidden sm:inline">Roam</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const quickPresets: CompoundCameraPreset[] = ['play', 'eye_view', 'aim_target', 'top_aim', 'courtyard'];
                  const idx = quickPresets.indexOf(matchCameraRef.current);
                  const next = quickPresets[(idx + 1) % quickPresets.length];
                  matchCameraRef.current = next;
                  setMatchCamera(next);
                  compoundRef.current?.setCameraPreset(next);
                }}
                aria-label="Switch match camera angle"
                className={`lg:hidden min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl ${UI_SURFACE.hudGlass} hover:bg-white/[0.14] border border-white/14 text-[#FAF3E8] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400`}
              >
                <Camera className="w-4 h-4 text-amber-300" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className={`min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl ${UI_SURFACE.hudGlass} hover:bg-white/[0.14] border border-white/14 text-[#FAF3E8] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400`}
              >
                {muted ? (
                  <VolumeX className="w-4 h-4 text-amber-300" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4 text-amber-300" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => compoundRef.current?.pauseGame()}
                aria-label="Pause game"
                className={`min-w-[42px] min-h-[42px] px-3 flex items-center gap-1.5 rounded-xl ${UI_SURFACE.hudGlass} hover:bg-white/[0.14] border border-white/14 text-xs font-medium text-[#FAF3E8] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400`}
              >
                <Pause className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Pause</span>
              </button>
            </div>
          </div>

          {/* Contextual Timed Hopping & Timed Stone Scoop Bars (local turn only) */}
          {isLocalTurn && ((hud.hopTimerRemaining !== null && hud.hopTimerMax && hud.hopTimerMax > 0) || (hud.phase === 'PICKUP_STONE' && hud.scoopCheckActive)) && (
            <div className="mx-auto flex flex-col items-center gap-2 max-w-sm w-full px-2">
              {hud.hopTimerRemaining !== null && hud.hopTimerMax && hud.hopTimerMax > 0 && (
                <div className={`w-full ${UI_SURFACE.hudGlass} border border-amber-400/45 rounded-2xl px-3.5 py-2 flex items-center gap-3 shadow-lg`}>
                  <Timer className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                  <span className="text-[11px] font-semibold text-[#FAF3E8] whitespace-nowrap">
                    Hop Timer
                  </span>
                  <div className="flex-1 h-2 bg-black/55 rounded-full overflow-hidden border border-white/15">
                    <div
                      className="h-full transition-[width] duration-75"
                      style={{
                        width: `${Math.max(0, Math.min(100, (hud.hopTimerRemaining / hud.hopTimerMax) * 100))}%`,
                        backgroundColor:
                          hud.hopTimerRemaining / hud.hopTimerMax < 0.35 ? '#F87171' : '#FBBF24',
                      }}
                    />
                  </div>
                  <span
                    className={`font-mono-num tabular-nums text-xs font-bold w-10 text-right ${
                      hud.hopTimerRemaining / hud.hopTimerMax < 0.35 ? 'text-red-300' : 'text-amber-200'
                    }`}
                  >
                    {hud.hopTimerRemaining.toFixed(1)}s
                  </span>
                </div>
              )}

              {hud.phase === 'PICKUP_STONE' && hud.scoopCheckActive && (
                <div className={`pointer-events-auto w-full ${UI_SURFACE.hudGlass} border border-emerald-400/55 rounded-2xl px-4 py-2.5 flex flex-col gap-2 shadow-xl`}>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-emerald-300">
                      Timed Stone Scoop · Press Space / E / Click
                    </span>
                    <span className="font-mono-num tabular-nums text-[#E5D3BE]/80">
                      {hud.scoopAttemptsLeft} {hud.scoopAttemptsLeft === 1 ? 'try' : 'tries'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <div className="relative flex-1 h-4 bg-black/65 rounded-lg overflow-hidden border border-white/15">
                      <div
                        className="absolute inset-y-0 bg-emerald-400/45 border-x border-emerald-300"
                        style={{
                          left: `${Math.max(0, (hud.scoopSweetCenter - hud.scoopSweetWidth / 2) * 100)}%`,
                          width: `${Math.min(100, hud.scoopSweetWidth * 100)}%`,
                        }}
                      />
                      <div
                        className="absolute inset-y-0 w-1.5 -ml-0.75 bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.9)]"
                        style={{
                          left: `${Math.max(0, Math.min(100, hud.scoopGaugePos * 100))}%`,
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => compoundRef.current?.triggerAction()}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${UI_CONTROL.amberAction}`}
                    >
                      Scoop!
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Desktop Slim Camera Switcher & Toss Power Bar (hidden on small screens where virtual controller handles power/aim) */}
          <div className="hidden lg:flex items-end justify-between gap-4">
            {settings.touchControlsMode === 'always' && isLocalTurn ? (
              <div className="w-36" aria-hidden="true" />
            ) : (
              <div
                role="group"
                aria-label="Quick match camera angle"
                className={`pointer-events-auto flex items-center gap-1 p-1 ${UI_SURFACE.hudGlass} border border-white/14 rounded-xl`}
              >
              <Camera className="w-3.5 h-3.5 text-amber-300 ml-1.5 mr-0.5" aria-hidden="true" />
              {(
                [
                  { id: 'play', label: 'Dynamic' },
                  { id: 'eye_view', label: 'Eye View' },
                  { id: 'aim_target', label: 'Aim' },
                  { id: 'top_aim', label: 'Top' },
                  { id: 'courtyard', label: 'Side' },
                ] as const
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => {
                    setMatchCamera(cam.id);
                    compoundRef.current?.setCameraPreset(cam.id);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    matchCamera === cam.id
                      ? 'bg-[#F59E0B] text-[#140B06] font-semibold'
                      : 'text-[#E5D3BE]/85 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
              <span className="text-[10px] text-[#E5D3BE]/55 px-1.5 font-mono-num">C</span>
              </div>
            )}

            {isAimPhase && isLocalTurn && (
              <div className={`${UI_SURFACE.hudGlass} border border-white/14 rounded-2xl px-4 py-2 flex items-center gap-3 w-64`}>
                <span className="text-[11px] font-semibold text-amber-200 whitespace-nowrap">
                  TOSS POWER
                </span>
                <div className="flex-1 h-2.5 bg-black/55 rounded-full overflow-hidden border border-white/15">
                  <div
                    className="h-full transition-[width] duration-75"
                    style={{
                      width: `${Math.round(hud.aimPower * 100)}%`,
                      backgroundColor: hud.isCharging ? '#FBBF24' : '#D97706',
                    }}
                  />
                </div>
                <span className="font-mono-num text-xs text-[#FAF3E8] w-9 text-right">
                  {Math.round(hud.aimPower * 100)}%
                </span>
              </div>
            )}

            <div className="w-36" aria-hidden="true" />
          </div>

          {/* Football-2026 Translucent Virtual Game Controller (Hidden on desktop by default, visible on small screens by default) */}
          {isLocalTurn && (
            <VirtualGameController
              touchControlsMode={settings.touchControlsMode}
              controllerLayout={settings.touchControllerLayout}
              phase={hud.phase}
              aimPower={hud.aimPower}
              isCharging={hud.isCharging}
              hopNextStepLabel={hud.hopNextStepLabel}
              aimFocused={matchCamera === 'eye_view'}
              onAxisChange={(x) => compoundRef.current?.setTouchAxis(x)}
              onStartAimCharge={() => compoundRef.current?.startTossCharge()}
              onReleaseAimCharge={() => compoundRef.current?.releaseTossCharge()}
              onCancelAimCharge={() => compoundRef.current?.cancelTossCharge()}
              onTriggerAction={() => compoundRef.current?.triggerAction()}
              onToggleAimCamera={() => {
                const nextCam: CompoundCameraPreset =
                  matchCamera === 'eye_view' ? 'play' : 'eye_view';
                setMatchCamera(nextCam);
                compoundRef.current?.setCameraPreset(nextCam);
              }}
              onUserActivity={markUserActivity}
            />
          )}

          {/* Animated Instruction Toast (once after 30s idle) & Character Dialog Toasts */}
          <GameplayToasts
            hud={hud}
            isLocalTurn={isLocalTurn}
            instructionToastMode={settings.instructionToastMode}
            dialogToastMode={settings.dialogToastMode}
            lastUserActivityAt={lastUserActivityAt}
          />
        </div>
      )}

      {/* PAUSE MODAL */}
      {hud.screen === 'PAUSED' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Game Paused"
          className="absolute inset-0 z-40 flex items-center justify-center bg-black/72 p-4"
        >
          <div className={`w-full max-w-sm ${UI_SURFACE.modal} border ${UI_BORDER.modal} rounded-2xl p-6 flex flex-col gap-5`}>
            <div>
              <h2 className="font-display text-2xl font-bold text-[#FAF3E8]">Game Paused</h2>
              <p className="text-sm text-[#E5D3BE]/75 mt-1">
                {hud.mode === 'SOLO'
                  ? 'Solo Mastery'
                  : hud.mode === 'VS_BOT'
                    ? 'Match vs Amina'
                    : hud.mode === 'TEAM_2V2'
                      ? '2v2 Teams (Cranes vs Waves)'
                      : hud.mode === 'ONLINE_1V1'
                        ? `Online Room ${hud.onlineRoomCode ?? ''}`
                        : '2-Player Courtyard Match'}{' '}
                · {getDifficultyLabel(hud.difficulty)}
                {countActiveModifiers(hud.challengeModifiers) > 0
                  ? ` · ${getActiveModifierSpecs(hud.challengeModifiers)
                      .map((m) => m.shortLabel)
                      .join(' · ')}`
                  : ''}{' '}
                · Turn {hud.turnCount}
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => compoundRef.current?.resumeGame()}
                className={`w-full py-3 px-4 rounded-xl text-sm whitespace-nowrap ${UI_CONTROL.amberAction}`}
              >
                Resume
              </button>
              {hud.mode !== 'ONLINE_1V1' && (
                <button
                  type="button"
                  onClick={() => compoundRef.current?.restartGame()}
                  className={`w-full py-3 px-4 rounded-xl font-medium text-sm whitespace-nowrap ${UI_CONTROL.secondaryButton}`}
                >
                  Restart Match
                </button>
              )}
              <button
                type="button"
                onClick={() => setAchievementsOpen(true)}
                className={`w-full py-3 px-4 rounded-xl font-medium text-sm whitespace-nowrap inline-flex items-center justify-center gap-2 ${UI_CONTROL.secondaryButton}`}
              >
                <Trophy className="w-4 h-4 text-amber-300" aria-hidden="true" />
                <span>
                  Achievements ({achievementsUnlockedCount}/{ACHIEVEMENT_CATALOG.length})
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className={`w-full py-3 px-4 rounded-xl font-medium text-sm whitespace-nowrap inline-flex items-center justify-center gap-2 ${UI_CONTROL.secondaryButton}`}
              >
                <Settings className="w-4 h-4 text-amber-300" aria-hidden="true" />
                <span>Settings</span>
              </button>
              <PWAInstallButton variant="compact" />
              <button
                type="button"
                onClick={() => {
                  setOnlineRoom(null);
                  setOnlineSlot(null);
                  compoundRef.current?.returnToTitle();
                }}
                className="w-full py-3 px-4 rounded-xl bg-transparent hover:bg-white/10 border border-white/14 text-[#E5D3BE] font-medium text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY / GAME OVER MODAL */}
      {hud.screen === 'GAME_OVER' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Match Results"
          className="pointer-events-none absolute inset-0 z-40 flex items-end md:items-center justify-center md:justify-start md:pl-10 lg:pl-14 bg-gradient-to-r from-black/70 via-black/25 to-transparent p-4"
        >
          <div className={`pointer-events-auto w-full max-w-md ${UI_SURFACE.modal} border ${UI_BORDER.modal} rounded-2xl p-7 flex flex-col gap-6 shadow-2xl`}>
            <div>
              <div className="text-xs font-medium text-amber-300">
                {hud.mode === 'ONLINE_1V1'
                  ? hud.winnerTeamId === hud.onlineLocalSlot
                    ? 'Courtyard Champion'
                    : 'Match Complete'
                  : hud.winnerTeamId === 0
                    ? 'Courtyard Champion'
                    : 'Match Complete'}
              </div>
              <h2 className="font-display text-3xl font-bold text-[#FAF3E8] mt-1">
                {hud.winnerLabel ?? 'Round Complete'}
              </h2>
              {hud.winReason && (
                <p className="text-sm text-[#E5D3BE]/85 mt-1.5">{hud.winReason}</p>
              )}
            </div>

            <div className="border-t border-b border-[#FAF3E8]/12 py-4 flex flex-col gap-3">
              {hud.mode === 'TEAM_2V2' ? (
                ([0, 1] as const).map((teamId) => {
                  const members = hud.players.filter((pl) => pl.teamId === teamId);
                  const teamHouses = Object.values(hud.houses).filter((o) => o === teamId).length;
                  const teamBullseyes = members.reduce((s, m) => s + m.perfectTosses, 0);
                  return (
                    <div key={teamId} className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`inline-block w-2.5 h-2.5 rounded-sm ${
                            teamId === 0 ? 'bg-emerald-500' : 'bg-red-500'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="font-semibold text-[#FAF3E8]">
                          {teamId === 0
                            ? 'Team Cranes (You & Kato)'
                            : 'Team Waves (Amina & Mugisha)'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 text-xs text-[#E5D3BE]/80 font-mono-num">
                        <span>{hud.teamScores[teamId]} pts</span>
                        <span aria-hidden="true">·</span>
                        <span>{teamHouses} Houses</span>
                        <span aria-hidden="true">·</span>
                        <span>{teamBullseyes} Bullseyes</span>
                      </div>
                    </div>
                  );
                })
              ) : (
                hud.players.map((p) => (
                  <div key={p.id} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`inline-block w-2.5 h-2.5 rounded-sm ${
                          p.teamId === 0 ? 'bg-emerald-500' : 'bg-red-500'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-[#FAF3E8]">{p.name}</span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-[#E5D3BE]/80 font-mono-num">
                      <span>{p.score} pts</span>
                      <span aria-hidden="true">·</span>
                      <span>{p.housesOwned.length} Houses</span>
                      <span aria-hidden="true">·</span>
                      <span>{p.perfectTosses} Bullseyes</span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {hud.lastMatchReward && (
              <div className="bg-black/35 border border-amber-400/25 rounded-2xl p-4 flex flex-col gap-2.5">
                <div className="flex items-center justify-between text-sm font-semibold text-amber-200">
                  <span className="inline-flex items-center gap-2">
                    <CowrieIcon className="w-4 h-4" />
                    <span>
                      Cowries Earned ({activeVenueSpec.shortName} ·{' '}
                      {hud.lastMatchReward.venueMultiplier}x)
                    </span>
                  </span>
                  <span className="font-mono-num">
                    +{hud.lastMatchReward.totalEarned + (doubleMatchClaimedAmount ?? 0)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#E5D3BE]/75 font-mono-num">
                  <span>Rounds +{hud.lastMatchReward.roundsCowries}</span>
                  <span aria-hidden="true">·</span>
                  <span>Bullseyes +{hud.lastMatchReward.bullseyeCowries}</span>
                  <span aria-hidden="true">·</span>
                  <span>Houses +{hud.lastMatchReward.housesCowries}</span>
                  <span aria-hidden="true">·</span>
                  <span>Bonus +{hud.lastMatchReward.winBonusCowries}</span>
                  {(hud.lastMatchReward.difficultyMultiplier ?? 1) > 1 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-300">
                        {getDifficultyLabel(hud.difficulty)} {hud.lastMatchReward.difficultyMultiplier}x
                      </span>
                    </>
                  )}
                  {(hud.lastMatchReward.modifierBonusMultiplier ?? 1) > 1 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-300">
                        {hud.lastMatchReward.activeModifierCount ?? 0} Mods{' '}
                        {hud.lastMatchReward.modifierBonusMultiplier}x
                      </span>
                    </>
                  )}
                </div>
                {countActiveModifiers(hud.challengeModifiers) > 0 && (
                  <div className="text-[11px] text-[#E5D3BE]/65 font-sans">
                    Active Rules: {getDifficultyLabel(hud.difficulty)} ·{' '}
                    {getActiveModifierSpecs(hud.challengeModifiers)
                      .map((m) => m.shortLabel)
                      .join(' · ')}
                  </div>
                )}

                {hud.lastMatchReward.totalEarned > 0 && currentMatchId && (
                  <div className="pt-1 border-t border-white/10 flex flex-col gap-1.5">
                    {isDoubleMatchClaimed ? (
                      <div className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-xs font-mono-num font-bold text-emerald-200">
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          2× Match Bonus Claimed (+
                          {doubleMatchClaimedAmount ?? hud.lastMatchReward.totalEarned} Cowries)
                        </span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={handleDoubleMatchCowries}
                        disabled={doubleMatchLoading}
                        className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-60 border border-amber-400/50 text-xs font-bold text-amber-200 transition-colors cursor-pointer disabled:cursor-wait"
                      >
                        <PlayCircle className="w-4 h-4 text-amber-300" aria-hidden="true" />
                        <span>
                          {doubleMatchLoading
                            ? 'Loading Sponsor Ad...'
                            : `Watch Ad for 2× Match Cowries (+${hud.lastMatchReward.totalEarned})`}
                        </span>
                      </button>
                    )}
                    {doubleMatchError && (
                      <p className="text-[11px] text-amber-200/90 text-center">{doubleMatchError}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {lastMatchMission && (
              <div className="bg-emerald-950/35 border border-emerald-400/45 rounded-2xl p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Target className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      Daily Mission Complete!
                    </div>
                    <div className="text-xs font-semibold text-[#FAF3E8] truncate">
                      {lastMatchMission.description}
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 font-mono-num text-xs font-bold text-amber-200 shrink-0">
                  <CowrieIcon className="w-3.5 h-3.5" />
                  <span>+{lastMatchMission.cowrieReward}</span>
                </span>
              </div>
            )}

            {lastMatchBadges.length > 0 && (
              <div className="bg-amber-500/12 border border-amber-400/45 rounded-2xl p-4 flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs font-semibold text-amber-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Badges Unlocked This Match</span>
                  </span>
                  <span className="font-mono-num">
                    +{lastMatchBadges.reduce((s, b) => s + b.cowrieReward, 0)} Cowries
                  </span>
                </div>
                <div className="flex flex-col gap-1.5">
                  {lastMatchBadges.map((badge) => (
                    <div
                      key={badge.id}
                      className="flex items-center justify-between gap-2 text-xs text-[#FAF3E8]"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <AchievementGlyph
                          icon={badge.icon}
                          className="w-3.5 h-3.5 text-amber-300 shrink-0"
                        />
                        <span className="font-semibold truncate">{badge.title}</span>
                      </span>
                      <span className="font-mono-num text-amber-200 shrink-0">
                        +{badge.cowrieReward}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={interstitialBusy}
                onClick={() =>
                  void runPostMatchTransition(() => {
                    compoundRef.current?.restartGame();
                  })
                }
                className={`flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl disabled:opacity-60 text-sm whitespace-nowrap ${UI_CONTROL.amberAction}`}
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>
                  {hud.mode === 'ONLINE_1V1'
                    ? hud.onlineRematchVotes?.[hud.onlineLocalSlot ?? 0]
                      ? 'Waiting Rematch (1/2)'
                      : 'Rematch'
                    : 'Play Again'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setStallOpen(true)}
                className={`inline-flex items-center justify-center gap-1.5 py-3 px-4 rounded-xl border-amber-400/35 text-amber-200 font-medium text-sm whitespace-nowrap ${UI_CONTROL.secondaryButton}`}
              >
                <ShoppingBag className="w-4 h-4" aria-hidden="true" />
                <span>Stall</span>
              </button>
              <button
                type="button"
                disabled={interstitialBusy}
                onClick={() =>
                  void runPostMatchTransition(() => {
                    setOnlineRoom(null);
                    setOnlineSlot(null);
                    compoundRef.current?.returnToTitle();
                  })
                }
                className={`py-3 px-4 rounded-xl disabled:opacity-60 font-medium text-sm whitespace-nowrap ${UI_CONTROL.secondaryButton}`}
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QUICK MATCH MODAL */}
      {quickMatchOpen && (
        <QuickMatchModal
          selectedRulesetId={selectedRulesetId}
          onSelectRulesetId={handleSelectRulesetId}
          selectedOrdinaryChances={selectedOrdinaryChances}
          onSelectOrdinaryChances={setSelectedOrdinaryChances}
          selectedMode={selectedMode}
          onSelectMode={setSelectedMode}
          selectedDifficulty={selectedDifficulty}
          onSelectDifficulty={setSelectedDifficulty}
          selectedModifiers={selectedModifiers}
          onToggleModifier={handleToggleModifier}
          onClearModifiers={handleClearModifiers}
          selectedCourtSize={selectedCourtSize}
          onSelectCourtSize={setSelectedCourtSize}
          selectedPlace={selectedPlace}
          onSelectPlace={handleSelectPlace}
          selectedPeriod={selectedPeriod}
          onSelectPeriod={setSelectedPeriod}
          selectedWeatherMode={selectedWeatherMode}
          onSelectWeatherMode={setSelectedWeatherMode}
          progression={progression}
          onStartMatch={handleStartQuickMatch}
          onClose={() => setQuickMatchOpen(false)}
        />
      )}

      {/* STORY / UGANDA TOUR MODAL */}
      {tourOpen && (
        <TourModal
          progression={progression}
          selectedVenue={selectedVenue}
          selectedCourtSize={selectedCourtSize}
          selectedDifficulty={selectedDifficulty}
          selectedModifiers={selectedModifiers}
          onSelectVenue={handleSelectVenue}
          onSelectCourtSize={setSelectedCourtSize}
          onSelectDifficulty={setSelectedDifficulty}
          onToggleModifier={handleToggleModifier}
          onClearModifiers={handleClearModifiers}
          onStartTourStop={handleStartTourStop}
          onClose={() => setTourOpen(false)}
        />
      )}

      {/* ACHIEVEMENTS MODAL */}
      {achievementsOpen && (
        <AchievementsModal
          progression={progression}
          onClose={() => setAchievementsOpen(false)}
        />
      )}

      {/* DAILY LOGIN STREAK MODAL */}
      {dailyStreakOpen && (
        <DailyStreakModal
          dailyStreak={progression.dailyStreak}
          justClaimed={justClaimedDaily}
          onClaimBonusChest={handleClaimBonusChest}
          bonusChestAvailable={bonusChestAvailable}
          bonusChestLoading={bonusChestLoading}
          bonusChestReward={bonusChestReward}
          bonusChestError={bonusChestError}
          onClose={() => {
            setDailyStreakOpen(false);
            setJustClaimedDaily(null);
            setBonusChestError(null);
          }}
        />
      )}

      {/* SETTINGS MODAL */}
      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onUpdateSettings={updateSettings}
          onResetDefaults={resetSettings}
          onClose={() => setSettingsOpen(false)}
          tiltSupported={tilt.supported}
          tiltStatus={tilt.status}
          onRequestTiltEnable={tilt.requestAndEnable}
          onCalibrateTilt={tilt.calibrate}
          canUpdateNow={isSafeToShowUpdatePrompt}
        />
      )}

      {/* COURTYARD CAMERA FRAMING MODAL */}
      <AdvancedToolsModal
        open={advancedToolsOpen}
        onClose={() => setAdvancedToolsOpen(false)}
        cameraPreset={matchCamera}
        onSelectCamera={(cam) => {
          setMatchCamera(cam);
          compoundRef.current?.setCameraPreset(cam);
        }}
        onInspectFullYard={() => {
          setTitlePeekMode(true);
        }}
        isVillageCompound={selectedPlace === 'kampala_compound'}
        traditionalPreviewMode={traditionalPreviewMode}
        onTraditionalPreviewModeChange={setTraditionalPreviewMode}
        onOpenTraditionalSandbox={
          selectedPlace === 'kampala_compound' ? openTraditionalSandbox : undefined
        }
      />

      {/* COURTYARD STALL MODAL (Docked live 3D side drawer on Lobby) */}
      {stallOpen && (
        <CourtyardStallModal
          progression={progression}
          docked={hud.screen === 'TITLE_MENU'}
          onClose={() => setStallOpen(false)}
          onOpenWardrobe={() => {
            setStallOpen(false);
            setCustomizerOpen(true);
          }}
          onBuyOrEquipStone={handleBuyOrEquipStone}
          onBuyOrEquipOutfit={handleBuyOrEquipOutfit}
          onBuyOrEquipStencil={handleBuyOrEquipStencil}
        />
      )}

      {/* CHARACTER CUSTOMIZER MODAL (Docked live 3D side drawer on Lobby) */}
      {customizerOpen && (
        <CharacterCustomizerModal
          progression={progression}
          docked={hud.screen === 'TITLE_MENU'}
          onUpdateAvatar={handleUpdateAvatar}
          onOpenStall={() => {
            setCustomizerOpen(false);
            setStallOpen(true);
          }}
          onClose={() => setCustomizerOpen(false)}
        />
      )}

      {/* ONLINE 1V1 LOBBY MODAL */}
      {onlineLobbyOpen && (
        <OnlineLobbyModal
          playerName={onlineName}
          onPlayerNameChange={setOnlineName}
          selectedCourtSize={selectedCourtSize}
          selectedVenue={selectedVenue}
          selectedPlace={selectedPlace}
          selectedDifficulty={selectedDifficulty}
          onSelectDifficulty={setSelectedDifficulty}
          selectedModifiers={selectedModifiers}
          onToggleModifier={handleToggleModifier}
          initialJoinCode={inviteJoinCode}
          activeRoom={onlineRoom}
          yourSlot={onlineSlot}
          wsConnected={wsConnected}
          errorMessage={onlineError}
          onCreateRoom={handleCreateOnlineRoom}
          onJoinRoom={handleJoinOnlineRoom}
          onLeaveRoom={handleLeaveOnlineRoom}
          onClose={() => {
            if (onlineRoom?.status === 'WAITING') {
              handleLeaveOnlineRoom();
            }
            setOnlineLobbyOpen(false);
          }}
        />
      )}

      {/* ACHIEVEMENT UNLOCK TOASTS */}
      <AchievementToast items={toastAchievements} />

      {/* COOKIE & AD PERSONALIZATION CONSENT BANNER */}
      {hud.screen === 'TITLE_MENU' &&
        settings.adPersonalizationConsent === 'unset' &&
        !settingsOpen &&
        !stallOpen &&
        !customizerOpen &&
        !quickMatchOpen &&
        !tourOpen &&
        !achievementsOpen &&
        !dailyStreakOpen &&
        !onlineLobbyOpen && (
          <ConsentBanner
            onSelectConsent={(consent) =>
              updateSettings({ adPersonalizationConsent: consent })
            }
          />
        )}

      {/* DEVELOPMENT AD SIMULATOR OVERLAY */}
      <AdSimulatorModal />

      {/* OFFLINE CACHE CONNECTIVITY INDICATOR */}
      <OfflineIndicator />

      {/* PRODUCTION UPDATE NOTIFICATION (QUEUED DURING ACTIVE GAMEPLAY / ONLINE SESSIONS) */}
      <UpdateNotification canShowPrompt={isSafeToShowUpdatePrompt} placement="game" />

      {/* OPT-IN DEVELOPER PERFORMANCE DIAGNOSTICS (PF-01B; disabled unless ?perf=1 or localStorage.sonko_perf_overlay=1) */}
      <PerfDiagnosticsPanel />
    </main>
  );
}
