import { heldAction, CONTROL_ACTIONS } from './data/movement';
import { t } from '../i18n';
import { supportsKeyboardControls } from '../platform/input';
import { GAME_CONFIG } from './data/gameConfig';
import { AVA_HANDOFF_SPOT, avaAtHandoff, avaHandoffUnlocked } from './data/avaOrders';
import { FISH_BANK, FISH_TANK, atFishBank, fisheryUnlocked } from './data/fishery';
import { HOT_FOOD, atHotFoodCounter, hotFoodRetailShelfAt, hotFoodStationAt } from './data/hotFood';
import { HOT_FOOD_SHELVES, KITCHEN_STATIONS } from './data/kitchenLayout';
import { plotCount, productById } from './data/products';
import { farmStandSpot, shelfStandSpot } from './data/standSpots';
import type { GameState, HotFoodDish, ProductId, Vec2 } from './types';
import type { AudioManager } from './managers/AudioManager';
import { WorldRenderer } from './rendering/WorldRenderer';
import { CanvasMarket } from './rendering/CanvasMarket';
import type { GameEngine } from './systems/GameEngine';
import type { SaveSystem } from './systems/SaveSystem';
import { FloatingText } from './ui/FloatingText';
import type { Hud } from './ui/Hud';
import { MobileControls } from './ui/MobileControls';
import { guidanceTarget, stockGuidance } from './systems/BusinessInsights';
import { clearWalk, walkRoute } from './systems/Navigation';

interface RuntimeServices {
  engine: GameEngine;
  save: SaveSystem;
  audio: AudioManager;
  hud: Hud;
  refreshMenus?(): void;
}

/** Rendering and lifecycle adapter; game rules and save format are renderer-independent. */
export class GameRuntime {
  world: WorldRenderer | CanvasMarket;
  private readonly controls: MobileControls;
  private readonly floating: FloatingText;
  private readonly guide = document.querySelector<HTMLElement>('#goal-guide')!;
  private readonly guideArrow = this.guide.querySelector<HTMLElement>('span')!;
  private readonly guideLabel = this.guide.querySelector('small')!;
  private readonly fishNetProgress = document.querySelector<HTMLElement>('#fish-net-progress')!;
  private readonly fishNetFill = this.fishNetProgress.querySelector<HTMLElement>('span')!;
  private viewport = { width: 1, height: 1 };
  private readonly keys = new Set<string>();
  private touchSprint = false;
  private readonly events = new AbortController();
  private readonly resizeObserver?: ResizeObserver;
  private frame = 0;
  private previousTime = 0;
  private animationTime = 0;
  private saveTimer = 0;
  private hudTimer = 0;
  private markedLocation?:
    | { target: 'ava'; waypoints: Vec2[] }
    | {
        target: 'hot-food';
        product?: ProductId;
        dish?: HotFoodDish;
        shelf?: HotFoodDish;
        waypoints: Vec2[];
      }
    | { target: 'pond' | 'tank'; until: number }
    | { target: 'stock'; product: ProductId; until: number };
  private renderTimer = 0;
  private paused = false;
  private controlsBlocked = false;
  private contextLost = false;
  private fps = 60;
  private readonly debug =
    import.meta.env.MODE !== 'xiaohongshu' &&
    new URLSearchParams(location.search).get('debug') === 'true';

  constructor(
    host: HTMLElement,
    private readonly services: RuntimeServices,
  ) {
    try {
      this.world = new WorldRenderer(host);
    } catch (error) {
      if (import.meta.env.MODE !== 'xiaohongshu') throw error;
      host.querySelector('canvas')?.remove();
      this.world = new CanvasMarket(host);
    }
    this.controls = new MobileControls(document.querySelector('#joystick')!, host);
    this.floating = new FloatingText(host, (x, y, elevation) =>
      this.world.screenPosition(x, y, elevation),
    );
    const options = { signal: this.events.signal };
    const resize = () => {
      this.viewport = { width: host.clientWidth, height: host.clientHeight };
      this.world.resize();
    };
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(resize);
      this.resizeObserver.observe(host);
    } else {
      window.addEventListener('resize', resize, options);
    }
    resize();
    const sprintButton = document.querySelector<HTMLButtonElement>('#sprint-button')!;
    sprintButton.addEventListener(
      'pointerdown',
      (event) => {
        if (this.inputBlocked) return;
        event.preventDefault();
        sprintButton.setPointerCapture(event.pointerId);
        this.touchSprint = true;
        host.focus({ preventScroll: true });
      },
      options,
    );
    const releaseSprint = () => {
      this.touchSprint = false;
    };
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      sprintButton.addEventListener(name, releaseSprint, options);
    window.addEventListener('resize', releaseSprint, options);
    window.addEventListener('orientationchange', releaseSprint, options);
    sprintButton.addEventListener(
      'keydown',
      (event) => {
        if (event.key === ' ' || event.key === 'Enter') {
          event.preventDefault();
          this.touchSprint = !this.inputBlocked;
        }
      },
      options,
    );
    sprintButton.addEventListener(
      'keyup',
      () => {
        this.touchSprint = false;
      },
      options,
    );
    if (supportsKeyboardControls) {
      window.addEventListener(
        'keydown',
        (event) => {
          if (document.querySelector('dialog[open]')) return;
          if (
            event.target instanceof HTMLElement &&
            event.target.closest('button, a, input, select, textarea')
          )
            return;
          if (event.ctrlKey || event.metaKey || event.altKey) return;
          if (
            CONTROL_ACTIONS.some((action) =>
              this.services.engine.state.controls[action].includes(event.code),
            )
          )
            event.preventDefault();
          if (!this.inputBlocked) this.keys.add(event.code);
        },
        options,
      );
      window.addEventListener('keyup', (event) => this.keys.delete(event.code), options);
    }
    window.addEventListener('blur', () => this.clearInput(), options);
    document.addEventListener(
      'visibilitychange',
      () => {
        this.previousTime = 0;
        this.clearInput();
        services.audio.setPaused(this.suspended);
      },
      options,
    );
    host.querySelector('canvas')!.addEventListener(
      'webglcontextlost',
      (event) => {
        event.preventDefault();
        this.contextLost = true;
        services.audio.setPaused(true);
        this.persist();
        this.clearInput();
        if (import.meta.env.MODE === 'xiaohongshu' && this.world instanceof WorldRenderer) {
          this.world.dispose();
          this.world = new CanvasMarket(host);
          this.contextLost = false;
          this.previousTime = 0;
          services.audio.setPaused(this.suspended);
          services.hud.announce('已切换至轻量地图，可以继续经营。');
          return;
        }
        services.hud.announce('Graphics were interrupted. Your game has been saved.');
      },
      options,
    );
    host.querySelector('canvas')!.addEventListener(
      'webglcontextrestored',
      () => {
        this.contextLost = false;
        this.previousTime = 0;
        services.audio.setPaused(this.suspended);
      },
      options,
    );
    document.querySelector<HTMLElement>('#debug-panel')!.hidden = !this.debug;
    this.world.update(services.engine.state, 0, 0);
    this.updateGuide();
    services.hud.update(services.engine.state);
    this.frame = requestAnimationFrame((time) => this.tick(time));
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.services.audio.setPaused(this.suspended);
    this.clearInput();
  }
  /** Menus stop player input, not the shop simulation or its timers. */
  setControlsBlocked(blocked: boolean): void {
    this.controlsBlocked = blocked;
    this.services.engine.securityProtected = blocked;
    this.clearInput();
    this.updateGuide();
    this.updateFishNetProgress();
  }
  private get suspended(): boolean {
    return this.paused || this.contextLost || document.hidden;
  }
  private get inputBlocked(): boolean {
    return this.controlsBlocked || this.suspended;
  }
  private clearInput(): void {
    this.touchSprint = false;
    this.keys.clear();
    this.controls.reset();
  }

  private tick(time: number): void {
    const delta = this.previousTime ? Math.min(80, time - this.previousTime) : 16;
    this.previousTime = time;
    this.fps = this.fps * 0.95 + (1000 / Math.max(1, delta)) * 0.05;
    const { engine, audio, hud } = this.services;
    if (!this.suspended) {
      const held = (action: (typeof CONTROL_ACTIONS)[number]) =>
        supportsKeyboardControls && heldAction(this.keys, engine.state.controls, action);
      const x = Number(held('right')) - Number(held('left'));
      const y = Number(held('down')) - Number(held('up'));
      engine.update(
        delta,
        this.controlsBlocked
          ? { x: 0, y: 0 }
          : {
              ...this.world.screenToWorldInput(x || y ? { x, y } : this.controls.vector),
              sprint: held('sprint') || this.touchSprint,
            },
      );
      this.animationTime += delta;
      const events = engine.drainEvents();
      let important = false;
      let mustSave = false;
      for (const event of events) {
        if (event.saveImmediately) mustSave = true;
        this.floating.show(event, this.animationTime);
        if (this.world instanceof WorldRenderer) this.world.showEvent(event);
        if (event.type !== 'notice') {
          audio.play(event.type);
          important = true;
        }
        if (event.type === 'upgrade' || event.type === 'money' || event.type === 'notice')
          hud.announce(event.text);
      }
      audio.update(delta);
      this.saveTimer += delta;
      // Coalesce routine harvest/stock events, and flush each roadside transaction once.
      if (
        mustSave ||
        (important && this.saveTimer >= 2000) ||
        this.saveTimer >= GAME_CONFIG.saveInterval
      )
        this.persist();
    }
    // Keep presenting while paused so resizing, camera easing, and test fixtures stay visible.
    this.renderTimer += delta;
    if (
      !this.contextLost &&
      !document.hidden &&
      (!engine.state.lowPower || this.renderTimer >= 1000 / 30 - 0.5)
    ) {
      this.world.update(engine.state, this.animationTime, this.renderTimer, engine.trashProgress);
      // Project against the camera just rendered, including low-power frames.
      // The slower HUD cadence makes this world-anchored marker visibly jump.
      this.updateGuide();
      this.updateFishNetProgress();
      this.renderTimer = 0;
    }
    this.floating.update(this.animationTime);
    this.hudTimer += delta;
    if (this.hudTimer >= 100) {
      this.hudTimer = 0;
      hud.update(engine.state);
      this.services.refreshMenus?.();
      if (this.debug && this.world instanceof WorldRenderer) {
        document.querySelector('#debug-panel')!.textContent =
          `3D · ${Math.round(this.fps)} FPS · ${this.world.renderer.info.render.calls} draw calls\nPlayer ${Math.round(engine.state.player.x)}, ${Math.round(engine.state.player.y)}\nBasket ${JSON.stringify(engine.state.inventory)}\n${engine.state.customers.map((customer) => `${customer.id}:${customer.state}`).join(' ')}\nSales ${engine.state.totalServed} · Tutorial ${engine.state.tutorialStep}`;
      }
    }
    this.frame = requestAnimationFrame((next) => this.tick(next));
  }

  persist(): void {
    this.saveTimer = 0;
    const accepted = this.services.save.save(this.services.engine.snapshot());
    this.services.hud.setSaved(accepted ? this.services.save.durability() : false);
  }

  showAvaHandoff(): void {
    this.markedLocation = { target: 'ava', waypoints: [] };
    this.updateGuide();
  }

  showFisheryLocation(target: 'pond' | 'tank'): void {
    this.markedLocation = { target, until: performance.now() + 20_000 };
    this.updateGuide();
  }

  showMarketStock(product: ProductId): void {
    this.markedLocation = { target: 'stock', product, until: performance.now() + 20_000 };
    this.updateGuide();
  }

  showHotFoodLocation(product?: ProductId): void {
    this.markedLocation = { target: 'hot-food', product, waypoints: [] };
    this.updateGuide();
  }

  showHotFoodWorktable(dish: HotFoodDish): void {
    this.markedLocation = { target: 'hot-food', dish, waypoints: [] };
    this.updateGuide();
  }

  showHotFoodShelf(shelf: HotFoodDish): void {
    this.markedLocation = { target: 'hot-food', shelf, waypoints: [] };
    this.updateGuide();
  }

  private markedLocationTarget(state: GameState): ReturnType<typeof guidanceTarget> {
    const marked = this.markedLocation;
    if (!marked) return null;
    if (marked.target === 'ava' || marked.target === 'hot-food') {
      const player = state.player;
      let destination: Vec2 | undefined;
      let label = '';
      if (marked.target === 'ava' && avaHandoffUnlocked(state) && !avaAtHandoff(state)) {
        destination = AVA_HANDOFF_SPOT;
        label = 'Ava delivery table';
      } else if (marked.target === 'hot-food' && state.hotFood.purchased) {
        const product = marked.product && productById(marked.product);
        if (marked.shelf) {
          const shelf = HOT_FOOD_SHELVES[marked.shelf];
          if (hotFoodRetailShelfAt(state) !== marked.shelf) destination = shelf.stockSpot;
          label = shelf.label;
        } else if (marked.dish) {
          const worktable = KITCHEN_STATIONS[marked.dish];
          if (hotFoodStationAt(state) !== marked.dish) destination = worktable.playerSpot;
          label = worktable.label;
        } else if (product) {
          const stand =
            product.id === 'corn'
              ? Array.from({ length: plotCount(state, 'corn') }, (_, index) =>
                  farmStandSpot('corn', index),
                ).sort(
                  (a, b) =>
                    Math.hypot(player.x - a.x, player.y - a.y) -
                    Math.hypot(player.x - b.x, player.y - b.y),
                )[0]
              : shelfStandSpot(product);
          if (stand && Math.hypot(player.x - stand.x, player.y - stand.y) > 35) destination = stand;
          label = product.id === 'corn' ? 'Corn farm' : product.name;
        } else if (!atHotFoodCounter(state)) {
          destination = HOT_FOOD.playerSpot;
          label = 'Open kitchen';
        }
      }
      if (destination) {
        if (!marked.waypoints.length || !clearWalk(state, player, marked.waypoints[0], 'manager')) {
          marked.waypoints = walkRoute(state, player, destination, 'manager');
        }
        while (
          marked.waypoints.length > 1 &&
          clearWalk(state, player, marked.waypoints[1], 'manager')
        )
          marked.waypoints.shift();
        return { position: marked.waypoints[0] ?? destination, label };
      }
    } else if (marked.until > performance.now()) {
      if (marked.target === 'stock') return stockGuidance(state, marked.product);
      if (fisheryUnlocked(state)) {
        const { x, y } = state.player;
        const bounds = GAME_CONFIG.storeBounds;
        const inStore = x > bounds.left && x < bounds.right && y > bounds.top && y < bounds.bottom;
        if (marked.target === 'pond' && !atFishBank(state)) {
          return {
            position: inStore ? GAME_CONFIG.entranceOutside : FISH_BANK,
            label: 'Fish pond',
          };
        }
        if (
          marked.target === 'tank' &&
          Math.hypot(x - FISH_TANK.x, y - FISH_TANK.y) > GAME_CONFIG.interactionRadius
        ) {
          return {
            position: inStore ? FISH_TANK : GAME_CONFIG.playerStart,
            label: 'Live fish tank',
          };
        }
      }
    }
    this.markedLocation = undefined;
    return null;
  }

  private updateGuide(): void {
    const guide = this.guide;
    const state = this.services.engine.state;
    const target = this.markedLocationTarget(state) ?? guidanceTarget(state);
    guide.hidden = !target || this.controlsBlocked;
    if (!target || this.controlsBlocked) return;
    const projected = this.world.screenPosition(target.position.x, target.position.y, 0.15);
    // Use logical render dimensions without triggering DOM layout every frame.
    const { width, height } = this.viewport;
    const x = Math.max(45, Math.min(width - 45, projected.x));
    const y = Math.max(145, Math.min(height - 175, projected.y));
    guide.style.left = `${x}px`;
    guide.style.top = `${y}px`;
    const angle = projected.visible
      ? 90
      : (Math.atan2(projected.y - height / 2, projected.x - width / 2) * 180) / Math.PI;
    this.guideArrow.style.transform = `rotate(${angle}deg)`;
    const guideText = t(target.label);
    if (this.guideLabel.textContent !== guideText) this.guideLabel.textContent = guideText;
  }

  private updateFishNetProgress(): void {
    const { engine } = this.services;
    const progress = engine.fishHarvestProgress;
    if (progress === null || this.inputBlocked) {
      this.fishNetProgress.hidden = true;
      return;
    }
    const { x, y } = engine.state.player;
    const point = this.world.screenPosition(x, y, 0);
    this.fishNetProgress.hidden = !point.visible;
    if (!point.visible) return;
    this.fishNetProgress.style.left = `${point.x}px`;
    this.fishNetProgress.style.top = `${point.y}px`;
    this.fishNetFill.style.transform = `scaleX(${progress})`;
    const percent = String(Math.round(progress * 100));
    if (this.fishNetProgress.getAttribute('aria-valuenow') !== percent)
      this.fishNetProgress.setAttribute('aria-valuenow', percent);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.resizeObserver?.disconnect();
    this.events.abort();
    this.controls.dispose();
    this.services.audio.dispose();
    this.floating.dispose();
    this.world.dispose();
  }
}
