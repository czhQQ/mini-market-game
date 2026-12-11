import { hotFoodCookMs } from '../../data/hotFood';
import type { GameState, HotFoodDish } from '../../types';

export function kitchenCookingProgress(
  state: GameState,
  dish: HotFoodDish,
  actor: 'chef' | 'player',
): number | null {
  const job = actor === 'chef' ? state.hotFood.chefs[dish].job : state.hotFood.manualJob;
  if (job?.dish !== dish || job.remainingMs <= 0) return null;
  return Math.min(1, Math.max(0, 1 - job.remainingMs / hotFoodCookMs(state, dish)));
}

function ease(progress: number, from: number, through: number): number {
  const fraction = Math.max(0, Math.min(1, (progress - from) / (through - from)));
  return fraction * fraction * (3 - 2 * fraction);
}

export const cornFlipAmount = (progress: number): number => ease(progress, 0.43, 0.61);

export function honeyBrushTip(progress: number): readonly [number, number, number] | null {
  if (progress < 0.04 || progress >= 0.408) return null;
  const towardCorn = ease(progress, 0.11, 0.205) - ease(progress, 0.34, 0.408);
  const stroke = ease(progress, 0.205, 0.265) - ease(progress, 0.28, 0.34);
  const dip = ease(progress, 0.04, 0.08) - ease(progress, 0.091, 0.13);
  const rise = Math.sin(Math.PI * towardCorn) * 0.07;
  return [
    0.34 - towardCorn * 0.385 - stroke * 0.185,
    0.687 + towardCorn * 0.041 + rise - dip * 0.085,
    -0.158 + towardCorn * 0.05,
  ];
}

export const cornGlaze = (progress: number): number => ease(progress, 0.205, 0.265);

export const ovenTrayOut = (progress: number): number =>
  1 - ease(progress, 0.07, 0.25) + ease(progress, 0.77, 0.96);

export const ovenDoorOpen = (progress: number): number =>
  ease(progress, 0, 0.07) -
  ease(progress, 0.25, 0.33) +
  ease(progress, 0.68, 0.77) -
  ease(progress, 0.96, 1);
