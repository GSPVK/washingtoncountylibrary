import type { TinselSide } from './tinselPhysics';

export const TINSEL_DROPPED_EVENT = 'wcpl:tinsel-dropped';
export const TINSEL_PICKED_UP_EVENT = 'wcpl:tinsel-picked-up';
export const TINSEL_CLEANED_EVENT = 'wcpl:tinsel-cleaned';
export const TINSEL_RESTORE_EVENT = 'wcpl:tinsel-restore';
export const TINSEL_STATE_EVENT = 'wcpl:tinsel-state';

export type TinselDropKind = 'piece' | 'strip' | 'removed';

export interface TinselDroppedDetail {
  id: string;
  side: TinselSide;
  x: number; // viewport X where the dropped piece landed
  y: number; // viewport Y where the dropped piece landed
  kind?: TinselDropKind;
  handedOffFrom?: TinselSide;
  surface?: 'floor' | 'ledge';
}

export interface TinselPickedUpDetail {
  id: string;
  side: TinselSide;
  x: number;
  y: number;
}

export interface TinselCleanedDetail {
  id: string;
  side: TinselSide;
}

export interface TinselStateDetail {
  damaged: boolean;
}

export function emitTinselDropped(detail: TinselDroppedDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<TinselDroppedDetail>(TINSEL_DROPPED_EVENT, { detail }));
}

export function emitTinselPickedUp(detail: TinselPickedUpDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<TinselPickedUpDetail>(TINSEL_PICKED_UP_EVENT, { detail }));
}

export function emitTinselCleaned(detail: TinselCleanedDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<TinselCleanedDetail>(TINSEL_CLEANED_EVENT, { detail }));
}

export function emitTinselRestore(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(TINSEL_RESTORE_EVENT));
}

export interface TinselMotionPoint {
  x: number;
  y: number;
  vx: number;
  vy: number;
  duster?: boolean;
}

let activeTinselMotionPoints: TinselMotionPoint[] = [];

export function setTinselMotionPoints(points: TinselMotionPoint[]): void {
  activeTinselMotionPoints = points;
}

export function getTinselMotionPoints(): readonly TinselMotionPoint[] {
  return activeTinselMotionPoints;
}

export const TINSEL_SHELF_SNOW_CLEAR_EVENT = 'wcpl:tinsel-shelf-snow-clear';

export interface TinselShelfSnowClearDetail {
  ledgeId: string;
}

export function emitTinselShelfSnowClear(detail: TinselShelfSnowClearDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<TinselShelfSnowClearDetail>(TINSEL_SHELF_SNOW_CLEAR_EVENT, { detail })
  );
}

let coveredLedgeIds: ReadonlySet<string> = new Set();

export function setTinselCoveredLedgeIds(ids: ReadonlySet<string>): void {
  coveredLedgeIds = new Set(ids);
}

export function getTinselCoveredLedgeIds(): ReadonlySet<string> {
  return coveredLedgeIds;
}

export function emitTinselState(detail: TinselStateDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<TinselStateDetail>(TINSEL_STATE_EVENT, { detail }));
}
