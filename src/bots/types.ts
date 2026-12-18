// Bot 시스템의 모양입니다(서버의 shared/roster.mjs와 같은 것).
export type Look = { shape: string; color: string; eyes: string; style?: 'flat'; auto?: true; image?: number };
export type CustomBot = { id: string; name: string; title?: string; purpose: string; look: Look; createdAt: number };
export type Channel = { id: string; name: string; members: string[]; createdAt: number };
export type Folder = { id: string; name: string; closed?: boolean };
export type Thread = { id: string; bot: string; createdAt: number; name?: string };
export type Pref = { pin?: boolean; mute?: boolean; alert?: boolean; hide?: boolean; unread?: boolean; folder?: string; look?: Look };
export type Skill = { id: string; name: string; when: string; body: string };
export type ToolGroup = 'search' | 'compute' | 'team' | 'action' | 'files' | 'memory' | 'analysis';
export type BotConfig = { instructions?: string; backup?: 'ask'; tint?: string; skills?: string[]; areas?: string[]; projects?: string[]; off?: ToolGroup[]; mode?: 'ask' | 'read'; length?: 'short' | 'long'; turns?: 3 | 8 };
export type Roster = { bots: CustomBot[]; channels: Channel[]; folders: Folder[]; threads: Thread[]; prefs: Record<string, Pref>; skills: Skill[]; config: Record<string, BotConfig> };
export type Published = { id: string; bot: string; byName: string; at: number; name: string; title?: string; purpose: string; instructions?: string; look: Look; mine: boolean };
export type Memory = { id: string; text: string; at: number; by: 'user' | 'bot' };
export type BotFile = { id: string; name: string; size: number; at: number };
export type Routine = { id: string; bot: string; name: string; prompt: string; time: string; days: number[]; tz: string; on: boolean; nextAt?: number; lastAt?: number; lastNote?: string };
export type DayUse = { day: string; n: number; in: number; out: number; act: number };
export type BotData = { memory: Memory[]; files: BotFile[]; routines: Routine[]; usage: DayUse[]; published: boolean };
export type BotsView = { roster: Roster; published: Published[]; routineAt: number | null };
// 본문의 Bot 화면에서 지금 보는 곳
export type BotPage = { page: 'list' } | { page: 'new' } | { page: 'edit'; id: string; panel?: string };
