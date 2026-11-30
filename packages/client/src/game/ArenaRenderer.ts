import * as PIXI from 'pixi.js';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  DEPLOY_ZONE_PLAYER_0,
  RIVER_Y_MAX,
  RIVER_Y_MIN,
  TOWERS,
  getAllCharacters,
  getArenaBridges,
  getCharacterDef,
  isInsideDeployZone,
  isTowerPoisoned,
  isUnitFrozenByTimeStop,
  type ArenaMode,
  type GameState,
} from '@slop-royale/shared';
import { UnitSpriteFactory, type UnitVisualHandle } from './UnitSpriteFactory';
import { VfxLayer } from './VfxLayer';

const INK = 0x1a0f07;

const ARENA_ASSET_URLS = [
  '/assets/arena/arena-ground.png',
  '/assets/arena/arena-training-ground.png',
  '/assets/arena/water-tile.png',
  '/assets/arena/bridge.png',
  '/assets/arena/bridge-training.png',
  '/assets/arena/tower-blue.png',
  '/assets/arena/tower-red.png',
  '/assets/arena/tower-training.png',
];

interface TowerExplosionState {
  active: boolean;
  elapsed: number;
  burst1Done: boolean;
  burst2Done: boolean;
  burst3Done: boolean;
  mainBlastDone: boolean;
  afterPop1Done: boolean;
  afterPop2Done: boolean;
  smokeCooldown: number;
}

function createInitialExplosionState(): TowerExplosionState {
  return {
    active: false,
    elapsed: 0,
    burst1Done: false,
    burst2Done: false,
    burst3Done: false,
    mainBlastDone: false,
    afterPop1Done: false,
    afterPop2Done: false,
    smokeCooldown: 0,
  };
}

function drawTowerCracks(gfx: PIXI.Graphics, progress: number, radius: number): void {
  gfx.clear();
  const r = radius * 0.85;
  const glowColor = progress > 0.6 ? 0xfef9c3 : 0xf97316;
  const coreColor = progress > 0.75 ? 0xffffff : 0xfef08a;

  gfx
    .moveTo(-r * 0.35, -r * 0.65)
    .lineTo(-r * 0.08, -r * 0.22)
    .lineTo(-r * 0.28, r * 0.14)
    .lineTo(-r * 0.05, r * 0.45)
    .moveTo(r * 0.4, -r * 0.42)
    .lineTo(r * 0.1, -r * 0.08)
    .lineTo(r * 0.3, r * 0.32)
    .stroke({ color: glowColor, width: 4.5, alpha: 0.45 + progress * 0.5 })
    .moveTo(-r * 0.35, -r * 0.65)
    .lineTo(-r * 0.08, -r * 0.22)
    .lineTo(-r * 0.28, r * 0.14)
    .lineTo(-r * 0.05, r * 0.45)
    .moveTo(r * 0.4, -r * 0.42)
    .lineTo(r * 0.1, -r * 0.08)
    .lineTo(r * 0.3, r * 0.32)
    .stroke({ color: coreColor, width: 2, alpha: 0.65 + progress * 0.35 });

  if (progress > 0.35) {
    gfx
      .moveTo(-r * 0.08, -r * 0.22)
      .lineTo(r * 0.24, -r * 0.28)
      .moveTo(-r * 0.28, r * 0.14)
      .lineTo(-r * 0.58, r * 0.25)
      .stroke({ color: coreColor, width: 1.8, alpha: progress });
  }
}

interface TowerVisual {
  container: PIXI.Container;
  intactGroup: PIXI.Container;
  rubbleGroup: PIXI.Container;
  rubbleEmber: PIXI.Graphics;
  cracksGfx: PIXI.Graphics;
  pennant: PIXI.Graphics;
  poisonGfx: PIXI.Graphics;
  flashSprite: PIXI.Sprite | null;
  hpFrame: PIXI.Graphics;
  hpTrailFill: PIXI.Graphics;
  hpFill: PIXI.Graphics;
  hpText: PIXI.Text;
  tag: PIXI.Text;
  hpBarWidth: number;
  trailRatio: number;
  baseScale: number;
  team: 0 | 1;
  explosion: TowerExplosionState;
}

export class ArenaRenderer {
  private readonly arenaMode: ArenaMode;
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
  private zonesLayer = new PIXI.Graphics();
  private pendingLayer = new PIXI.Graphics();
  private unitsLayer = new PIXI.Container();
  private towerHudLayer = new PIXI.Container();
  private timeStopOverlay = new PIXI.Graphics();
  private vfxLayer = new VfxLayer();
  private frozenEnvTime = 0;
  private visualTime = 0;

  private towerVisuals: [TowerVisual | null, TowerVisual | null] = [null, null];
  private unitHandles = new Map<string, UnitVisualHandle>();
  private spriteFactory = new UnitSpriteFactory();
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;

  private worldScale = 1;
  private worldOffsetX = 0;
  private worldOffsetY = 0;

  constructor(arenaMode: ArenaMode = 'standard') {
    this.arenaMode = arenaMode;
  }

  private async preloadAssets(): Promise<void> {
    const unitUrls = getAllCharacters().flatMap((c) =>
      [c.visuals.spriteUrl, c.visuals.spriteFrontUrl, c.visuals.spriteBackUrl].filter(
        (u): u is string => Boolean(u)
      )
    );

    const allUrls = Array.from(new Set([...ARENA_ASSET_URLS, ...unitUrls]));
    await Promise.all(
      allUrls.map(async (url) => {
        try {
          const tex = await PIXI.Assets.load<PIXI.Texture>({
            src: url,
            data: {
              autoGenerateMipmaps: true,
              scaleMode: 'linear',
              mipmapFilter: 'linear',
              maxAnisotropy: 4,
            },
          });
          if (tex?.source) {
            tex.source.autoGenerateMipmaps = true;
            tex.source.scaleMode = 'linear';
            tex.source.mipmapFilter = 'linear';
            tex.source.maxAnisotropy = 4;
            tex.source.updateMipmaps();
          }
        } catch {
          // Tolère l'échec individuel pour préserver le fallback
        }
      })
    );
  }

  async mount(container: HTMLElement): Promise<void> {
    const app = new PIXI.Application();
    await app.init({
      resizeTo: container,
      backgroundAlpha: 0,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 3),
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
    const isTraining = this.arenaMode === 'training';

    // 1. Sol peint de la cour royale (ou camp d'entraînement)
    const groundUrl = isTraining
      ? '/assets/arena/arena-training-ground.png'
      : '/assets/arena/arena-ground.png';
    const groundTex = PIXI.Assets.get<PIXI.Texture>(groundUrl);
    if (groundTex && groundTex.width > 0) {
      const groundSprite = new PIXI.Sprite(groundTex);
      groundSprite.width = ARENA_WIDTH;
      groundSprite.height = ARENA_HEIGHT;
      this.world.addChild(groundSprite);
    } else {
      const fallbackBg = new PIXI.Graphics();
      fallbackBg
        .rect(0, 0, ARENA_WIDTH, ARENA_HEIGHT)
        .fill({ color: isTraining ? 0xb68b52 : 0x4d7c38 });
      this.world.addChild(fallbackBg);
    }

    // 2. Douves royales animées + berge 2.5D (pierre taillée ou madriers de chêne en entraînement)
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

    // Berge nord 2.5D (mur de pierre ou poutres de chêne) + bordures
    const banks = new PIXI.Graphics();
    if (isTraining) {
      banks
        .rect(12, RIVER_Y_MIN - 7, ARENA_WIDTH - 24, 13)
        .fill({ color: 0x784421 })
        .stroke({ color: INK, width: 2 });
      banks.rect(12, RIVER_Y_MIN - 7, ARENA_WIDTH - 24, 4).fill({ color: 0xb4682a });
      for (let bx = 48; bx < ARENA_WIDTH - 24; bx += 36) {
        banks
          .moveTo(bx, RIVER_Y_MIN - 7)
          .lineTo(bx, RIVER_Y_MIN + 6)
          .stroke({ color: INK, width: 1.5, alpha: 0.6 });
      }
      banks
        .moveTo(12, RIVER_Y_MAX)
        .lineTo(ARENA_WIDTH - 12, RIVER_Y_MAX)
        .stroke({ color: INK, width: 2.5 });
      banks
        .moveTo(12, RIVER_Y_MAX - 2)
        .lineTo(ARENA_WIDTH - 12, RIVER_Y_MAX - 2)
        .stroke({ color: 0xfde68a, width: 1.5, alpha: 0.45 });
    } else {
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
    }
    this.world.addChild(banks);
    this.world.addChild(this.riverFoam);

    // 3. Pont(s) peint(s) (1 pont central en entraînement, 2 ponts latéraux en standard)
    const bridges = getArenaBridges(this.arenaMode);
    const trainingBridgeTex = isTraining
      ? PIXI.Assets.get<PIXI.Texture>('/assets/arena/bridge-training.png')
      : undefined;
    const bridgeTex =
      trainingBridgeTex && trainingBridgeTex.width > 0
        ? trainingBridgeTex
        : PIXI.Assets.get<PIXI.Texture>('/assets/arena/bridge.png');
    for (const bridge of bridges) {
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

    // 5. Cadre extérieur (chêne & cuivre en entraînement, obsidienne & or en standard)
    const border = new PIXI.Graphics();
    border
      .roundRect(2, 2, ARENA_WIDTH - 4, ARENA_HEIGHT - 4, 14)
      .stroke({ color: isTraining ? 0x1c1208 : 0x091428, width: 5 });
    border
      .roundRect(5, 5, ARENA_WIDTH - 10, ARENA_HEIGHT - 10, 12)
      .stroke({ color: isTraining ? 0xd97706 : 0xc8aa6e, width: 2, alpha: 0.85 });
    this.world.addChild(border);

    // 6. Zones d'effet, Déploiements, Unités + Donjons Royaux (triés en Y), Barres de vie des tours, VFX et Fantôme
    this.world.addChild(this.zonesLayer);
    this.world.addChild(this.pendingLayer);
    this.unitsLayer.sortableChildren = true;
    this.world.addChild(this.unitsLayer);
    this.world.addChild(this.towerHudLayer);
    this.towerVisuals[1] = this.createTowerVisual(1);
    this.towerVisuals[0] = isTraining ? null : this.createTowerVisual(0);
    this.timeStopOverlay.visible = false;
    this.world.addChild(this.timeStopOverlay);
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
      color: 0x060d1a,
      alpha: 0.42,
    });
    this.deployOverlay
      .roundRect(z.xMin, z.yMin, z.xMax - z.xMin, z.yMax - z.yMin, 10)
      .fill({ color: 0x0ac8b9, alpha: 0.12 })
      .stroke({ color: 0x0ac8b9, width: 2.5, alpha: 0.85 });
  }

  private createTowerVisual(team: 0 | 1): TowerVisual {
    const cfg = TOWERS[team];
    const r = cfg.radius;
    const isTrainingTower = this.arenaMode === 'training' && team === 1;
    const container = new PIXI.Container();
    container.position.set(cfg.x, cfg.y);
    container.zIndex = cfg.y;

    const hudContainer = new PIXI.Container();
    hudContainer.position.set(cfg.x, cfg.y);

    const intactGroup = new PIXI.Container();

    // Ombre portée chaude ancrée au sol
    const shadow = new PIXI.Graphics();
    shadow.ellipse(4, 14, r * 1.15, r * 0.72).fill({ color: 0x0f0905, alpha: 0.44 });
    intactGroup.addChild(shadow);

    const texPath = isTrainingTower
      ? '/assets/arena/tower-training.png'
      : team === 0
        ? '/assets/arena/tower-blue.png'
        : '/assets/arena/tower-red.png';
    let tex = PIXI.Assets.get<PIXI.Texture>(texPath);
    if ((!tex || tex.width <= 0) && isTrainingTower) {
      tex = PIXI.Assets.get<PIXI.Texture>('/assets/arena/tower-red.png');
    }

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

    // Fissures incandescentes affichées juste avant la détonation
    const cracksGfx = new PIXI.Graphics();
    intactGroup.addChild(cracksGfx);

    // Fanion royal qui ondule au sommet du donjon
    const pennant = new PIXI.Graphics();
    pennant.position.set(0, -r * 1.05);
    intactGroup.addChild(pennant);

    const poisonGfx = new PIXI.Graphics();
    intactGroup.addChild(poisonGfx);

    container.addChild(intactGroup);

    // Ruines de pierre calcinées + braises si détruit
    const rubbleGroup = new PIXI.Container();
    const rubble = new PIXI.Graphics();
    // Cratère noirci
    rubble
      .ellipse(0, 8, r * 1.18, r * 0.74)
      .fill({ color: 0x1c1917 })
      .stroke({ color: INK, width: 3 });
    rubble
      .ellipse(0, 6, r * 0.88, r * 0.52)
      .fill({ color: 0x292524 });
    rubbleGroup.addChild(rubble);

    // Braise rougeoyante au cœur du cratère
    const rubbleEmber = new PIXI.Graphics();
    rubbleEmber
      .ellipse(0, 4, r * 0.42, r * 0.24)
      .fill({ color: 0xf97316, alpha: 0.75 })
      .ellipse(0, 4, r * 0.22, r * 0.12)
      .fill({ color: 0xfef08a, alpha: 0.9 });
    rubbleGroup.addChild(rubbleEmber);

    // Blocs de maçonnerie biseautés avec chanfrein chaud haut-gauche
    const stones = new PIXI.Graphics();
    const blocks: Array<{ pts: number[]; color: number; hi: number[] }> = [
      {
        pts: [-30, 6, -18, -10, -4, -6, -8, 12],
        color: 0x8c8273,
        hi: [-28, 4, -18, -9, -6, -6],
      },
      {
        pts: [8, -8, 26, -3, 28, 14, 10, 12],
        color: 0x57534e,
        hi: [9, -7, 25, -3],
      },
      {
        pts: [-14, 14, 4, 8, 14, 22, -10, 24],
        color: 0x78716c,
        hi: [-12, 13, 3, 9],
      },
      {
        pts: [-36, -6, -24, -18, -14, -10, -24, 2],
        color: 0x57534e,
        hi: [-34, -7, -24, -17],
      },
      {
        pts: [16, 12, 34, 6, 36, 18, 20, 22],
        color: 0x8c8273,
        hi: [17, 12, 33, 7],
      },
    ];
    for (const blk of blocks) {
      stones.poly(blk.pts).fill({ color: blk.color }).stroke({ color: INK, width: 2.2 });
      stones.moveTo(blk.hi[0]!, blk.hi[1]!);
      for (let k = 2; k < blk.hi.length; k += 2) {
        stones.lineTo(blk.hi[k]!, blk.hi[k + 1]!);
      }
      stones.stroke({ color: 0xd6d3d1, width: 1.5, alpha: 0.65 });
    }
    // Poteau de bannière en chêne brisé et lambeau d'étoffe
    stones
      .moveTo(-4, 6)
      .lineTo(10, -18)
      .stroke({ color: 0x5c3a21, width: 4 })
      .moveTo(-4, 6)
      .lineTo(10, -18)
      .stroke({ color: INK, width: 1.2, alpha: 0.5 });
    stones
      .poly([10, -17, 23, -12, 17, -6, 6, -10])
      .fill({ color: team === 0 ? 0x0ac8b9 : 0xe11d48 })
      .stroke({ color: INK, width: 1.6 });
    rubbleGroup.addChild(stones);

    rubbleGroup.visible = false;
    container.addChild(rubbleGroup);

    const tag = new PIXI.Text({
      text: isTrainingTower
        ? "TOUR D'ENTRAÎNEMENT"
        : team === 0
          ? 'DONJON ROYAL'
          : 'DONJON ENNEMI',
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
    hudContainer.addChild(tag);

    // Barre de PV Hextech sertie d'obsidienne & or
    const barW = isTrainingTower ? 118 : 104;
    const barY = team === 0 ? -r - 28 : r + 14;

    const hpFrame = new PIXI.Graphics();
    hpFrame
      .roundRect(-barW / 2 - 2, barY - 2, barW + 4, 16, 4)
      .fill({ color: 0x091428 })
      .stroke({ color: 0xc8aa6e, width: 1.5 });
    hudContainer.addChild(hpFrame);

    const hpTrailFill = new PIXI.Graphics();
    hpTrailFill.position.set(-barW / 2, barY);
    hudContainer.addChild(hpTrailFill);

    const hpFill = new PIXI.Graphics();
    hpFill.position.set(-barW / 2, barY);
    hudContainer.addChild(hpFill);

    const hpText = new PIXI.Text({
      text: isTrainingTower ? '10 000' : `${cfg.maxHp}`,
      style: {
        fontFamily: '"Cinzel", Georgia, serif',
        fontSize: 9.5,
        fontWeight: '900',
        fill: 0xfaf0d7,
        stroke: { color: 0x091428, width: 2.5 },
      },
    });
    hpText.anchor.set(0.5);
    hpText.position.set(0, barY + 6);
    hudContainer.addChild(hpText);

    this.unitsLayer.addChild(container);
    this.towerHudLayer.addChild(hudContainer);
    return {
      container,
      intactGroup,
      rubbleGroup,
      rubbleEmber,
      cracksGfx,
      pennant,
      poisonGfx,
      flashSprite,
      hpFrame,
      hpTrailFill,
      hpFill,
      hpText,
      tag,
      hpBarWidth: barW,
      trailRatio: 1,
      baseScale,
      team,
      explosion: createInitialExplosionState(),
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
    this.frozenEnvTime = 0;
    this.visualTime = 0;
    this.zonesLayer.clear();
    this.timeStopOverlay.clear();
    this.timeStopOverlay.visible = false;
    this.vfxLayer.reset();
    for (const handle of this.unitHandles.values()) {
      this.unitsLayer.removeChild(handle.container);
      handle.container.destroy({ children: true });
    }
    this.unitHandles.clear();

    for (const visual of this.towerVisuals) {
      if (!visual) continue;
      visual.container.zIndex = TOWERS[visual.team].y;
      visual.explosion = createInitialExplosionState();
      visual.intactGroup.visible = true;
      visual.intactGroup.position.set(0, 0);
      visual.intactGroup.scale.set(1, 1);
      visual.intactGroup.rotation = 0;
      visual.rubbleGroup.visible = false;
      visual.rubbleGroup.scale.set(1, 1);
      visual.cracksGfx.clear();
      visual.poisonGfx.clear();
      visual.hpFrame.alpha = 1;
      visual.hpTrailFill.alpha = 1;
      visual.hpFill.alpha = 1;
      visual.hpText.alpha = 1;
      visual.tag.alpha = 1;
      visual.trailRatio = 1;
      if (visual.flashSprite) {
        visual.flashSprite.visible = false;
        visual.flashSprite.alpha = 0.75;
      }
    }
  }

  sync(state: GameState, dt: number): void {
    this.visualTime += dt;
    const isTimeStopped = state.timeStop !== null && state.timeStop.remaining > 0;
    if (!isTimeStopped) {
      this.frozenEnvTime = state.elapsed;
    }
    const envTime = isTimeStopped ? this.frozenEnvTime : state.elapsed;

    // Courant doux des douves (figé pendant l'arrêt du temps)
    if (this.waterTiling && !isTimeStopped) {
      this.waterTiling.tilePosition.x += dt * 16;
    }

    this.riverFoam.clear();
    const offset = (envTime * 22) % 72;
    for (let x = -72 + offset; x < ARENA_WIDTH + 72; x += 72) {
      this.riverFoam
        .roundRect(x, RIVER_Y_MIN + 14, 24, 3, 1.5)
        .fill({ color: 0xfef3c7, alpha: 0.28 });
    }

    // Mise à jour des 2 Donjons Royaux + séquence d'explosion multi-phases
    for (let i = 0; i < 2; i++) {
      const tower = state.towers[i]!;
      const visual = this.towerVisuals[i];
      if (!visual) continue;

      const teamId = i as 0 | 1;
      const shouldExplode = tower.hp <= 0;

      if (shouldExplode && !visual.explosion.active) {
        visual.explosion = {
          ...createInitialExplosionState(),
          active: true,
        };
      }

      if (visual.explosion.active) {
        const exp = visual.explosion;
        exp.elapsed += dt;
        const t = exp.elapsed;

        if (t < 0.42) {
          // Phase 1 : secousse croissante, fissures incandescentes et pré-détonations
          const p = t / 0.42;
          const amp = 2 + p * 8.5;
          const swell = 1 + p * 0.12;
          visual.intactGroup.visible = true;
          visual.rubbleGroup.visible = false;
          visual.intactGroup.x = Math.sin(t * 78 + i) * amp;
          visual.intactGroup.y = Math.cos(t * 64 + i * 2) * amp * 0.55;
          visual.intactGroup.rotation = Math.sin(t * 52 + i) * 0.065 * p;
          visual.intactGroup.scale.set(swell, 1 - p * 0.04);

          if (visual.flashSprite) {
            visual.flashSprite.visible = Math.floor(t * 28) % 2 === 0;
            visual.flashSprite.alpha = 0.55 + p * 0.45;
          }
          drawTowerCracks(visual.cracksGfx, p, tower.radius);

          if (!exp.burst1Done && t >= 0.08) {
            exp.burst1Done = true;
            this.vfxLayer.spawnTowerPreBlast(tower.x - 16, tower.y - 12, teamId);
          }
          if (!exp.burst2Done && t >= 0.2) {
            exp.burst2Done = true;
            this.vfxLayer.spawnTowerPreBlast(tower.x + 18, tower.y - 4, teamId);
          }
          if (!exp.burst3Done && t >= 0.32) {
            exp.burst3Done = true;
            this.vfxLayer.spawnTowerPreBlast(tower.x - 6, tower.y + 12, teamId);
          }
        } else {
          // Phase 2 : détonation principale (une seule fois)
          if (!exp.mainBlastDone) {
            exp.mainBlastDone = true;
            this.vfxLayer.spawnTowerMainExplosion(tower.x, tower.y, teamId);
            visual.container.zIndex = -1000;
            visual.intactGroup.visible = false;
            visual.intactGroup.position.set(0, 0);
            visual.intactGroup.scale.set(1, 1);
            visual.intactGroup.rotation = 0;
            visual.cracksGfx.clear();
            visual.rubbleGroup.visible = true;
          }

          // Phase 3 : rebond des ruines, disparition HUD, détonations secondaires & fumée
          const settleT = Math.min(1, (t - 0.42) / 0.2);
          const settleScale =
            settleT < 0.6
              ? 0.78 + (1.06 - 0.78) * (settleT / 0.6)
              : 1.06 - 0.06 * ((settleT - 0.6) / 0.4);
          visual.rubbleGroup.scale.set(settleScale);

          const hudAlpha = Math.max(0, 1 - (t - 0.42) / 0.3);
          visual.hpFrame.alpha = hudAlpha;
          visual.hpFill.alpha = hudAlpha;
          visual.hpTrailFill.alpha = hudAlpha;
          visual.hpText.alpha = hudAlpha;
          visual.tag.alpha = hudAlpha;

          if (!exp.afterPop1Done && t >= 0.62) {
            exp.afterPop1Done = true;
            this.vfxLayer.spawnTowerAfterPop(tower.x - 16, tower.y + 4, teamId);
          }
          if (!exp.afterPop2Done && t >= 0.82) {
            exp.afterPop2Done = true;
            this.vfxLayer.spawnTowerAfterPop(tower.x + 14, tower.y - 6, teamId);
          }

          visual.rubbleEmber.alpha = 0.55 + 0.35 * Math.sin(t * 7);

          if (t < 6.5) {
            exp.smokeCooldown -= dt;
            if (exp.smokeCooldown <= 0) {
              this.vfxLayer.spawnTowerSmokePuff(tower.x, tower.y);
              exp.smokeCooldown = t < 2.2 ? 0.22 : 0.42;
            }
          }
        }
      } else {
        visual.container.zIndex = TOWERS[teamId].y;
        visual.intactGroup.visible = true;
        visual.rubbleGroup.visible = false;
        visual.intactGroup.y = 0;
        visual.intactGroup.rotation = 0;
        visual.cracksGfx.clear();
        visual.hpFrame.alpha = 1;
        visual.hpFill.alpha = 1;
        visual.hpTrailFill.alpha = 1;
        visual.hpText.alpha = 1;
        visual.tag.alpha = 1;

        if (visual.flashSprite) {
          visual.flashSprite.visible = tower.hitFlash > 0;
          visual.flashSprite.alpha = 0.75;
        }

        // Légère impulsion / recul au tir + tremblement à l'impact
        const recoilScale = 1 + tower.recoil * 0.055;
        visual.intactGroup.scale.set(recoilScale, 1 - tower.recoil * 0.035);
        if (tower.hitFlash > 0) {
          visual.intactGroup.x = Math.sin(state.elapsed * 90 + i) * 2.5;
        } else {
          visual.intactGroup.x = 0;
        }
      }

      // Animation du fanion royal au vent (figée pendant l'arrêt du temps)
      const wave = Math.sin(envTime * 4.5 + i * 2) * 3.5;
      visual.pennant.clear();
      visual.pennant
        .moveTo(0, 0)
        .lineTo(0, -14)
        .stroke({ color: 0x091428, width: 2.5 });
      visual.pennant
        .poly([1, -14, 18, -10 + wave, 1, -5])
        .fill({ color: i === 0 ? 0x0ac8b9 : 0xe11d48 })
        .stroke({ color: 0x091428, width: 1.5 });

      visual.poisonGfx.clear();
      if (!shouldExplode && isTowerPoisoned(tower)) {
        const pPulse = 0.92 + 0.08 * Math.sin(state.elapsed * 8);
        visual.poisonGfx
          .ellipse(0, 8, tower.radius * 1.18 * pPulse, tower.radius * 0.72 * pPulse)
          .fill({ color: 0x16a34a, alpha: 0.18 })
          .stroke({ color: 0x4ade80, width: 2.4, alpha: 0.88 });
        for (let b = 0; b < 4; b++) {
          const bx = Math.sin(state.elapsed * 3.8 + b * 1.7) * tower.radius * 0.75;
          const by = 4 - ((state.elapsed * 20 + b * 9) % (tower.radius * 1.5));
          visual.poisonGfx
            .circle(bx, by, 3)
            .fill({ color: 0x86efac, alpha: 0.9 })
            .stroke({ color: 0x14532d, width: 1 });
        }
      }

      const displayHp = shouldExplode ? 0 : tower.hp;
      const ratio = Math.max(0, Math.min(1, displayHp / tower.maxHp));
      if (visual.trailRatio > ratio) {
        visual.trailRatio = Math.max(ratio, visual.trailRatio - dt * 0.9);
      } else {
        visual.trailRatio = ratio;
      }
      visual.hpTrailFill.clear();
      if (visual.trailRatio > ratio) {
        visual.hpTrailFill
          .roundRect(0, 0, visual.hpBarWidth * visual.trailRatio, 12, 2.5)
          .fill({ color: 0xfef08a, alpha: 0.9 });
      }
      visual.hpFill.clear();
      if (ratio > 0) {
        visual.hpFill
          .roundRect(0, 0, visual.hpBarWidth * ratio, 12, 2.5)
          .fill({
            color:
              i === 0
                ? 0x0ac8b9
                : this.arenaMode === 'training'
                  ? 0xea580c
                  : 0xe11d48,
          });
      }
      const roundedHp = Math.ceil(displayHp);
      visual.hpText.text =
        tower.maxHp >= 10000 ? roundedHp.toLocaleString('fr-FR') : `${roundedHp}`;
    }

    // Zones actives (Vortex de Lantoin)
    this.zonesLayer.clear();
    for (const zone of state.zones) {
      if (zone.kind === 'lantoin_vortex') {
        const lifeNorm = Math.max(0, Math.min(1, zone.remaining / Math.max(0.1, zone.duration)));
        const fade = lifeNorm < 0.2 ? lifeNorm / 0.2 : 1;
        const primary = zone.team === 0 ? 0x10b981 : 0xf43f5e;
        const accent = zone.team === 0 ? 0x5eead4 : 0xfda4af;
        const spin = envTime * 3.4;

        this.zonesLayer
          .circle(zone.x, zone.y, zone.radius)
          .fill({ color: primary, alpha: 0.14 * fade })
          .stroke({ color: primary, width: 2.8, alpha: 0.78 * fade });

        const innerR = zone.radius * (0.62 + 0.05 * Math.sin(envTime * 9));
        this.zonesLayer
          .circle(zone.x, zone.y, innerR)
          .stroke({ color: accent, width: 1.8, alpha: 0.65 * fade });

        // 6 bras spiraux convergents vers le centre
        for (let k = 0; k < 6; k++) {
          const baseA = spin + (Math.PI * 2 * k) / 6;
          const x1 = zone.x + Math.cos(baseA) * zone.radius * 0.92;
          const y1 = zone.y + Math.sin(baseA) * zone.radius * 0.92;
          const midA = baseA + 0.55;
          const xm = zone.x + Math.cos(midA) * zone.radius * 0.5;
          const ym = zone.y + Math.sin(midA) * zone.radius * 0.5;
          const endA = baseA + 1.15;
          const x2 = zone.x + Math.cos(endA) * 14;
          const y2 = zone.y + Math.sin(endA) * 14;

          this.zonesLayer
            .moveTo(x1, y1)
            .quadraticCurveTo(xm, ym, x2, y2)
            .stroke({ color: k % 2 === 0 ? accent : 0xfef08a, width: 2.4, alpha: 0.72 * fade });
        }

        // Noyau gravitationnel central
        const coreR = 12 + 3 * Math.sin(envTime * 11);
        this.zonesLayer
          .circle(zone.x, zone.y, coreR)
          .fill({ color: 0xfef08a, alpha: 0.35 * fade })
          .stroke({ color: accent, width: 2.2, alpha: 0.9 * fade });
      } else if (zone.kind === 'elza_blizzard') {
        const lifeNorm = Math.max(0, Math.min(1, zone.remaining / Math.max(0.1, zone.duration)));
        const fade = lifeNorm < 0.2 ? lifeNorm / 0.2 : 1;

        this.zonesLayer
          .circle(zone.x, zone.y, zone.radius)
          .fill({ color: 0xbae6fd, alpha: 0.18 * fade })
          .stroke({ color: 0x7dd3fc, width: 2.6, alpha: 0.78 * fade });

        const innerR = zone.radius * (0.66 + 0.04 * Math.sin(envTime * 7));
        this.zonesLayer
          .circle(zone.x, zone.y, innerR)
          .stroke({ color: 0xe0f2fe, width: 1.6, alpha: 0.62 * fade });

        // 14 rafales / flocons de blizzard déterministes
        for (let k = 0; k < 14; k++) {
          const seedA = k * 2.3999632;
          const speed = 52 + (k % 4) * 14;
          const rawX = (Math.cos(seedA) * zone.radius * 0.7 + envTime * speed * 0.78) % (zone.radius * 1.6);
          const rawY = (Math.sin(seedA) * zone.radius * 0.7 + envTime * speed * 0.52) % (zone.radius * 1.6);
          let px = rawX - zone.radius * 0.8;
          let py = rawY - zone.radius * 0.8;
          const d = Math.hypot(px, py);
          if (d > zone.radius * 0.88) {
            const scale = (zone.radius * 0.85) / d;
            px *= scale;
            py *= scale;
          }
          const fx = zone.x + px;
          const fy = zone.y + py;
          this.zonesLayer
            .moveTo(fx - 4, fy - 2.5)
            .lineTo(fx + 4, fy + 2.5)
            .stroke({ color: 0xffffff, width: 1.6, alpha: 0.75 * fade })
            .circle(fx, fy, 1.8 + (k % 2) * 0.8)
            .fill({ color: 0xffffff, alpha: 0.85 * fade });
        }
      }
    }

    // Sceau d'invocation arcanique rotatif lors du déploiement (0.8s)
    this.pendingLayer.clear();
    for (const dep of state.pendingDeploys) {
      const progress = Math.max(0, Math.min(1, 1 - dep.remaining / dep.totalDuration));
      const color = dep.team === 0 ? 0x0ac8b9 : 0xf43f5e;
      const outerR = 26 * (1 - progress * 0.35);
      const innerR = outerR * 0.62;
      const spin = this.visualTime * 5.2;

      this.pendingLayer
        .circle(dep.x, dep.y, outerR)
        .fill({ color, alpha: 0.14 + progress * 0.14 })
        .stroke({ color: 0x091428, width: 3.5 })
        .circle(dep.x, dep.y, outerR - 1.5)
        .stroke({ color, width: 2.2, alpha: 0.9 });

      const pts: number[] = [];
      for (let k = 0; k < 4; k++) {
        const a = spin + (k * Math.PI) / 2;
        pts.push(dep.x + Math.cos(a) * innerR, dep.y + Math.sin(a) * innerR);
      }
      this.pendingLayer.poly(pts).stroke({ color: 0xc8aa6e, width: 1.8, alpha: 0.9 });

      // Faisceau vertical montant d'invocation
      const beamH = 14 + progress * 34;
      this.pendingLayer
        .moveTo(dep.x, dep.y)
        .lineTo(dep.x, dep.y - beamH)
        .stroke({ color, width: 3.5, alpha: 0.35 + progress * 0.5 });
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
      this.spriteFactory.updateUnitVisual(
        handle,
        unit,
        this.visualTime,
        dt,
        isUnitFrozenByTimeStop(state, unit)
      );
    }

    // Voile Vide Statique (arrêt du temps de Léoy)
    this.timeStopOverlay.clear();
    if (isTimeStopped && state.timeStop) {
      const pulse = 0.85 + 0.15 * Math.sin(this.visualTime * 7);
      const isAlly = state.timeStop.team === 0;
      const borderColor = isAlly ? 0xa855f7 : 0xf43f5e;
      this.timeStopOverlay.visible = true;
      this.timeStopOverlay
        .roundRect(4, 4, ARENA_WIDTH - 8, ARENA_HEIGHT - 8, 12)
        .fill({ color: 0x1e1b4b, alpha: 0.26 })
        .stroke({ color: borderColor, width: 4, alpha: 0.72 * pulse })
        .roundRect(10, 10, ARENA_WIDTH - 20, ARENA_HEIGHT - 20, 10)
        .stroke({ color: 0xfacc15, width: 1.5, alpha: 0.45 * pulse });
    } else {
      this.timeStopOverlay.visible = false;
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
