/** Camera magnification only: does not increase render resolution or texture sizes. */
export const CAMERA_ZOOM = { min: 0.75, max: 1.75, step: 0.05, default: 1 } as const;

/** Match the phone's display up to 2x, with a two-megapixel budget for larger viewports. */
export function marketPixelRatio(width: number, height: number, deviceRatio: number): number {
  return Math.min(deviceRatio || 1, 2, Math.sqrt(2_000_000 / (width * height)));
}

export function clampCameraZoom(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(CAMERA_ZOOM.min, Math.min(CAMERA_ZOOM.max, value))
    : CAMERA_ZOOM.default;
}
