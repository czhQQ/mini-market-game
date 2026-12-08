import { rotatedGameFrameClass } from './input';

let enabled = false;

function syncViewport(): void {
  const root = document.documentElement;
  const { innerWidth: width, innerHeight: height } = window;
  // Use the container's native landscape viewport if it already provides one.
  const rotateFrame = enabled && height > width;
  if (rotateFrame) {
    root.style.setProperty('--rotate-raw-width', width + 'px');
    root.style.setProperty('--rotate-raw-height', height + 'px');
  } else {
    root.style.removeProperty('--rotate-raw-width');
    root.style.removeProperty('--rotate-raw-height');
  }
  root.classList.toggle(rotatedGameFrameClass, rotateFrame);
}

export function mountManualLandscape(): void {
  window.addEventListener('resize', syncViewport);
  window.addEventListener('orientationchange', syncViewport);
}

export function isManualLandscapeEnabled(): boolean {
  return enabled;
}

export function setManualLandscapeEnabled(value: boolean): void {
  if (enabled === value) return;
  enabled = value;
  syncViewport();
  // Release an active gesture and resize even on WebViews without ResizeObserver.
  window.dispatchEvent(new Event('resize'));
}
