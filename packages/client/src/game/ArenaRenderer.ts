import * as PIXI from 'pixi.js';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BRIDGES,
  DEPLOY_ZONE_PLAYER_0,
  RIVER_Y_MAX,
  RIVER_Y_MIN,
  TOWERS,
  getAllCharacters,
  getCharacterDef,
  isInsideDeployZone,
  type GameState,
} from '@slop-royale/shared';
import { UnitSpriteFactory, type UnitVisualHandle } from './UnitSpriteFactory';
import { VfxLayer } from './VfxLayer';

const INK = 0x1a0f07;

const ARENA_ASSET_URLS = [
  '/assets/arena/arena-ground.png',
  '/assets/arena/water-tile.png',
  '/assets/arena/bridge.png',
  '/assets/arena/tower-blue.png',
  '/assets/arena/tower-red.png',
];

interface TowerVisual {
  container: PIXI.Container;
  intactGroup: PIXI.Container;
  rubbleGroup: PIXI.Container;
  pennant: PIXI.Graphics;
  flashSprite: PIXI.Sprite | null;
  hpFill: PIXI.Graphics;
  hpText: PIXI.Text;
  baseScale: number;
  team: 0 | 1;
}

export class ArenaRenderer {
  private app: PIXI.Application | null = null;
  private world = new PIXI.Container();
  private waterTiling: PIXI.TilingSprite | null = null;
  private riverFoam = new PIXI.Graphics();
  private deployOverlay = new PIXI.Graphics();
  private ghostContainer = new PIXI.Container();
  private ghostRing = new PIXI.Graphics();
  private ghostLabel = new PIXI.Text({
    text: '',
    style: {
      fontFamily: '"Cinzel", Georgia, serif',
      fontSize: 12,
      fontWeight: '900',
      fill: 0xfef08a,
      stroke: { color: INK, width: 3 },
    },
  });
  private pendingLayer = new PIXI.Graphics();
  private unitsLayer = new PIXI.Container();
  private vfxLayer = new VfxLayer();

  private towerVisuals: [TowerVisual | null, TowerVisual | null] = [null, null];
  private unitHandles = new Map<string, UnitVisualHandle>();
  private spriteFactory = new UnitSpriteFactory();
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;

  private worldScale = 1;
  private worldOffsetX = 0;
  private worldOffsetY = 0;

  private async preloadAssets(): Promise<void> {
    const unitUrls = getAllCharacters().flatMap((c) =>
      [c.visuals.spriteUrl, c.visuals.spriteFrontUrl, c.visuals.spriteBackUrl].filter(
        (u): u is string => Boolean(u)
      )
    );

    const allUrls = Array.from(new Set([...ARENA_ASSET_URLS, ...unitUrls]));
    await Promise.all(
      allUrls.map((url) =>
        PIXI.Assets.load(url).catch(() => {
          // Tolère l'échec individuel pour préserver le fallback
        })
      )
    );
  }

  async mount(container: HTMLElement): Promise<void> {
    const app = new PIXI.Application();
    await app.init({
      resizeTo: container,
      backgroundAlpha: 0,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });

    if (this.destroyed) {
      app.destroy(true, { children: true });
      return;
    }

    await this.preloadAssets();
    if (this.destroyed) {
      app.destroy(true, { children: true });
      return;
    }

    this.app = app;
    app.canvas.style.display = 'block';
    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';
    container.appendChild(app.canvas);

    this.buildArenaLayers();
    app.stage.addChild(this.world);

    this.updateLayout(container.clientWidth, container.clientHeight);
    this.resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        this.updateLayout(width, height);
      }
    });
    this.resizeObserver.observe(container);
  }

  private buildArenaLayers(): void {
    // 1. Sol peint de la cour royale (pelouse damier + murets + pavés)
    const groundTex = PIXI.Assets.get<PIXI.Texture>('/assets/arena/arena-ground.png');
    if (groundTex && groundTex.width > 0) {
      const groundSprite = new PIXI.Sprite(groundTex);
      groundSprite.width = ARENA_WIDTH;
      groundSprite.height = ARENA_HEIGHT;
      this.world.addChild(groundSprite);
    } else {
      const fallbackBg = new PIXI.Graphics();
      fallbackBg.rect(0, 0, ARENA_WIDTH, ARENA_HEIGHT).fill({ color: 0x4d7c38 });
      this.world.addChild(fallbackBg);
    }

    // 2. Douves royales animées + berge 2.5D en pierre taillée
    const riverHeight = RIVER_Y_MAX - RIVER_Y_MIN;
    const waterTex = PIXI.Assets.get<PIXI.Texture>('/assets/arena/water-tile.png');
    if (waterTex && waterTex.width > 0) {
      const tiling = new PIXI.TilingSprite({
        texture: waterTex,
        width: ARENA_WIDTH - 24,
        height: riverHeight,
      });
      tiling.position.set(12, RIVER_Y_MIN);
      tiling.tileScale.set(0.35, 0.35);
      this.waterTiling = tiling;
      this.world.addChild(tiling);
    } else {
      const fallbackWater = new PIXI.Graphics();
      fallbackWater.rect(12, RIVER_Y_MIN, ARENA_WIDTH - 24, riverHeight).fill({ color: 0x0f766e });
      this.world.addChild(fallbackWater);
    }

    // Berge nord 2.5D (mur de pierre vertical donnant la profondeur) + bordures
    const banks = new PIXI.Graphics();
    banks
      .rect(12, RIVER_Y_MIN - 7, ARENA_WIDTH - 24, 13)
      .fill({ color: 0x6b6255 })
      .stroke({ color: INK, width: 2 });
    banks.rect(12, RIVER_Y_MIN - 7, ARENA_WIDTH - 24, 4).fill({ color: 0xa89f91 });
    banks
      .moveTo(12, RIVER_Y_MAX)
      .lineTo(ARENA_WIDTH - 12, RIVER_Y_MAX)
      .stroke({ color: INK, width: 2.5 });
    banks
      .moveTo(12, RIVER_Y_MAX - 2)
      .lineTo(ARENA_WIDTH - 12, RIVER_Y_MAX - 2)
      .stroke({ color: 0xfef3c7, width: 1.5, alpha: 0.45 });
    this.world.addChild(banks);
    this.world.addChild(this.riverFoam);

    // 3. Deux ponts latéraux peints (pierre + chêne clouté)
    const bridgeTex = PIXI.Assets.get<PIXI.Texture>('/assets/arena/bridge.png');
    for (const bridge of BRIDGES) {
      const bw = bridge.width + 14;
      const bh = bridge.yMax - bridge.yMin + 14;

      const waterShadow = new PIXI.Graphics();
      waterShadow
        .roundRect(bridge.x - bw / 2 + 3, bridge.yMin + 4, bw, bh - 4, 8)
        .fill({ color: 0x092427, alpha: 0.42 });
      this.world.addChild(waterShadow);

      if (bridgeTex && bridgeTex.width > 0) {
        const bSprite = new PIXI.Sprite(bridgeTex);
        bSprite.anchor.set(0.5);
        bSprite.position.set(bridge.x, (bridge.yMin + bridge.yMax) / 2);
        bSprite.width = bw;
        bSprite.height = bh;
        this.world.addChild(bSprite);
      } else {
        const bFallback = new PIXI.Graphics();
        bFallback
          .roundRect(bridge.x - bridge.width / 2, bridge.yMin, bridge.width, bridge.yMax - bridge.yMin, 6)
          .fill({ color: 0x785233 })
          .stroke({ color: INK, width: 2.5 });
        this.world.addChild(bFallback);
      }
    }

    // 4. Overlay zone de déploiement (masqué par défaut)
    this.deployOverlay.visible = false;
    this.drawDeployOverlay();
    this.world.addChild(this.deployOverlay);

    // 5. Cadre extérieur bois/pierre royal
    const border = new PIXI.Graphics();
    border
      .roundRect(2, 2, ARENA_WIDTH - 4, ARENA_HEIGHT - 4, 14)
      .stroke({ color: INK, width: 5 });
    border
      .roundRect(5, 5, ARENA_WIDTH - 10, ARENA_HEIGHT - 10, 12)
      .stroke({ color: 0xb45309, width: 2, alpha: 0.75 });
    this.world.addChild(border);

    // 6. Déploiements, Unités, Donjons Royaux, VFX et Fantôme
    this.world.addChild(this.pendingLayer);
    this.world.addChild(this.unitsLayer);
    this.towerVisuals[1] = this.createTowerVisual(1);
    this.towerVisuals[0] = this.createTowerVisual(0);
    this.world.addChild(this.vfxLayer.container);

    this.ghostLabel.anchor.set(0.5);
    this.ghostContainer.addChild(this.ghostRing, this.ghostLabel);
    this.ghostContainer.visible = false;
    this.world.addChild(this.ghostContainer);
  }

  private drawDeployOverlay(): void {
    const z = DEPLOY_ZONE_PLAYER_0;
    this.deployOverlay.clear();
    this.deployOverlay.rect(8, 8, ARENA_WIDTH - 16, RIVER_Y_MAX - 8).fill({
      color: INK,
      alpha: 0.34,
    });
    this.deployOverlay
      .roundRect(z.xMin, z.yMin, z.xMax - z.xMin, z.yMax - z.yMin, 10)
      .fill({ color: 0xfacc15, alpha: 0.14 })
      .stroke({ color: 0xfef08a, width: 2.5, alpha: 0.85 });
  }

  private createTowerVisual(team: 0 | 1): TowerVisual {
    const cfg = TOWERS[team];
    const r = cfg.radius;
    const container = new PIXI.Container();
    container.position.set(cfg.x, cfg.y);

    const intactGroup = new PIXI.Container();

    // Ombre portée chaude ancrée au sol
    const shadow = new PIXI.Graphics();
    shadow.ellipse(4, 14, r * 1.15, r * 0.72).fill({ color: 0x0f0905, alpha: 0.44 });
    intactGroup.addChild(shadow);

    const texPath = team === 0 ? '/assets/arena/tower-blue.png' : '/assets/arena/tower-red.png';
    const tex = PIXI.Assets.get<PIXI.Texture>(texPath);

    let flashSprite: PIXI.Sprite | null = null;
    let baseScale = 1;

    if (tex && tex.width > 0) {
      const targetSize = r * 2.55;
      baseScale = targetSize / Math.max(tex.width, tex.height);

      const sprite = new PIXI.Sprite(tex);
      sprite.anchor.set(0.5, 0.56);
      sprite.scale.set(baseScale);
      intactGroup.addChild(sprite);

      flashSprite = new PIXI.Sprite(tex);
      flashSprite.anchor.set(0.5, 0.56);
      flashSprite.scale.set(baseScale);
      flashSprite.blendMode = 'add';
      flashSprite.alpha = 0.75;
      flashSprite.visible = false;
      intactGroup.addChild(flashSprite);
    } else {
      const fallback = new PIXI.Graphics();
      fallback
        .roundRect(-r, -r, r * 2, r * 2, 10)
        .fill({ color: team === 0 ? 0x1d4ed8 : 0xb91c1c })
        .stroke({ color: INK, width: 3 });
      intactGroup.addChild(fallback);
    }

    // Fanion royal qui ondule au sommet du donjon
    const pennant = new PIXI.Graphics();
    pennant.position.set(0, -r * 1.05);
    intactGroup.addChild(pennant);

    container.addChild(intactGroup);

    // Ruines de pierre si détruit
    const rubbleGroup = new PIXI.Container();
    const rubble = new PIXI.Graphics();
    rubble
      .ellipse(0, 6, r * 1.05, r * 0.68)
      .fill({ color: 0x292524 })
      .stroke({ color: INK, width: 3 });
    rubble.circle(-14, 0, 14).fill({ color: 0x57534e }).stroke({ color: INK, width: 2 });
    rubble.circle(14, 6, 12).fill({ color: 0x78716c }).stroke({ color: INK, width: 2 });
    rubbleGroup.addChild(rubble);
    rubbleGroup.visible = false;
    container.addChild(rubbleGroup);

    const tag = new PIXI.Text({
      text: team === 0 ? 'DONJON ROYAL' : 'DONJON ENNEMI',
      style: {
        fontFamily: '"Cinzel", Georgia, serif',
        fontSize: 9.5,
        fontWeight: '900',
        fill: 0xfef3c7,
        stroke: { color: INK, width: 3 },
        letterSpacing: 0.7,
      },
    });
    tag.anchor.set(0.5);
    tag.y = team === 0 ? r + 16 : -r - 16;
    container.addChild(tag);

    // Barre de PV sertie de fer et d'or
    const barW = 104;
    const barY = team === 0 ? -r - 28 : r + 14;

    const hpFrame = new PIXI.Graphics();
    hpFrame
      .roundRect(-barW / 2 - 2, barY - 2, barW + 4, 16, 4)
      .fill({ color: INK })
      .stroke({ color: 0xb45309, width: 1.5 });
    container.addChild(hpFrame);

    const hpFill = new PIXI.Graphics();
    hpFill.position.set(-barW / 2, barY);
    container.addChild(hpFill);

    const hpText = new PIXI.Text({
      text: `${cfg.maxHp}`,
      style: {
        fontFamily: '"Cinzel", Georgia, serif',
        fontSize: 9.5,
        fontWeight: '900',
        fill: 0xfef9c3,
        stroke: { color: INK, width: 2.5 },
      },
    });
    hpText.anchor.set(0.5);
    hpText.position.set(0, barY + 6);
    container.addChild(hpText);

    this.world.addChild(container);
    return {
      container,
      intactGroup,
      rubbleGroup,
      pennant,
      flashSprite,
      hpFill,
      hpText,
      baseScale,
      team,
    };
  }

  private updateLayout(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    const scale = Math.min(width / ARENA_WIDTH, height / ARENA_HEIGHT);
    this.worldScale = scale;
    this.worldOffsetX = (width - ARENA_WIDTH * scale) / 2;
    this.worldOffsetY = (height - ARENA_HEIGHT * scale) / 2;

    this.world.scale.set(scale);
    this.world.position.set(this.worldOffsetX, this.worldOffsetY);
  }

  screenToArena(clientX: number, clientY: number): { x: number; y: number } | null {
    if (!this.app) return null;
    const rect = this.app.canvas.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const arenaX = (localX - this.worldOffsetX) / this.worldScale;
    const arenaY = (localY - this.worldOffsetY) / this.worldScale;

    if (arenaX < 0 || arenaX > ARENA_WIDTH || arenaY < 0 || arenaY > ARENA_HEIGHT) {
      return null;
    }
    return { x: arenaX, y: arenaY };
  }

  setPlacementPreview(
    active: boolean,
    cardId: string | null,
    cursorPos: { x: number; y: number } | null
  ): void {
    this.deployOverlay.visible = active && cardId !== null;

    if (!active || !cardId || !cursorPos) {
      this.ghostContainer.visible = false;
      return;
    }

    const def = getCharacterDef(cardId);
    const valid = isInsideDeployZone(0, cursorPos.x, cursorPos.y);
    const color = valid ? 0xfacc15 : 0xef4444;
    const radius = def.stats.hitRadius * def.visuals.scale + 10;

    this.ghostContainer.visible = true;
    this.ghostContainer.position.set(cursorPos.x, cursorPos.y);
    this.ghostRing.clear();
    this.ghostRing
      .circle(0, 0, radius)
      .fill({ color, alpha: 0.25 })
      .stroke({ color: INK, width: 3 })
      .circle(0, 0, radius - 2.5)
      .stroke({ color, width: 2 });
    this.ghostLabel.text = def.name.slice(0, 3).toUpperCase();
  }

  resetVisuals(): void {
    this.vfxLayer.reset();
    for (const handle of this.unitHandles.values()) {
      this.unitsLayer.removeChild(handle.container);
      handle.container.destroy({ children: true });
    }
    this.unitHandles.clear();
  }

  sync(state: GameState, dt: number): void {
    // Courant doux des douves
    if (this.waterTiling) {
      this.waterTiling.tilePosition.x += dt * 16;
    }

    this.riverFoam.clear();
    const offset = (state.elapsed * 22) % 72;
    for (let x = -72 + offset; x < ARENA_WIDTH + 72; x += 72) {
      this.riverFoam
        .roundRect(x, RIVER_Y_MIN + 14, 24, 3, 1.5)
        .fill({ color: 0xfef3c7, alpha: 0.28 });
    }

    // Mise à jour des 2 Donjons Royaux
    for (let i = 0; i < 2; i++) {
      const tower = state.towers[i]!;
      const visual = this.towerVisuals[i];
      if (!visual) continue;

      const alive = tower.hp > 0;
      visual.intactGroup.visible = alive;
      visual.rubbleGroup.visible = !alive;
      if (visual.flashSprite) {
        visual.flashSprite.visible = tower.hitFlash > 0;
      }

      // Légère impulsion / recul au tir
      const recoilScale = 1 + tower.recoil * 0.055;
      visual.intactGroup.scale.set(recoilScale, 1 - tower.recoil * 0.035);

      // Animation du fanion royal au vent
      const wave = Math.sin(state.elapsed * 4.5 + i * 2) * 3.5;
      visual.pennant.clear();
      visual.pennant
        .moveTo(0, 0)
        .lineTo(0, -14)
        .stroke({ color: INK, width: 2.5 });
      visual.pennant
        .poly([1, -14, 18, -10 + wave, 1, -5])
        .fill({ color: i === 0 ? 0x2563eb : 0xdc2626 })
        .stroke({ color: INK, width: 1.5 });

      const ratio = Math.max(0, Math.min(1, tower.hp / tower.maxHp));
      visual.hpFill.clear();
      if (ratio > 0) {
        visual.hpFill
          .roundRect(0, 0, 104 * ratio, 12, 2.5)
          .fill({ color: i === 0 ? 0x2563eb : 0xdc2626 });
      }
      visual.hpText.text = `${Math.ceil(tower.hp)}`;
    }

    // Anneaux dorés de déploiement en attente (0.8s)
    this.pendingLayer.clear();
    for (const dep of state.pendingDeploys) {
      const progress = 1 - dep.remaining / dep.totalDuration;
      const color = dep.team === 0 ? 0xfacc15 : 0xf87171;
      const radius = 24 * (1 - progress * 0.45);
      this.pendingLayer
        .circle(dep.x, dep.y, radius)
        .fill({ color, alpha: 0.24 })
        .stroke({ color: INK, width: 3 })
        .circle(dep.x, dep.y, radius - 2)
        .stroke({ color, width: 2 });
    }

    // Synchronisation des unités
    const activeIds = new Set<string>();
    for (const unit of state.units) {
      activeIds.add(unit.id);
      let handle = this.unitHandles.get(unit.id);
      if (!handle) {
        handle = this.spriteFactory.createUnitVisual(unit);
        this.unitHandles.set(unit.id, handle);
        this.unitsLayer.addChild(handle.container);
      }
      this.spriteFactory.updateUnitVisual(handle, unit, state.elapsed);
    }

    for (const [id, handle] of this.unitHandles) {
      if (!activeIds.has(id)) {
        this.unitsLayer.removeChild(handle.container);
        handle.container.destroy({ children: true });
        this.unitHandles.delete(id);
      }
    }

    // VFX + micro screen-shake
    const { shakeX, shakeY } = this.vfxLayer.update(state, dt);
    this.world.position.set(
      this.worldOffsetX + shakeX * this.worldScale,
      this.worldOffsetY + shakeY * this.worldScale
    );
  }

  destroy(): void {
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.app) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }
  }
}
