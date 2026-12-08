import { CAMERA_ZOOM } from '../data/cameraConfig';
import type { GameState } from '../types';
import { icon } from './icons';
import './marketSettings.css';

export function marketSettingsPanel(state: GameState): string {
  const zoom = Math.round(state.cameraZoom * 100);
  return `<div class="dialog-heading market-settings-heading">
    <h2><span class="market-settings-emblem">${icon('settings', 23)}</span>Settings</h2>
    <button type="button" class="icon-button" id="dialog-close" aria-label="Close dialog">${icon('close')}</button>
  </div>
  <div class="market-settings-groups">
    <section class="market-settings-section" aria-labelledby="market-display-title">
      <h3 class="market-settings-title" id="market-display-title">${icon('sun', 19)}Display settings</h3>
      <div class="zoom-setting">
        <div class="zoom-heading">
          <label for="camera-zoom">Camera zoom</label>
          <output id="camera-zoom-value" for="camera-zoom">${zoom}%</output>
        </div>
        <input id="camera-zoom" type="range" min="${CAMERA_ZOOM.min * 100}" max="${CAMERA_ZOOM.max * 100}" step="${CAMERA_ZOOM.step * 100}" value="${zoom}" aria-valuetext="${zoom}% zoom">
        <div class="zoom-actions">
          <div class="zoom-scale" aria-hidden="true"><span>Wider view</span><span>Closer view</span></div>
          <button type="button" id="reset-zoom" class="secondary-button" ${state.cameraZoom === CAMERA_ZOOM.default ? 'disabled' : ''}>Reset zoom</button>
        </div>
      </div>
      <div class="comfort-settings">
        <label class="setting-row">
          <span>Low-power mode<small>30 FPS rendering, lower resolution. Game speed is unchanged.</small></span>
          <span class="market-settings-switch"><input type="checkbox" id="low-power" ${state.lowPower ? 'checked' : ''}><span aria-hidden="true"></span></span>
        </label>
        <label class="setting-row">
          <span>Safe pause<small>Freeze the whole shop and all timers in Pause, Manage and Settings. Off by default; theft is always protected in menus.</small></span>
          <span class="market-settings-switch"><input type="checkbox" id="safe-pause" ${state.safePause ? 'checked' : ''}><span aria-hidden="true"></span></span>
        </label>
      </div>
    </section>
    <section class="market-settings-section" aria-labelledby="market-audio-title">
      <h3 class="market-settings-title" id="market-audio-title">${icon('sound', 19)}Sound settings</h3>
      <div class="setting-row">
        <span>Market sounds</span>
        <button type="button" id="dialog-sound" class="secondary-button">${state.soundEnabled ? 'Sound on' : 'Sound off'}</button>
      </div>
      <div class="setting-row audio-setting">
        <label for="effects-volume">Sound effects</label>
        <input id="effects-volume" type="range" min="0" max="100" value="${Math.round(state.effectsVolume * 100)}" aria-label="Sound effects volume">
      </div>
      <div class="setting-row audio-setting">
        <label for="music-volume">Background music</label>
        <input id="music-volume" type="range" min="0" max="100" value="${Math.round(state.musicVolume * 100)}" aria-label="Background music volume">
      </div>
    </section>
    <div id="settings-movement"></div>
    <section class="market-settings-section" aria-labelledby="market-save-title">
      <h3 class="market-settings-title" id="market-save-title">${icon('lock', 19)}Save settings</h3>
      <p id="settings-save-note">Your market is saved automatically in this browser. Clearing browser data also clears your save.</p>
      <div id="settings-backup"></div>
      <div class="setting-row market-settings-reset">
        <span>A fresh beginning<small>Erase this device’s market progress</small></span>
        <button type="button" id="reset-button" class="danger-button">Reset game</button>
      </div>
    </section>
  </div>`;
}
