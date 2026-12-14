import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  Globe,
  KeyRound,
  Laugh,
  MessageCircle,
  Palette,
  Play,
  ShoppingBag,
  Sparkles,
  Swords,
  User,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ACHIEVEMENT_CATALOG } from '../../game/achievements';
import { getCourtSizeLabel, getDifficultyLabel, getPlayModeLabel } from '../../game/matchLabels';
import {
  COURT_VENUES,
  getOutfitSpec,
  getPlaceSpec,
  getStencilSpec,
  getStoneSpec,
  ProgressionData,
  resolveEarnedTitle,
  WorldPlaceId,
} from '../../game/progression';
import { CourtSize, Difficulty, HairStyle, PlayMode } from '../../game/types';
import { ActiveSpeechBubble, sonkoVoice } from '../../game/voiceEngine';
import { CHARACTER_SLOTS, ChildStyle } from '../../scene3d/characters';
import { CharacterEmotion } from '../../scene3d/glbAppearance';
import { CowrieIcon, UI_BORDER, UI_CONTROL, UI_TEXT } from '../ui';

export type SocialSubView = 'MY_IDENTITY' | 'PLAY_TOGETHER' | 'COURTYARD_LIFE';

export type CompanionReactionId = 'greet' | 'cheer' | 'laugh' | 'banter';

interface SocialExperienceViewProps {
  subView: SocialSubView;
  onSubViewChange: (view: SocialSubView) => void;
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  progression: ProgressionData;
  selectedPlace: WorldPlaceId;
  selectedCourtSize: CourtSize;
  selectedDifficulty: Difficulty;
  isOnline: boolean;
  wsConnected: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onOpenWardrobe: () => void;
  onOpenStall: () => void;
  onOpenOnlineLobby: () => void;
  onJoinOnlineInvite: (code: string) => void;
  onStartQuickMode: (mode: PlayMode) => void;
  onGoToPlay: () => void;
  onCompanionInteract: (
    slot: ChildStyle,
    reaction: CompanionReactionId
  ) => void;
}

const HAIR_LABELS: Record<HairStyle, string> = {
  braids: 'Braids',
  afro: 'Afro',
  bun: 'Top Bun',
  fade: 'Fade',
};

const COMPANION_ROLE_LABELS: Record<ChildStyle, string> = {
  kato: 'Player 1 Courtyard Lead · Wears Your Kitenge Loadout',
  namukasa: 'Courtyard Companion · Rival Cast Member',
  auma: 'Courtyard Companion · Team Cast Member',
  ssemakula: 'Courtyard Companion · Team Cast Member',
};

const REACTION_BUTTONS: Array<{
  id: CompanionReactionId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'greet', label: 'Greet', Icon: MessageCircle },
  { id: 'cheer', label: 'Cheer', Icon: Sparkles },
  { id: 'laugh', label: 'Laugh', Icon: Laugh },
  { id: 'banter', label: 'Banter', Icon: Users },
];

export function SocialExperienceView({
  subView,
  onSubViewChange,
  playerName,
  onPlayerNameChange,
  progression,
  selectedPlace,
  selectedCourtSize,
  selectedDifficulty,
  isOnline,
  wsConnected,
  muted,
  onToggleMute,
  onOpenWardrobe,
  onOpenStall,
  onOpenOnlineLobby,
  onJoinOnlineInvite,
  onStartQuickMode,
  onGoToPlay,
  onCompanionInteract,
}: SocialExperienceViewProps) {
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(playerName);
  const [nameSavedNotice, setNameSavedNotice] = useState(false);
  const [roomCodeDraft, setRoomCodeDraft] = useState('');
  const [selectedCompanion, setSelectedCompanion] = useState<ChildStyle>('kato');
  const [activeBubbles, setActiveBubbles] = useState<ActiveSpeechBubble[]>([]);
  const [lastCompanionLine, setLastCompanionLine] = useState<{
    character: ChildStyle;
    text: string;
  } | null>(null);

  useEffect(() => {
    setNameDraft(playerName);
  }, [playerName]);

  useEffect(() => {
    const syncSpeech = () => {
      const now = performance.now();
      const bubbles = CHARACTER_SLOTS.map((c) => sonkoVoice.getActiveSpeech(c.id, now)).filter(
        (b): b is ActiveSpeechBubble => b !== null
      );
      setActiveBubbles(bubbles);
      if (bubbles.length > 0) {
        const latest = bubbles.reduce((a, b) => (b.startedAt >= a.startedAt ? b : a));
        setLastCompanionLine({
          character: latest.character,
          text: latest.text,
        });
      }
    };
    syncSpeech();
    return sonkoVoice.subscribeSpeech(syncSpeech);
  }, []);

  const activePlaceSpec = getPlaceSpec(selectedPlace);
  const stoneSpec = getStoneSpec(progression.equippedStone);
  const outfitSpec = getOutfitSpec(progression.equippedOutfit);
  const stencilSpec = getStencilSpec(progression.equippedStencil);
  const earnedTitle = useMemo(() => resolveEarnedTitle(progression), [progression]);
  const unlockedCount = useMemo(
    () =>
      ACHIEVEMENT_CATALOG.filter((a) => Boolean(progression.unlockedAchievements?.[a.id])).length,
    [progression.unlockedAchievements]
  );
  const venuesConquered = useMemo(
    () => COURT_VENUES.filter((v) => (progression.tourWins[v.id] ?? 0) > 0).length,
    [progression.tourWins]
  );

  const activeCompanionSpec = useMemo(
    () => CHARACTER_SLOTS.find((c) => c.id === selectedCompanion) ?? CHARACTER_SLOTS[0],
    [selectedCompanion]
  );

  const selectedBubble =
    activeBubbles.find((b) => b.character === selectedCompanion) ??
    (lastCompanionLine?.character === selectedCompanion ? lastCompanionLine : null);

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameDraft.trim().slice(0, 24) || 'Courtyard Player';
    setNameDraft(cleaned);
    onPlayerNameChange(cleaned);
    setEditingName(false);
    setNameSavedNotice(true);
    window.setTimeout(() => setNameSavedNotice(false), 1800);
  };

  const handleTriggerReaction = (reaction: CompanionReactionId) => {
    onCompanionInteract(selectedCompanion, reaction);
  };

  return (
    <div className="relative flex-1 flex flex-col justify-between overflow-hidden pointer-events-none">
      {/* Subtle Feathered Edge Scrims — Keeps live 3D character & courtyard clear */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-32 -z-10"
        style={{
          background:
            'linear-gradient(180deg, rgba(16,25,21,0.78) 0%, rgba(16,25,21,0.32) 60%, rgba(16,25,21,0) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 h-[52vh] -z-10"
        style={{
          background:
            'linear-gradient(0deg, rgba(13,21,17,0.92) 0%, rgba(18,29,24,0.58) 55%, rgba(18,29,24,0) 100%)',
        }}
      />

      {/* TOP SOCIAL HORIZONTAL NAVIGATION RAIL */}
      <div className="pointer-events-auto px-4 sm:px-8 lg:px-12 pt-2 sm:pt-3 [@media(max-height:540px)]:pt-1 flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="Social Sections"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#121D18]/90 border border-[#F5ECDD]/14 shadow-lg"
        >
          {(
            [
              { id: 'MY_IDENTITY', label: 'My Identity', Icon: User },
              { id: 'PLAY_TOGETHER', label: 'Play Together', Icon: Users },
              { id: 'COURTYARD_LIFE', label: 'Courtyard Life', Icon: Sparkles },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = subView === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSubViewChange(id)}
                className={`min-h-[36px] [@media(max-height:540px)]:min-h-[32px] px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-display font-bold tracking-wide inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${UI_CONTROL.focusRing} ${
                  active
                    ? 'bg-[#EFB342] text-[#18251F] shadow-sm'
                    : 'text-[#F5ECDD]/80 hover:text-[#F5ECDD] hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs text-[#F5ECDD]/88 text-shadow-world">
          <span className="font-semibold text-[#EFB342]">Social · Connect</span>
          <span aria-hidden="true" className="text-[#F5ECDD]/35">
            ·
          </span>
          <span className="text-[#A7C29B]">{activePlaceSpec.shortName}</span>
        </div>
      </div>

      {/* MAIN CONTENT STAGE */}
      <div className="flex-1 flex flex-col justify-end pb-2 [@media(max-height:540px)]:pb-1 min-h-0 overflow-y-auto">
        {/* 1. MY IDENTITY — CHARACTER-FIRST PROFILE & LOADOUT */}
        {subView === 'MY_IDENTITY' && (
          <section
            aria-label="My Courtyard Identity"
            className="px-4 sm:px-8 lg:px-12 flex items-end justify-start min-h-0"
          >
            <div className="pointer-events-auto w-full max-w-[440px] rounded-2xl bg-[#121D18]/86 backdrop-blur-md border border-[#F5ECDD]/14 p-4 sm:p-5 [@media(max-height:540px)]:p-3 shadow-2xl flex flex-col gap-3.5 [@media(max-height:540px)]:gap-2.5">
              {/* Name & Title Header */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className={UI_TEXT.eyebrowCompact}>Player Identity · Player 1</span>
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#EFB342]">
                    <CowrieIcon className="w-3.5 h-3.5" />
                    <span className={UI_TEXT.monoNum}>{progression.cowries.toLocaleString()}</span>
                  </div>
                </div>

                {editingName ? (
                  <form onSubmit={handleSaveName} className="flex items-center gap-2 mt-0.5">
                    <input
                      type="text"
                      maxLength={24}
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      aria-label="Player display name"
                      autoFocus
                      className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-black/50 border border-[#EFB342]/60 text-sm font-semibold text-[#F5ECDD] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className={`px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1 whitespace-nowrap ${UI_CONTROL.amberAction}`}
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Save</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNameDraft(playerName);
                        setEditingName(false);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap ${UI_CONTROL.secondaryButton}`}
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display font-extrabold text-xl sm:text-2xl [@media(max-height:540px)]:text-lg text-[#F5ECDD] tracking-tight truncate">
                      {playerName}
                    </h2>
                    <div className="flex items-center gap-2 shrink-0">
                      {nameSavedNotice && (
                        <span className="text-[11px] font-semibold text-[#A7C29B]">Saved</span>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingName(true)}
                        className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${UI_CONTROL.secondaryAction}`}
                      >
                        <Edit3 className="w-3 h-3 text-[#EFB342]" aria-hidden="true" />
                        <span>Edit Name</span>
                      </button>
                    </div>
                  </div>
                )}

                <p className={`text-xs text-[#F5ECDD]/80 ${UI_TEXT.monoNum}`}>
                  <span className="font-semibold text-[#EFB342]">{earnedTitle}</span>
                  <span aria-hidden="true" className="mx-1.5 text-[#F5ECDD]/35">
                    ·
                  </span>
                  <span>{progression.stats.matchesWon} Wins</span>
                  <span aria-hidden="true" className="mx-1.5 text-[#F5ECDD]/35">
                    ·
                  </span>
                  <span>
                    {unlockedCount}/{ACHIEVEMENT_CATALOG.length} Honors
                  </span>
                  <span aria-hidden="true" className="mx-1.5 text-[#F5ECDD]/35">
                    ·
                  </span>
                  <span>{venuesConquered}/4 Tour Stamps</span>
                </p>
              </div>

              {/* Equipped Loadout Grid (Stone · Outfit · Stencil) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2.5 border-t border-[#F5ECDD]/10">
                <div className="rounded-xl bg-black/35 border border-[#F5ECDD]/10 px-3 py-2 flex items-center sm:flex-col sm:items-start gap-2.5 sm:gap-1">
                  <span
                    className="w-5 h-5 rounded-full border border-white/25 shrink-0"
                    style={{
                      background: `radial-gradient(circle at 35% 35%, ${stoneSpec.coreColor}, ${stoneSpec.midColor})`,
                    }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#F5ECDD]/60">
                      Stone
                    </div>
                    <div className="text-xs font-semibold text-[#F5ECDD] truncate">
                      {stoneSpec.name}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-black/35 border border-[#F5ECDD]/10 px-3 py-2 flex items-center sm:flex-col sm:items-start gap-2.5 sm:gap-1">
                  <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
                    <span
                      className="w-4 h-4 rounded-sm border border-white/25"
                      style={{ backgroundColor: progression.avatar.primaryColor }}
                    />
                    <span
                      className="w-4 h-4 rounded-sm border border-white/25"
                      style={{ backgroundColor: progression.avatar.accentColor }}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#F5ECDD]/60">
                      Outfit · {HAIR_LABELS[progression.avatar.hairStyle]}
                    </div>
                    <div className="text-xs font-semibold text-[#F5ECDD] truncate">
                      {outfitSpec.name}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-black/35 border border-[#F5ECDD]/10 px-3 py-2 flex items-center sm:flex-col sm:items-start gap-2.5 sm:gap-1">
                  <Sparkles className="w-4 h-4 text-[#EFB342] shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#F5ECDD]/60">
                      House Stencil
                    </div>
                    <div className="text-xs font-semibold text-[#F5ECDD] truncate">
                      {stencilSpec.name}
                    </div>
                  </div>
                </div>
              </div>

              {/* Direct Player Customization Actions */}
              <div className="flex flex-wrap items-center gap-2 [@media(max-height:540px)]:hidden">
                <button
                  type="button"
                  onClick={onOpenWardrobe}
                  className={`flex-1 min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${UI_CONTROL.primaryCta}`}
                >
                  <Palette className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Customize Appearance</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenStall}
                  className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${UI_CONTROL.secondaryAction}`}
                >
                  <ShoppingBag className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                  <span>Courtyard Stall</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* 2. PLAY TOGETHER — ONLINE INVITES & SAME-DEVICE MULTIPLAYER */}
        {subView === 'PLAY_TOGETHER' && (
          <section
            aria-label="Play Together"
            className="px-4 sm:px-8 lg:px-12 flex flex-col gap-3 min-h-0"
          >
            <div className="max-w-3xl">
              <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#EFB342] text-shadow-world">
                Play Together · Shared Courtyard
              </p>
              <h2 className="mt-0.5 font-display font-extrabold text-xl sm:text-2xl [@media(max-height:540px)]:text-lg text-[#F5ECDD] tracking-tight text-shadow-world">
                Challenge Friends Online or Pass &amp; Play
              </h2>
            </div>

            <div className="pointer-events-auto grid grid-cols-1 lg:grid-cols-12 gap-3 [@media(max-height:540px)]:gap-2">
              {/* Online 1v1 Courtyard Room Entry */}
              <div className="lg:col-span-7 rounded-2xl bg-[#121D18]/88 backdrop-blur-md border border-[#F5ECDD]/14 p-4 sm:p-5 [@media(max-height:540px)]:p-3 shadow-2xl flex flex-col justify-between gap-3">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-display font-bold text-[#F5ECDD]">
                      <Globe className="w-4 h-4 text-[#EFB342]" aria-hidden="true" />
                      <span>Online 1v1 Courtyard Rooms</span>
                    </span>
                    <span
                      className={`text-[11px] font-semibold ${
                        isOnline ? 'text-[#A7C29B]' : 'text-[#B96D47]'
                      }`}
                    >
                      {isOnline
                        ? wsConnected
                          ? 'Live Server Connected'
                          : 'Online Ready'
                        : 'Offline'}
                    </span>
                  </div>
                  <p className="text-xs text-[#F5ECDD]/78 leading-snug">
                    Host a public quick match or share a private room code and invite link. Your equipped Kitenge, stone, and House stencil sync live.
                  </p>
                </div>

                {/* Join by Invite Code */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const cleaned = roomCodeDraft.trim().toUpperCase();
                    if (cleaned.length >= 4) {
                      onJoinOnlineInvite(cleaned);
                    } else {
                      onOpenOnlineLobby();
                    }
                  }}
                  className="flex flex-wrap sm:flex-nowrap items-center gap-2"
                >
                  <div className="relative flex-1 min-w-[160px]">
                    <KeyRound
                      className="w-3.5 h-3.5 text-[#EFB342]/75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      maxLength={8}
                      placeholder="Enter Room Code"
                      value={roomCodeDraft}
                      onChange={(e) => setRoomCodeDraft(e.target.value.toUpperCase())}
                      aria-label="Online room invite code"
                      className={`w-full pl-8 pr-3 py-2 rounded-xl bg-black/45 border border-[#F5ECDD]/14 text-xs ${UI_TEXT.monoNum} uppercase tracking-wider text-[#F5ECDD] placeholder:text-[#F5ECDD]/40 focus:outline-none focus:border-[#EFB342]`}
                    />
                  </div>
                  <button
                    type="submit"
                    className={`min-h-[36px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap ${UI_CONTROL.secondaryAction}`}
                  >
                    {roomCodeDraft.trim().length >= 4 ? 'Join Code' : 'Browse / Host'}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenOnlineLobby}
                    className={`min-h-[36px] px-4 py-2 rounded-xl text-xs whitespace-nowrap inline-flex items-center gap-1.5 ${UI_CONTROL.primaryCta}`}
                  >
                    <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open 1v1 Lobby</span>
                  </button>
                </form>

                <p className="text-[11px] text-[#F5ECDD]/60">
                  Match settings: {activePlaceSpec.shortName} · {getCourtSizeLabel(selectedCourtSize)} ·{' '}
                  {getDifficultyLabel(selectedDifficulty)}. Friend lists and lobby chat are not enabled in this version.
                </p>
              </div>

              {/* Same-Device Local Multiplayer */}
              <div className="lg:col-span-5 rounded-2xl bg-[#121D18]/88 backdrop-blur-md border border-[#F5ECDD]/14 p-4 sm:p-5 [@media(max-height:540px)]:p-3 shadow-2xl flex flex-col justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-display font-bold text-[#F5ECDD]">
                    <Users className="w-4 h-4 text-[#EFB342]" aria-hidden="true" />
                    <span>Same-Device Courtyard Play</span>
                  </span>
                  <p className="mt-1 text-xs text-[#F5ECDD]/78 leading-snug">
                    Share one screen on the compound in head-to-head turns or 2v2 team play.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => onStartQuickMode('TWO_PLAYER')}
                    className={`w-full px-3.5 py-2.5 rounded-xl text-left flex items-center justify-between gap-2 ${UI_CONTROL.secondaryAction}`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-display font-bold text-[#F5ECDD] truncate">
                        {getPlayModeLabel('TWO_PLAYER', 'full')}
                      </div>
                      <div className="text-[11px] text-[#F5ECDD]/68 truncate">
                        Pass-and-play duel on one device
                      </div>
                    </div>
                    <Play className="w-3.5 h-3.5 text-[#EFB342] fill-current shrink-0" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onStartQuickMode('TEAM_2V2')}
                    className={`w-full px-3.5 py-2.5 rounded-xl text-left flex items-center justify-between gap-2 ${UI_CONTROL.secondaryAction}`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-display font-bold text-[#F5ECDD] truncate">
                        {getPlayModeLabel('TEAM_2V2', 'full')}
                      </div>
                      <div className="text-[11px] text-[#F5ECDD]/68 truncate">
                        Cranes vs Waves shared Houses
                      </div>
                    </div>
                    <Play className="w-3.5 h-3.5 text-[#EFB342] fill-current shrink-0" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* 3. COURTYARD LIFE — LIVE 3D COMPANION INTERACTIONS */}
        {subView === 'COURTYARD_LIFE' && (
          <section
            aria-label="Courtyard Life Companions"
            className="px-4 sm:px-8 lg:px-12 flex flex-col gap-2.5 [@media(max-height:540px)]:gap-1.5 min-h-0"
          >
            {/* Live Companion Speech Banner (always legible even when 3D bubbles or audio are off) */}
            {selectedBubble && (
              <div className="pointer-events-auto max-w-xl rounded-xl bg-[#121D18]/90 backdrop-blur-md border border-[#EFB342]/45 px-4 py-2.5 shadow-xl">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#EFB342]">
                  {activeCompanionSpec.name}
                </div>
                <p className="mt-0.5 text-xs sm:text-sm font-medium text-[#F5ECDD] leading-snug">
                  &ldquo;{selectedBubble.text}&rdquo;
                </p>
              </div>
            )}

            {/* Cast Selector + Companion Interaction Deck */}
            <div className="pointer-events-auto w-full rounded-2xl bg-[#121D18]/86 backdrop-blur-md border border-[#F5ECDD]/14 p-3.5 sm:p-4 [@media(max-height:540px)]:p-2.5 shadow-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              {/* Cast Selector */}
              <div className="flex flex-col gap-2 min-w-0">
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                  {CHARACTER_SLOTS.map((slot) => {
                    const active = slot.id === selectedCompanion;
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedCompanion(slot.id)}
                        className={`min-h-[34px] px-3 py-1.5 rounded-lg border text-xs font-display font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${UI_CONTROL.focusRing} ${
                          active
                            ? 'bg-[#EFB342] border-[#EFB342] text-[#18251F]'
                            : 'bg-white/[0.05] border-[#F5ECDD]/12 text-[#F5ECDD]/85 hover:bg-white/[0.1]'
                        }`}
                      >
                        {slot.name}
                      </button>
                    );
                  })}
                </div>
                <div className="text-xs text-[#F5ECDD]/78 truncate">
                  <span className="font-semibold text-[#F5ECDD]">{activeCompanionSpec.name}</span>
                  <span aria-hidden="true" className="mx-1.5 text-[#F5ECDD]/35">
                    ·
                  </span>
                  <span>{COMPANION_ROLE_LABELS[activeCompanionSpec.id]}</span>
                </div>
              </div>

              {/* Player-Facing Social Interactions */}
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {REACTION_BUTTONS.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleTriggerReaction(id)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${UI_CONTROL.secondaryAction}`}
                  >
                    <Icon className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}
      </div>

      {/* CONTEXTUAL SOCIAL BOTTOM ACTION BAR */}
      <div className="pointer-events-auto px-4 sm:px-8 lg:px-12 pb-[max(4.4rem,calc(env(safe-area-inset-bottom)+3.8rem))] md:pb-4 [@media(max-height:540px)]:pb-[max(3.6rem,env(safe-area-inset-bottom))] md:[@media(max-height:540px)]:pb-2">
        <div className="rounded-2xl bg-[#121D18]/94 border border-[#F5ECDD]/14 px-3.5 sm:px-5 py-2.5 [@media(max-height:540px)]:py-2 flex items-center justify-between gap-3 shadow-2xl">
          {/* Left Context Summary */}
          <div className="min-w-0 flex items-center gap-3">
            <div className="hidden sm:flex w-9 h-9 [@media(max-height:540px)]:w-8 [@media(max-height:540px)]:h-8 rounded-xl bg-[#EFB342]/15 border border-[#EFB342]/35 items-center justify-center text-[#EFB342] shrink-0">
              {subView === 'MY_IDENTITY' ? (
                <User className="w-4 h-4" aria-hidden="true" />
              ) : subView === 'PLAY_TOGETHER' ? (
                <Users className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              {subView === 'MY_IDENTITY' ? (
                <>
                  <div className="flex items-center gap-1.5 text-xs sm:text-sm font-display font-bold text-[#F5ECDD] truncate">
                    <span className="truncate">{playerName}</span>
                    <span aria-hidden="true" className="text-[#F5ECDD]/30">
                      ·
                    </span>
                    <span className="text-[#EFB342] truncate">{earnedTitle}</span>
                  </div>
                  <div className={`text-[11px] text-[#F5ECDD]/78 truncate ${UI_TEXT.monoNum}`}>
                    {stoneSpec.name} · {outfitSpec.name} · {stencilSpec.name}
                  </div>
                </>
              ) : subView === 'PLAY_TOGETHER' ? (
                <>
                  <div className="flex items-center gap-1.5 text-xs sm:text-sm font-display font-bold text-[#F5ECDD] truncate">
                    <span className="truncate">Play Together</span>
                    <span aria-hidden="true" className="text-[#F5ECDD]/30">
                      ·
                    </span>
                    <span className="text-[#EFB342] truncate">{activePlaceSpec.shortName}</span>
                  </div>
                  <div className="text-[11px] text-[#F5ECDD]/78 truncate">
                    {getCourtSizeLabel(selectedCourtSize)} · {getDifficultyLabel(selectedDifficulty)} ·{' '}
                    {isOnline ? 'Online 1v1 Ready' : 'Local Play Ready'}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-1.5 text-xs sm:text-sm font-display font-bold text-[#F5ECDD] truncate">
                    <span className="truncate">Courtyard Life</span>
                    <span aria-hidden="true" className="text-[#F5ECDD]/30">
                      ·
                    </span>
                    <span className="text-[#EFB342] truncate">{activeCompanionSpec.name}</span>
                  </div>
                  <div className="text-[11px] text-[#F5ECDD]/78 truncate">
                    4 Courtyard Companions · {muted ? 'Voice Muted' : 'Voice Ready'} · Match rivals Amina &amp; Mugisha join in Play
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Right Contextual Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {subView === 'MY_IDENTITY' && (
              <>
                <button
                  type="button"
                  onClick={onOpenStall}
                  className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-3 sm:px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${UI_CONTROL.secondaryAction}`}
                >
                  <ShoppingBag className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                  <span className="hidden sm:inline">Courtyard Stall</span>
                  <span className="sm:hidden">Stall</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenWardrobe}
                  className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-4 sm:px-5 rounded-xl text-xs sm:text-sm whitespace-nowrap inline-flex items-center gap-2 ${UI_CONTROL.primaryPlay}`}
                >
                  <Palette className="w-4 h-4" aria-hidden="true" />
                  <span>Customize Appearance</span>
                </button>
              </>
            )}

            {subView === 'PLAY_TOGETHER' && (
              <>
                <button
                  type="button"
                  onClick={onGoToPlay}
                  className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-3 sm:px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${UI_CONTROL.secondaryAction}`}
                >
                  <Swords className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                  <span className="hidden sm:inline">Configure Match</span>
                  <span className="sm:hidden">Play</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenOnlineLobby}
                  className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-4 sm:px-6 rounded-xl text-xs sm:text-sm whitespace-nowrap inline-flex items-center gap-2 ${UI_CONTROL.primaryPlay}`}
                >
                  <Globe className="w-4 h-4" aria-hidden="true" />
                  <span>Online 1v1 Lobby</span>
                </button>
              </>
            )}

            {subView === 'COURTYARD_LIFE' && (
              <>
                <button
                  type="button"
                  onClick={onToggleMute}
                  className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-3 sm:px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${UI_CONTROL.secondaryAction}`}
                >
                  {muted ? (
                    <VolumeX className="w-3.5 h-3.5 text-[#B96D47]" aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[#A7C29B]" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">{muted ? 'Unmute Voice' : 'Voice On'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleTriggerReaction('greet')}
                  className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-3.5 sm:px-5 rounded-xl text-xs sm:text-sm whitespace-nowrap inline-flex items-center gap-1.5 ${UI_CONTROL.secondaryAction} border ${UI_BORDER.activeSoft}`}
                >
                  <MessageCircle className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                  <span>Greet {activeCompanionSpec.name}</span>
                </button>
                <button
                  type="button"
                  onClick={onGoToPlay}
                  className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-4 sm:px-5 rounded-xl text-xs sm:text-sm whitespace-nowrap inline-flex items-center gap-2 ${UI_CONTROL.primaryPlay}`}
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span className="hidden sm:inline">Play Match</span>
                  <span className="sm:hidden">Play</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function triggerCompanionSocialReaction(
  slot: ChildStyle,
  reaction: CompanionReactionId
): {
  emotion: CharacterEmotion;
  emoteMode?: 'EMOTE_LAUGH' | 'EMOTE_ANNOYED' | 'SIDELINE_CHEER';
} {
  switch (reaction) {
    case 'cheer':
      sonkoVoice.speakEvent(slot, 'CHEER', 'cheer', {
        priority: 'high',
        speechState: 'cheering',
      });
      return { emotion: 'cheer', emoteMode: 'SIDELINE_CHEER' };
    case 'laugh':
      sonkoVoice.speakEvent(slot, 'LAUGH', 'laugh', {
        priority: 'high',
        speechState: 'laughing',
      });
      return { emotion: 'laugh', emoteMode: 'EMOTE_LAUGH' };
    case 'banter':
      sonkoVoice.speakEvent(slot, 'IDLE_BANTER', 'happy', {
        priority: 'high',
        speechState: 'banter',
      });
      return { emotion: 'happy' };
    case 'greet':
    default:
      sonkoVoice.speakEvent(slot, 'INTRO', 'happy', {
        priority: 'high',
        speechState: 'banter',
      });
      return { emotion: 'happy' };
  }
}
