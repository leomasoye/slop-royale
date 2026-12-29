import * as PIXI from 'pixi.js';
import 'pixi.js/unsafe-eval';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  DEPLOY_ZONE_PLAYER_0,
  FULL_ARENA_DEPLOY_ZONE,
  STARTER_CARD_IDS,
  TOWERS,
  clampToDeployZone,
  getAllCharacters,
  getArenaDef,
  getCharacterDef,
  getPveEnemyDefs,
  getPveStageDef,
  isInsideDeployZone,
  isStaticUnit,
  isTowerPoisoned,
  isUnitFlying,
  isUnitFrozenByTimeStop,
  isUnitLeoyTimeStop,
  isUnitStealthed,
  resolveUnitSpriteUrls,
  resolveUnitSpritesheetUrl,
  type ArenaDef,
  type ArenaHazardState,
  type ArenaId,
  type GameState,
} from '@slop-royale/shared';
import {
  is3DModeEnabled,
  resolveGraphicsProfile,
  type GraphicsProfile,
} from '../storage/graphicsStorage';
import { toCombatWebpUrl } from '../utils/imageAssets';
import { audioEngine } from '../audio/AudioEngine';
import { ArebolaRenderer } from './ArebolaRenderer';
import { KrakenRenderer } from './KrakenRenderer';
import { LeviathanRenderer } from './LeviathanRenderer';
import { OscureovRenderer } from './OscureovRenderer';
import { SandTornadoRenderer } from './SandTornadoRenderer';
import { SandwormRenderer } from './SandwormRenderer';
import { UnitSpriteFactory, type UnitVisualHandle } from './UnitSpriteFactory';
import {
  getBlizzardMistTexture,
  getRuneRingTexture,
  getSoftGlowTexture,
  getSoftShadowTexture,
  getStarFlareTexture,
  getVortexSwirlTexture,
  warmGlowTextures,
} from './GlowTextures';

interface ZoneVisual {
  container: PIXI.Container;
  glow: PIXI.Sprite;
  swirlA: PIXI.Sprite;
  swirlB: PIXI.Sprite;
  ring: PIXI.Sprite;
  core: PIXI.Sprite;
}
import { VfxLayer } from './VfxLayer';

const INK = 0x1a0f07;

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
  hudContainer: PIXI.Container;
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
  lastHpDrawW: number;
  lastTrailDrawW: number;
  lastHpText: string;
  lastCracksBucket: number;
  poisonDrawn: boolean;
  muzzleGlintDrawn: boolean;
  baseScale: number;
  team: 0 | 1;
  damageSmokeCooldown: number;
  muzzleGlintGfx: PIXI.Graphics;
  explosion: TowerExplosionState;
}

interface DeathGhost {
  display: PIXI.Container;
  vx: number;
  vy: number;
  spin: number;
  age: number;
  ttl: number;
  maxAlpha: number;
  frames?: PIXI.Texture[];
  sprite?: PIXI.Sprite;
}

const MAX_DEATH_GHOSTS = 12;

interface AfterimageItem {
  sprite: PIXI.Sprite;
  age: number;
  ttl: number;
  maxAlpha: number;
}

interface AmbientMote {
  sprite: PIXI.Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  baseAlpha: number;
}

interface GroundRipple {
  x: number;
  y: number;
  r: number;
  color: number;
  age: number;
  ttl: number;
  maxAlpha: number;
}

const MAX_AFTERIMAGES = 24;
const MAX_RIPPLES = 28;

export class ArenaRenderer {
  private readonly arenaId: ArenaId;
  private readonly arenaDef: ArenaDef;
  private readonly use3DMode: boolean;
  private readonly graphicsProfile: GraphicsProfile;
  private readonly initialState: GameState | null;
  private app: PIXI.Application | null = null;
  private world = new PIXI.Container();
  private waterTiling: PIXI.TilingSprite | null = null;
  private riverFoam = new PIXI.Graphics();
  private deployOverlay = new PIXI.Graphics();
  private ghostSnapLine = new PIXI.Graphics();
  private ghostContainer = new PIXI.Container();
  private ghostRangeRing = new PIXI.Graphics();
  private ghostRing = new PIXI.Graphics();
  private ghostVisual: PIXI.Container | null = null;
  private ghostSpriteDefId: string | null = null;
  private ghostVisualHasTexture = false;
  private ghostLoadingDefId: string | null = null;
  private ghostAnimFrames: PIXI.Texture[] | null = null;
  private ghostAnimSprite: PIXI.Sprite | null = null;
  private ghostLoadingSheetUrl: string | null = null;
  private lastRendererFxId = 0;
  private loadedSkinUrls = new Set<string>();
  private hazardsLayer = new PIXI.Graphics();
  private zonesLayer = new PIXI.Graphics();
  private zoneSpritesLayer = new PIXI.Container();
  private zoneVisuals = new Map<string, ZoneVisual>();
  private aggroPreviewGfx = new PIXI.Graphics();
  private envRipplesGfx = new PIXI.Graphics();
  private pendingLayer = new PIXI.Graphics();
  private afterimageLayer = new PIXI.Container();
  private deathGhostsLayer = new PIXI.Container();
  private unitsLayer = new PIXI.Container();
  private towerHudLayer = new PIXI.Container();
  private ambientLayer = new PIXI.Container();
  private cloudsLayer = new PIXI.Container();
  private portalsLayer = new PIXI.Graphics();
  private clouds: Array<{
    gfx: PIXI.Graphics;
    baseX: number;
    x: number;
    y: number;
    vx: number;
    phase: number;
    passing: boolean;
  }> = [];
  private timeStopOverlay = new PIXI.Graphics();
  private skyFlashOverlay = new PIXI.Graphics();
  private sandwormRenderer = new SandwormRenderer();
  private sandTornadoRenderer = new SandTornadoRenderer();
  private krakenRenderer = new KrakenRenderer();
  private leviathanRenderer = new LeviathanRenderer();
  private arebolaRenderer = new ArebolaRenderer();
  private oscureovRenderer = new OscureovRenderer();
  private vfxLayer: VfxLayer;
  private frozenEnvTime = 0;
  private visualTime = 0;
  private hitstopTimer = 0;
  private wasTimeStopped = false;
  private timeStopExpand = 0;
  private timeStopOrigin = { x: ARENA_WIDTH / 2, y: ARENA_HEIGHT / 2 };
  private timeStopTickTimer = 0;

  private seenProjectileIds = new Set<string>();
  private seenPendingDeployIds = new Set<string>();
  private seenTelegraphHazardIds = new Set<string>();
  private checkedSpritesheetKeys = new Set<string>();
  private sandwormWasActive = false;
  private krakenWasActive = false;
  private leviathanWasActive = false;
  private arebolaWasActive = false;
  private oscureovWasActive = false;
  private loadingSpritesheets = new Set<string>();
  private spritesheetQueue: string[] = [];
  private activeSpritesheetLoads = 0;
  private readonly maxConcurrentSpritesheetLoads = 1;
  private previewActive = false;
  private previewCardId: string | null = null;
  private previewPos: { x: number; y: number } | null = null;
  private afterimages: AfterimageItem[] = [];
  private deathGhosts: DeathGhost[] = [];
  private ambientMotes: AmbientMote[] = [];
  private groundRipples: GroundRipple[] = [];
  private riverFoamAccum = 0.05;
  private pennantAccum = 0.05;
  private envRipplesDrawn = false;
  private hazardsDrawn = false;
  private portalsDrawn = false;
  private pendingDrawn = false;
  private timeStopDrawn = false;
  public lastVfxMs = 0;

  private towerVisuals: [TowerVisual | null, TowerVisual | null] = [null, null];
  private unitHandles = new Map<string, UnitVisualHandle>();
  private spriteFactory: UnitSpriteFactory;
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;

  private worldScaleX = 1;
  private worldScaleY = 1;
  private worldOffsetX = 0;
  private worldOffsetY = 0;

  constructor(
    arenaId: ArenaId = 'royal_courtyard',
    options?: { force2D?: boolean; initialState?: GameState }
  ) {
    this.arenaId = arenaId;
    this.arenaDef = getArenaDef(arenaId);
    this.graphicsProfile = resolveGraphicsProfile();
    this.initialState = options?.initialState ?? null;
    const isPveArena = !this.arenaDef.selectableInVersus && !this.arenaDef.isTraining;
    this.use3DMode = !isPveArena && !options?.force2D && is3DModeEnabled();
    this.vfxLayer = new VfxLayer(this.graphicsProfile.particleBudgetScale);
    this.spriteFactory = new UnitSpriteFactory(this.use3DMode);
  }

  private resolveArenaAssetUrl(url: string | undefined): string | undefined {
    if (!url || this.use3DMode) return url;
    const base = url.split('?')[0] ?? url;
    switch (base) {
      case '/assets/arena/arena-ground.png':
        return '/assets/arena/arena-ground-2d.png?v=2';
      case '/assets/arena/bridge.png':
        return '/assets/arena/bridge-2d.png?v=2';
      case '/assets/arena/tower-blue.png':
        return '/assets/arena/tower-blue-2d.png?v=2';
      case '/assets/arena/tower-red.png':
        return '/assets/arena/tower-red-2d.png?v=2';
      case '/assets/arena/tower-training.png':
        return '/assets/arena/tower-training-2d.png?v=2';
      default:
        return url;
    }
  }

  getArenaId(): ArenaId {
    return this.arenaId;
  }

  isUsing3D(): boolean {
    return this.use3DMode;
  }

  triggerInvalidPlacementFeedback(x: number, y: number): void {
    this.vfxLayer.spawnInvalidDrop(x, y);
  }

  private enqueueSpritesheet(url: string | undefined): void {
    if (!url) return;
    if (this.destroyed) return;
    if (PIXI.Assets.get<PIXI.Spritesheet>(url)) return;
    if (this.loadingSpritesheets.has(url)) return;
    if (this.spritesheetQueue.includes(url)) return;
    this.spritesheetQueue.push(url);
    this.pumpSpritesheetQueue();
  }

  private pumpSpritesheetQueue(): void {
    while (
      !this.destroyed &&
      this.activeSpritesheetLoads < this.maxConcurrentSpritesheetLoads &&
      this.spritesheetQueue.length > 0
    ) {
      const url = this.spritesheetQueue.shift()!;
      if (PIXI.Assets.get<PIXI.Spritesheet>(url) || this.loadingSpritesheets.has(url)) {
        continue;
      }
      this.loadingSpritesheets.add(url);
      this.activeSpritesheetLoads += 1;
      void PIXI.Assets.load<PIXI.Spritesheet>(url)
        .then((sheet) => {
          if (this.destroyed || !sheet?.textureSource) return;
          // Diffère la génération mipmap à la prochaine rAF pour éviter tout micro-stutter
          requestAnimationFrame(() => {
            if (this.destroyed || !sheet?.textureSource) return;
            sheet.textureSource.autoGenerateMipmaps = true;
            sheet.textureSource.scaleMode = 'linear';
            sheet.textureSource.mipmapFilter = 'nearest';
            sheet.textureSource.maxAnisotropy = this.graphicsProfile.maxAnisotropy;
            sheet.textureSource.updateMipmaps();
          });
        })
        .catch(() => {
          // Tolère l'échec individuel pour préserver le fallback 2D
        })
        .finally(() => {
          this.loadingSpritesheets.delete(url);
          this.activeSpritesheetLoads = Math.max(0, this.activeSpritesheetLoads - 1);
          this.pumpSpritesheetQueue();
        });
    }
  }

  private enqueueActiveSpritesheets(state: GameState): void {
    if (!this.use3DMode) return;
    if (this.previewCardId) {
      const key = `preview:${this.previewCardId}`;
      if (!this.checkedSpritesheetKeys.has(key)) {
        this.checkedSpritesheetKeys.add(key);
        try {
          this.enqueueSpritesheet(getCharacterDef(this.previewCardId).visuals.spritesheet);
        } catch {
          // Ignorer carte inconnue
        }
      }
    }
    for (const player of state.players) {
      const skins = player.equippedSkins;
      if (!skins) continue;
      for (const cardId in skins) {
        const skinId = skins[cardId];
        const key = `${cardId}:${skinId ?? ''}`;
        if (this.checkedSpritesheetKeys.has(key)) continue;
        this.checkedSpritesheetKeys.add(key);
        const sheetUrl = resolveUnitSpritesheetUrl(cardId, skinId);
        if (sheetUrl) this.enqueueSpritesheet(sheetUrl);
      }
    }
    for (const u of state.units) {
      const key = `${u.defId}:${u.skinId ?? ''}`;
      if (this.checkedSpritesheetKeys.has(key)) continue;
      this.checkedSpritesheetKeys.add(key);
      try {
        const sheetUrl = resolveUnitSpritesheetUrl(u.defId, u.skinId);
        this.enqueueSpritesheet(sheetUrl);
      } catch {
        // Ignorer ennemi sans fiche
      }
    }
    for (const dep of state.pendingDeploys) {
      const depSkinId = state.players[dep.team]?.equippedSkins?.[dep.defId];
      const key = `${dep.defId}:${depSkinId ?? ''}`;
      if (this.checkedSpritesheetKeys.has(key)) continue;
      this.checkedSpritesheetKeys.add(key);
      try {
        const sheetUrl = resolveUnitSpritesheetUrl(dep.defId, depSkinId);
        this.enqueueSpritesheet(sheetUrl);
      } catch {
        // Ignorer carte inconnue
      }
    }
  }

  private async loadTextureAliased(
    originalUrl: string,
    maxAniso: number
  ): Promise<PIXI.Texture | null> {
    const cached = PIXI.Assets.get<PIXI.Texture>(originalUrl);
    if (cached && cached.width > 0) return cached;

    const webpUrl = toCombatWebpUrl(originalUrl);
    const data = {
      autoGenerateMipmaps: true,
      scaleMode: 'linear' as const,
      mipmapFilter: 'nearest' as const,
      maxAnisotropy: maxAniso,
    };

    let tex: PIXI.Texture | null = null;
    try {
      tex = await PIXI.Assets.load<PIXI.Texture>(
        webpUrl !== originalUrl
          ? { alias: [originalUrl], src: webpUrl, data }
          : { src: originalUrl, data }
      );
    } catch {
      if (webpUrl !== originalUrl) {
        try {
          tex = await PIXI.Assets.load<PIXI.Texture>({ src: originalUrl, data });
        } catch {
          return null;
        }
      }
    }

    if (tex?.source) {
      const hadAutoMip = tex.source.autoGenerateMipmaps;
      tex.source.autoGenerateMipmaps = true;
      tex.source.scaleMode = 'linear';
      tex.source.mipmapFilter = 'nearest';
      tex.source.maxAnisotropy = maxAniso;
      if (!hadAutoMip) {
        tex.source.updateMipmaps();
      }
    }
    return tex;
  }

  private collectUnitSpriteUrlsForDef(defId: string, skinId?: string | null): string[] {
    try {
      const def = getCharacterDef(defId);
      const base = [
        def.visuals.spriteUrl,
        def.visuals.spriteFrontUrl,
        def.visuals.spriteBackUrl,
        def.visuals.spriteFrontWalkUrl,
        def.visuals.spriteFrontAttackUrl,
        def.visuals.spriteBackWalkUrl,
        def.visuals.spriteBackAttackUrl,
      ];
      if (skinId) {
        const skinUrls = resolveUnitSpriteUrls(defId, skinId);
        base.push(
          skinUrls.frontUrl,
          skinUrls.backUrl,
          skinUrls.frontWalkUrl,
          skinUrls.frontAttackUrl,
          skinUrls.backWalkUrl,
          skinUrls.backAttackUrl
        );
      }
      return base.filter((u): u is string => Boolean(u));
    } catch {
      return [];
    }
  }

  private collectPveStageEnemyIds(stageId: string): Set<string> {
    const ids = new Set<string>();
    const stage = getPveStageDef(stageId);
    if (!stage) return ids;

    const addSpawns = (spawns?: readonly { defId: string }[]) => {
      if (!spawns) return;
      for (const sp of spawns) ids.add(sp.defId);
    };

    for (const id of stage.enemyPreviewIds) ids.add(id);
    if (stage.waves) {
      for (const w of stage.waves) addSpawns(w.spawns);
    }
    if (stage.boss) {
      ids.add(stage.boss.defId);
      for (const ph of stage.boss.phases) addSpawns(ph.spawns);
      if (stage.boss.hpDropSpawn) ids.add(stage.boss.hpDropSpawn.defId);
      if (stage.boss.enragedMinionPool) {
        for (const id of stage.boss.enragedMinionPool) ids.add(id);
      }
      if (stage.boss.bossBehavior === 'sandworm') ids.add('shailud_segment');
      if (stage.boss.bossBehavior === 'kraken') ids.add('kraken_tentacle');
      if (stage.boss.bossBehavior === 'leviathan') ids.add('leviathan_coil');
      if (stage.boss.bossBehavior === 'arebola') ids.add('arebola_pod');
      if (stage.boss.bossBehavior === 'oscureov') ids.add('oscureov_clone');
    }
    if (stage.baseAssault) {
      for (const g of stage.baseAssault.garrisonCycle) addSpawns(g.spawns);
      for (const dw of stage.baseAssault.defenseWaves) addSpawns(dw.spawns);
      if (stage.baseAssault.guardRelics) {
        ids.add(stage.baseAssault.guardRelics.relicDefId);
        addSpawns(stage.baseAssault.guardRelics.shieldBrokenBurstSpawns);
      }
    }
    if (stage.survival) {
      for (const ph of stage.survival.phases) addSpawns(ph.spawns);
    }
    if (stage.doubleRelic) {
      ids.add(stage.doubleRelic.relicDefId);
      for (const g of stage.doubleRelic.garrisonCycle) addSpawns(g.spawns);
      addSpawns(stage.doubleRelic.enragedBurstSpawns);
    }
    if (stage.plantHunt) {
      ids.add(stage.plantHunt.plantDefId);
      for (const p of stage.plantHunt.plants) addSpawns(p.escortSpawns);
      for (const h of stage.plantHunt.hordeCycle) addSpawns(h.spawns);
    }

    // Include death-spawned minions transitively (e.g. crystal_golem -> crystal_golem_mite)
    const queue = Array.from(ids);
    while (queue.length > 0) {
      const id = queue.pop()!;
      try {
        const def = getCharacterDef(id);
        const childId = def.behaviors?.spawnOnDeath?.id;
        if (childId && !ids.has(childId)) {
          ids.add(childId);
          queue.push(childId);
        }
      } catch {
        // ignore unknown id
      }
    }

    return ids;
  }

  private warmUrlsInBackground(urls: readonly string[], concurrency = 1): void {
    const pending = urls.filter((url) => {
      if (this.loadedSkinUrls.has(url)) return false;
      const cached = PIXI.Assets.get<PIXI.Texture>(url);
      if (cached && cached.width > 0) {
        this.loadedSkinUrls.add(url);
        return false;
      }
      this.loadedSkinUrls.add(url);
      return true;
    });
    if (pending.length === 0) return;

    const maxAniso = this.graphicsProfile.maxAnisotropy;
    let idx = 0;
    const worker = async () => {
      while (!this.destroyed && idx < pending.length) {
        const url = pending[idx++];
        if (url) {
          await this.loadTextureAliased(url, maxAniso);
          if (!this.destroyed && idx < pending.length) {
            await new Promise((resolve) => window.setTimeout(resolve, 60));
          }
        }
      }
    };
    const count = Math.min(concurrency, pending.length);
    for (let i = 0; i < count; i++) {
      void worker();
    }
  }

  private async preloadAssets(): Promise<string[]> {
    if (PIXI.loadTextures?.config) {
      PIXI.loadTextures.config.preferWorkers = false;
    }

    const theme = this.arenaDef.visualTheme;
    const arenaUrls = [
      this.resolveArenaAssetUrl(theme.groundUrl),
      this.resolveArenaAssetUrl(theme.bridgeUrl),
      theme.riverTileUrl,
      this.resolveArenaAssetUrl(theme.towerBlueUrl),
      this.resolveArenaAssetUrl(theme.towerRedUrl),
    ].filter((u): u is string => Boolean(u));

    const isPveArena = !this.arenaDef.selectableInVersus && !this.arenaDef.isTraining;
    const criticalUrls: string[] = [...arenaUrls];
    const backgroundUrls: string[] = [];

    if (this.initialState) {
      const criticalDefIds = new Set<string>();
      const skinEntries: Array<[string, string]> = [];

      for (const player of this.initialState.players) {
        for (const id of player.deck) criticalDefIds.add(id);
        for (const id of player.hand) criticalDefIds.add(id);
        for (const id of player.queue) criticalDefIds.add(id);
        for (const [cardId, skinId] of Object.entries(player.equippedSkins ?? {})) {
          criticalDefIds.add(cardId);
          skinEntries.push([cardId, skinId]);
        }
      }
      for (const unit of this.initialState.units) {
        criticalDefIds.add(unit.defId);
        if (unit.skinId) skinEntries.push([unit.defId, unit.skinId]);
      }

      if (this.initialState.pveState?.stageId) {
        for (const enemyId of this.collectPveStageEnemyIds(this.initialState.pveState.stageId)) {
          criticalDefIds.add(enemyId);
        }
      } else if (isPveArena) {
        for (const enemy of getPveEnemyDefs()) {
          criticalDefIds.add(enemy.id);
        }
      } else {
        // In versus/online mode, warm remaining roster in background right after arena renders
        for (const c of getAllCharacters()) {
          if (!criticalDefIds.has(c.id)) {
            backgroundUrls.push(...this.collectUnitSpriteUrlsForDef(c.id));
          }
        }
      }

      for (const defId of criticalDefIds) {
        criticalUrls.push(...this.collectUnitSpriteUrlsForDef(defId));
      }
      for (const [cardId, skinId] of skinEntries) {
        criticalUrls.push(...this.collectUnitSpriteUrlsForDef(cardId, skinId));
      }
    } else {
      const unitDefs = isPveArena
        ? [...getAllCharacters(), ...getPveEnemyDefs()]
        : getAllCharacters();
      for (const c of unitDefs) {
        criticalUrls.push(...this.collectUnitSpriteUrlsForDef(c.id));
      }
    }

    if (this.arenaDef.id === 'leviathan_trench') {
      criticalUrls.push(
        '/assets/units/unit-leviathan-front.png?v=3',
        '/assets/units/unit-leviathan-segment.png?v=2',
        '/assets/units/unit-leviathan-tail.png?v=2'
      );
    }

    const uniqueCriticalUrls = Array.from(new Set(criticalUrls));
    for (const url of uniqueCriticalUrls) {
      this.loadedSkinUrls.add(url);
    }

    warmGlowTextures();
    const maxAniso = this.graphicsProfile.maxAnisotropy;
    await Promise.all(
      uniqueCriticalUrls.map((url) => this.loadTextureAliased(url, maxAniso))
    );

    return Array.from(new Set(backgroundUrls));
  }

  async mount(container: HTMLElement): Promise<void> {
    const app = new PIXI.Application();
    const targetResolution = Math.min(
      window.devicePixelRatio || 1,
      this.graphicsProfile.maxResolution
    );
    await app.init({
      resizeTo: container,
      backgroundColor: 0x060d1a,
      backgroundAlpha: 1,
      antialias: this.graphicsProfile.antialias,
      powerPreference: 'high-performance',
      resolution: targetResolution,
      autoDensity: true,
    });

    if (this.destroyed) {
      app.destroy(true, { children: true });
      return;
    }

    const backgroundUrls = await this.preloadAssets();
    if (this.destroyed) {
      app.destroy(true, { children: true });
      return;
    }

    this.app = app;
    app.canvas.style.display = 'block';
    app.canvas.style.position = 'absolute';
    app.canvas.style.inset = '0';
    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';
    container.appendChild(app.canvas);

    this.buildArenaLayers();
    app.stage.addChild(this.world);

    // Pré-chargement non-bloquant du reste du roster 2D après affichage immédiat de l'arène
    if (backgroundUrls.length > 0) {
      this.warmUrlsInBackground(backgroundUrls, 1);
    }

    // Pré-chargement non-bloquant des cartes actives (uniquement en Mode 3D)
    if (this.use3DMode) {
      const initialIds = new Set<string>();
      if (this.initialState) {
        for (const p of this.initialState.players) {
          for (const id of p.deck) initialIds.add(id);
          for (const id of p.hand) initialIds.add(id);
        }
        for (const u of this.initialState.units) {
          initialIds.add(u.defId);
        }
      } else {
        for (const id of STARTER_CARD_IDS) initialIds.add(id);
      }
      for (const cardId of initialIds) {
        try {
          this.enqueueSpritesheet(getCharacterDef(cardId).visuals.spritesheet);
        } catch {
          // Ignore si absent
        }
      }
    }

    const initW = container.clientWidth;
    const initH = container.clientHeight;
    if (initW > 0 && initH > 0) {
      app.renderer.resize(initW, initH);
      this.updateLayout(initW, initH);
    }
    this.resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          this.app?.renderer.resize(width, height);
          this.updateLayout(width, height);
        }
      }
    });
    this.resizeObserver.observe(container);
  }

  private buildArenaLayers(): void {
    const arena = this.arenaDef;
    const theme = arena.visualTheme;
    const isTraining = arena.isTraining;
    const riverYMin = arena.riverYMin;
    const riverYMax = arena.riverYMax;

    // 1. Sol peint thématique de l'arène
    const groundUrl = this.resolveArenaAssetUrl(theme.groundUrl);
    const groundTex = groundUrl
      ? PIXI.Assets.get<PIXI.Texture>(groundUrl)
      : undefined;
    if (groundTex && groundTex.width > 0) {
      const groundSprite = new PIXI.Sprite(groundTex);
      groundSprite.width = ARENA_WIDTH;
      groundSprite.height = ARENA_HEIGHT;
      if (theme.groundTint !== undefined) {
        groundSprite.tint = theme.groundTint;
      }
      this.world.addChild(groundSprite);
    } else {
      const fallbackBg = new PIXI.Graphics();
      fallbackBg
        .rect(0, 0, ARENA_WIDTH, ARENA_HEIGHT)
        .fill({ color: theme.groundFallback });
      this.world.addChild(fallbackBg);
    }

    if (arena.id === 'volcano_caldera') {
      const themeOverlay = new PIXI.Graphics();
      themeOverlay
        .rect(0, 0, ARENA_WIDTH, ARENA_HEIGHT)
        .fill({ color: 0x2b120b, alpha: 0.16 });
      for (const [cx, cy, len] of [
        [88, 175, 42],
        [448, 225, 46],
        [96, 610, 48],
        [438, 665, 40],
      ] as const) {
        themeOverlay
          .moveTo(cx, cy)
          .lineTo(cx + len * 0.45, cy + 16)
          .lineTo(cx + len * 0.9, cy + 6)
          .stroke({ color: INK, width: 3.5, alpha: 0.55 })
          .moveTo(cx + 2, cy)
          .lineTo(cx + len * 0.45, cy + 16)
          .lineTo(cx + len * 0.9, cy + 6)
          .stroke({ color: 0xf97316, width: 1.4, alpha: 0.65 });
      }
      this.world.addChild(themeOverlay);
    } else if (arena.id === 'frost_citadel') {
      const themeOverlay = new PIXI.Graphics();
      themeOverlay
        .rect(0, 0, ARENA_WIDTH, ARENA_HEIGHT)
        .fill({ color: 0xe0f2fe, alpha: 0.14 });
      for (const [fx, fy, fw, fh] of [
        [44, 155, 86, 46],
        [406, 170, 90, 44],
        [46, 625, 88, 48],
        [402, 640, 92, 46],
      ] as const) {
        themeOverlay
          .roundRect(fx, fy, fw, fh, 8)
          .fill({ color: 0xbae6fd, alpha: 0.14 })
          .stroke({ color: 0x0f172a, width: 1.5, alpha: 0.35 });
      }
      this.world.addChild(themeOverlay);
    } else if (arena.id === 'arcane_spire') {
      const themeOverlay = new PIXI.Graphics();
      themeOverlay
        .rect(0, 0, ARENA_WIDTH, ARENA_HEIGHT)
        .fill({ color: 0x1e103c, alpha: 0.22 });
      for (const [rx, ry] of [
        [270, 225],
        [270, 615],
      ] as const) {
        themeOverlay
          .circle(rx, ry, 48)
          .stroke({ color: 0xa855f7, width: 1.6, alpha: 0.38 })
          .circle(rx, ry, 32)
          .stroke({ color: 0x0ac8b9, width: 1.2, alpha: 0.32 });
      }
      this.world.addChild(themeOverlay);
    }

    // 2. Canal / Rivière thématique selon riverKind ('water' | 'lava' | 'ice' | 'void' | 'none')
    const hasRiver = arena.riverKind !== 'none' && riverYMax > riverYMin;
    if (hasRiver) {
      const riverHeight = riverYMax - riverYMin;
      const riverTex = theme.riverTileUrl
        ? PIXI.Assets.get<PIXI.Texture>(theme.riverTileUrl)
        : undefined;
      if (riverTex && riverTex.width > 0) {
        const tiling = new PIXI.TilingSprite({
          texture: riverTex,
          width: ARENA_WIDTH - 24,
          height: riverHeight,
        });
        tiling.position.set(12, riverYMin);
        tiling.tileScale.set(0.35, 0.35);
        if (theme.riverTint !== undefined) {
          tiling.tint = theme.riverTint;
        }
        this.waterTiling = tiling;
        this.world.addChild(tiling);
      } else {
        const riverGfx = new PIXI.Graphics();
        riverGfx
          .rect(12, riverYMin, ARENA_WIDTH - 24, riverHeight)
          .fill({ color: theme.riverColor });
        if (arena.riverKind === 'ice') {
          for (let ix = 28; ix < ARENA_WIDTH - 40; ix += 76) {
            riverGfx
              .moveTo(ix, riverYMin + 6)
              .lineTo(ix + 34, riverYMin + riverHeight * 0.55)
              .lineTo(ix + 18, riverYMax - 6)
              .stroke({ color: 0xf0f9ff, width: 2, alpha: 0.55 });
          }
        } else if (arena.riverKind === 'void') {
          riverGfx
            .rect(12, riverYMin + 8, ARENA_WIDTH - 24, riverHeight - 16)
            .fill({ color: 0x3b0764, alpha: 0.52 });
        }
        this.world.addChild(riverGfx);
      }

      // Berge nord 2.5D + bordure sud (allégée sur Cour Royale 3D pour laisser briller les quais Blender)
      const is3DCourtyard = this.use3DMode && arena.id === 'royal_courtyard';
      const banks = new PIXI.Graphics();
      if (!is3DCourtyard) {
        banks
          .rect(12, riverYMin - 7, ARENA_WIDTH - 24, 13)
          .fill({ color: theme.bankColor })
          .stroke({ color: INK, width: 2 });
        banks.rect(12, riverYMin - 7, ARENA_WIDTH - 24, 4).fill({ color: theme.bankTopColor });
        if (theme.bankStyle === 'wood') {
          for (let bx = 48; bx < ARENA_WIDTH - 24; bx += 36) {
            banks
              .moveTo(bx, riverYMin - 7)
              .lineTo(bx, riverYMin + 6)
              .stroke({ color: INK, width: 1.5, alpha: 0.6 });
          }
        }
        banks
          .moveTo(12, riverYMax)
          .lineTo(ARENA_WIDTH - 12, riverYMax)
          .stroke({ color: INK, width: 2.5 });
      }
      banks
        .moveTo(12, riverYMax - 2)
        .lineTo(ARENA_WIDTH - 12, riverYMax - 2)
        .stroke({ color: theme.riverHighlight, width: 1.4, alpha: is3DCourtyard ? 0.30 : 0.45 });
      this.world.addChild(banks);
      this.world.addChild(this.riverFoam);
    }

    // 3. Ponts dynamiques (1, 2 ou 3+)
    const bridges = arena.bridges;
    const bridgeUrl = this.resolveArenaAssetUrl(theme.bridgeUrl);
    const bridgeTex = bridgeUrl
      ? PIXI.Assets.get<PIXI.Texture>(bridgeUrl)
      : undefined;
    for (const bridge of bridges) {
      const bw = bridge.width + 14;
      const bh = bridge.yMax - bridge.yMin + 14;

      const waterShadow = new PIXI.Graphics();
      waterShadow
        .roundRect(bridge.x - bw / 2 + 3, bridge.yMin + 4, bw, bh - 4, 8)
        .fill({ color: 0x092427, alpha: 0.42 });
      this.world.addChild(waterShadow);

      if (theme.bridgeStyle === 'stone') {
        this.world.addChild(this.drawStoneBridge(bridge, arena.riverKind));
      } else if (bridgeTex && bridgeTex.width > 0) {
        const bSprite = new PIXI.Sprite(bridgeTex);
        bSprite.anchor.set(0.5);
        bSprite.position.set(bridge.x, (bridge.yMin + bridge.yMax) / 2);
        bSprite.width = bw;
        bSprite.height = bh;
        if (theme.bridgeTint !== undefined) {
          bSprite.tint = theme.bridgeTint;
        }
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

    // 4. Overlay zone de déploiement (masqué par défaut) & traînées de sable du ver / tornades
    this.world.addChild(this.sandwormRenderer.trailsContainer);
    this.world.addChild(this.sandTornadoRenderer.trailsContainer);
    this.world.addChild(this.krakenRenderer.trailsContainer);
    this.deployOverlay.visible = false;
    this.drawDeployOverlay();
    this.world.addChild(this.deployOverlay);

    // 5. Cadre extérieur thématique
    const border = new PIXI.Graphics();
    border
      .roundRect(2, 2, ARENA_WIDTH - 4, ARENA_HEIGHT - 4, 14)
      .stroke({ color: theme.borderOuter, width: 5 });
    border
      .roundRect(5, 5, ARENA_WIDTH - 10, ARENA_HEIGHT - 10, 12)
      .stroke({ color: theme.borderInner, width: 2, alpha: 0.85 });
    this.world.addChild(border);

    // 6. Marques au sol, Hazards, Zones d'effet, Aperçu tactique, Ondes, Déploiements, Afterimages, Fantômes de mort, Unités + Donjons Royaux, Barres de vie des tours, Ambiance, VFX et Fantôme
    this.world.addChild(this.vfxLayer.decalsContainer);
    this.world.addChild(this.sandwormRenderer.subsurfaceContainer);
    this.world.addChild(this.krakenRenderer.subsurfaceContainer);
    this.world.addChild(this.leviathanRenderer.subsurfaceContainer);
    this.world.addChild(this.arebolaRenderer.trailsContainer);
    this.world.addChild(this.oscureovRenderer.trailsContainer);
    this.world.addChild(this.hazardsLayer);
    this.world.addChild(this.portalsLayer);
    this.world.addChild(this.zonesLayer);
    this.world.addChild(this.zoneSpritesLayer);
    this.world.addChild(this.aggroPreviewGfx);
    this.world.addChild(this.envRipplesGfx);
    this.world.addChild(this.pendingLayer);
    this.world.addChild(this.afterimageLayer);
    this.world.addChild(this.deathGhostsLayer);
    this.unitsLayer.sortableChildren = true;
    this.world.addChild(this.unitsLayer);
    this.world.addChild(this.sandwormRenderer.bodyContainer);
    this.world.addChild(this.sandTornadoRenderer.bodyContainer);
    this.world.addChild(this.krakenRenderer.bodyContainer);
    this.world.addChild(this.leviathanRenderer.bodyContainer);
    this.world.addChild(this.arebolaRenderer.overlayContainer);
    this.world.addChild(this.towerHudLayer);
    if (!arena.noTowers) {
      this.towerVisuals[1] = this.createTowerVisual(1);
      this.towerVisuals[0] = isTraining ? null : this.createTowerVisual(0);
    } else {
      this.towerVisuals[1] = null;
      this.towerVisuals[0] = null;
    }
    this.initAmbientMotes();
    this.world.addChild(this.ambientLayer);
    this.initClouds();
    this.world.addChild(this.cloudsLayer);
    this.timeStopOverlay.visible = false;
    this.world.addChild(this.timeStopOverlay);
    this.skyFlashOverlay.visible = false;
    this.world.addChild(this.skyFlashOverlay);
    this.world.addChild(this.vfxLayer.container);
    this.world.addChild(this.oscureovRenderer.darknessContainer);
    this.world.addChild(this.oscureovRenderer.aboveDarknessContainer);

    this.ghostContainer.addChild(this.ghostRangeRing, this.ghostRing);
    this.ghostContainer.visible = false;
    this.ghostSnapLine.visible = false;
    this.world.addChild(this.ghostSnapLine);
    this.world.addChild(this.ghostContainer);
  }

  private initAmbientMotes(): void {
    for (const m of this.ambientMotes) m.sprite.destroy();
    this.ambientMotes = [];
    const theme = this.arenaDef.visualTheme;
    const [vxMin, vxMax] = theme.ambientVx;
    const [vyMin, vyMax] = theme.ambientVy;
    const isSnow =
      this.arenaDef.id === 'frost_citadel' || this.arenaDef.id === 'snowy_peaks';
    const baseCount = isSnow ? 72 : 16;
    const count = Math.max(6, Math.round(baseCount * this.graphicsProfile.ambientMoteScale));
    const moteTex = getSoftGlowTexture();
    for (let i = 0; i < count; i++) {
      const sprite = new PIXI.Sprite(moteTex);
      sprite.anchor.set(0.5);
      const r = isSnow ? 1.2 + (i % 4) * 0.8 : 1.4 + (i % 3) * 0.7;
      const color = theme.ambientColors[i % theme.ambientColors.length] ?? 0xfef9c3;
      sprite.tint = color;
      sprite.width = r * 4.2;
      sprite.height = r * 4.2;
      const x = Math.random() * ARENA_WIDTH;
      const y = Math.random() * ARENA_HEIGHT;
      const baseAlpha = isSnow ? 0.55 + (i % 4) * 0.12 : 0.25 + (i % 4) * 0.08;
      sprite.position.set(x, y);
      sprite.alpha = baseAlpha;
      this.ambientLayer.addChild(sprite);
      const tX = (i % 4) / 3;
      const tY = (i % 3) / 2;
      this.ambientMotes.push({
        sprite,
        x,
        y,
        vx: vxMin + (vxMax - vxMin) * tX,
        vy: vyMin + (vyMax - vyMin) * tY,
        phase: Math.random() * Math.PI * 2,
        baseAlpha,
      });
    }
  }

  private drawStoneBridge(
    bridge: { x: number; width: number; yMin: number; yMax: number },
    riverKind: 'water' | 'lava' | 'ice' | 'void' | 'acid' | 'none'
  ): PIXI.Graphics {
    const g = new PIXI.Graphics();
    const x0 = bridge.x - bridge.width / 2;
    const y0 = bridge.yMin - 3;
    const w = bridge.width;
    const h = bridge.yMax - bridge.yMin + 6;
    const parapetW = 9;

    // 1. Base stone deck
    g.roundRect(x0, y0, w, h, 5)
      .fill({ color: 0x57534e })
      .stroke({ color: INK, width: 2.8 });

    // Subtle ember/river rim glow along the top & bottom arch lip
    if (riverKind === 'lava') {
      g.rect(x0 + parapetW, y0 + 2, w - parapetW * 2, 3)
        .fill({ color: 0xf97316, alpha: 0.25 });
      g.rect(x0 + parapetW, y0 + h - 5, w - parapetW * 2, 3)
        .fill({ color: 0xf97316, alpha: 0.35 });
    }

    // 2. Ashlar stone slabs (staggered rows with golden-hour top-left highlight)
    const deckX = x0 + parapetW;
    const deckW = w - parapetW * 2;
    const rows = 4;
    const rowH = (h - 6) / rows;
    const slabPalette = [0x68635d, 0x5c5752, 0x726c65, 0x625d57];

    for (let r = 0; r < rows; r++) {
      const sy = y0 + 3 + r * rowH;
      const cols = r % 2 === 0 ? 4 : 3;
      const colW = deckW / cols;
      for (let c = 0; c < cols; c++) {
        const sx = deckX + c * colW;
        const color = slabPalette[(r * 3 + c) % slabPalette.length]!;
        g.roundRect(sx + 1.5, sy + 1.5, colW - 3, rowH - 3, 2.5)
          .fill({ color })
          .stroke({ color: INK, width: 1.4, alpha: 0.75 });
        // Top-left bevel highlight
        g.moveTo(sx + 3, sy + rowH - 4)
          .lineTo(sx + 3, sy + 3)
          .lineTo(sx + colW - 4, sy + 3)
          .stroke({ color: 0xa8a29e, width: 1.3, alpha: 0.55 });
      }
    }

    // 3. Left & right sculpted stone parapets (curbs + corner pillars)
    for (const side of [-1, 1] as const) {
      const px = side === -1 ? x0 - 2 : x0 + w - parapetW + 2;
      g.roundRect(px, y0 - 2, parapetW, h + 4, 3)
        .fill({ color: 0x78716c })
        .stroke({ color: INK, width: 2.2 });

      // Inner bevel highlight on parapet
      g.rect(px + 2, y0, 2.5, h)
        .fill({ color: 0xd6d3d1, alpha: 0.45 });

      // Stone block joints along parapet
      for (let j = 1; j <= 3; j++) {
        const jy = y0 + (h * j) / 4;
        g.moveTo(px + 1, jy)
          .lineTo(px + parapetW - 1, jy)
          .stroke({ color: INK, width: 1.5, alpha: 0.8 });
      }

      // Corner stone bollards (top & bottom)
      for (const py of [y0 - 4, y0 + h - 7]) {
        g.roundRect(px - 1.5, py, parapetW + 3, 11, 3)
          .fill({ color: 0x8c847d })
          .stroke({ color: INK, width: 2.2 });
        g.rect(px + 0.5, py + 1.5, parapetW - 1, 3)
          .fill({ color: 0xe7e5e4, alpha: 0.5 });
      }
    }

    return g;
  }

  private drawDeployOverlay(): void {
    this.deployOverlay.clear();
    if (this.arenaDef.fullMapDeploy) {
      const z = FULL_ARENA_DEPLOY_ZONE;
      this.deployOverlay
        .roundRect(z.xMin, z.yMin, z.xMax - z.xMin, z.yMax - z.yMin, 12)
        .fill({ color: 0x0ac8b9, alpha: 0.09 })
        .stroke({ color: 0x0ac8b9, width: 2.5, alpha: 0.8 });
      return;
    }
    const z = DEPLOY_ZONE_PLAYER_0;
    const splitY =
      this.arenaDef.riverKind === 'none' ? z.yMin - 6 : this.arenaDef.riverYMax;
    this.deployOverlay.rect(8, 8, ARENA_WIDTH - 16, splitY - 8).fill({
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
    const theme = this.arenaDef.visualTheme;
    const isTrainingTower = this.arenaDef.isTraining && team === 1;
    const container = new PIXI.Container();
    container.position.set(cfg.x, cfg.y);
    container.zIndex = cfg.y;

    const hudContainer = new PIXI.Container();
    hudContainer.position.set(cfg.x, cfg.y);

    const intactGroup = new PIXI.Container();

    // Ombre portée douce directionnelle ancrée au sol (soleil heure dorée haut-gauche)
    const towerShadow = new PIXI.Sprite(getSoftShadowTexture());
    towerShadow.anchor.set(0.5);
    towerShadow.position.set(7, 14);
    towerShadow.width = r * 2.9;
    towerShadow.height = r * 1.65;
    towerShadow.alpha = 0.56;
    intactGroup.addChild(towerShadow);

    const texPath =
      team === 0
        ? this.resolveArenaAssetUrl(theme.towerBlueUrl ?? '/assets/arena/tower-blue.png?v=2')!
        : this.resolveArenaAssetUrl(theme.towerRedUrl ?? '/assets/arena/tower-red.png?v=2')!;
    let tex = PIXI.Assets.get<PIXI.Texture>(texPath);
    if ((!tex || tex.width <= 0) && isTrainingTower) {
      const fallbackTowerUrl = this.resolveArenaAssetUrl('/assets/arena/tower-red.png?v=2')!;
      tex = PIXI.Assets.get<PIXI.Texture>(fallbackTowerUrl);
    }

    let flashSprite: PIXI.Sprite | null = null;
    let baseScale = 1;

    if (tex && tex.width > 0) {
      const targetSize = this.use3DMode ? r * 3.05 : r * 2.85;
      const anchorY = this.use3DMode ? 0.62 : 0.58;
      baseScale = targetSize / Math.max(tex.width, tex.height);

      const sprite = new PIXI.Sprite(tex);
      sprite.anchor.set(0.5, anchorY);
      sprite.scale.set(baseScale);
      intactGroup.addChild(sprite);

      flashSprite = new PIXI.Sprite(tex);
      flashSprite.anchor.set(0.5, anchorY);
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

    const muzzleGlintGfx = new PIXI.Graphics();
    muzzleGlintGfx.position.set(0, -r * 0.62);
    intactGroup.addChild(muzzleGlintGfx);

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
        : this.arenaDef.id === 'crystal_cavern' && team === 1
          ? 'BASTION NAIN'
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
      hudContainer,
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
      lastHpDrawW: -1,
      lastTrailDrawW: -1,
      lastHpText: '',
      lastCracksBucket: -1,
      poisonDrawn: false,
      muzzleGlintDrawn: false,
      baseScale,
      team,
      damageSmokeCooldown: 0.5,
      muzzleGlintGfx,
      explosion: createInitialExplosionState(),
    };
  }

  private updateLayout(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    const rawScaleX = width / ARENA_WIDTH;
    const rawScaleY = height / ARENA_HEIGHT;
    const baseScale = Math.min(rawScaleX, rawScaleY);
    const isPortrait = height > width;

    this.worldScaleY = baseScale;
    this.worldScaleX =
      isPortrait && width <= 560
        ? Math.min(rawScaleX, baseScale * 1.24)
        : isPortrait && width <= 920
          ? Math.min(rawScaleX, baseScale * 1.12)
          : baseScale;
    this.worldOffsetX = (width - ARENA_WIDTH * this.worldScaleX) / 2;
    this.worldOffsetY = (height - ARENA_HEIGHT * this.worldScaleY) / 2;

    this.world.scale.set(this.worldScaleX, this.worldScaleY);
    this.world.position.set(this.worldOffsetX, this.worldOffsetY);
  }

  screenToArena(
    clientX: number,
    clientY: number,
    options?: { clampEdges?: boolean }
  ): { x: number; y: number } | null {
    if (!this.app) return null;
    const rect = this.app.canvas.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const arenaX = (localX - this.worldOffsetX) / this.worldScaleX;
    const arenaY = (localY - this.worldOffsetY) / this.worldScaleY;

    // Laisser un lâcher sous l'arène (vers la main de cartes) annuler la sélection
    if (arenaY > ARENA_HEIGHT + 8) {
      return null;
    }

    if (options?.clampEdges) {
      if (arenaX < -36 || arenaX > ARENA_WIDTH + 36 || arenaY < -24) {
        return null;
      }
      return {
        x: Math.max(0, Math.min(ARENA_WIDTH, arenaX)),
        y: Math.max(0, Math.min(ARENA_HEIGHT, arenaY)),
      };
    }

    if (arenaX < 0 || arenaX > ARENA_WIDTH || arenaY < 0 || arenaY > ARENA_HEIGHT) {
      return null;
    }
    return { x: arenaX, y: arenaY };
  }

  private getCachedPreviewTexture(
    cardId: string,
    skinId?: string | null
  ): { tex: PIXI.Texture | null; url: string | null } {
    const resolved = resolveUnitSpriteUrls(cardId, skinId);
    const def = getCharacterDef(cardId);
    const urls = [
      resolved.backUrl,
      resolved.frontUrl,
      def.visuals.spriteBackUrl,
      def.visuals.spriteFrontUrl,
      def.visuals.spriteUrl,
    ].filter((u): u is string => Boolean(u));

    for (const url of urls) {
      const tex = PIXI.Assets.get<PIXI.Texture>(url);
      if (tex && tex.width > 0) {
        return { tex, url };
      }
    }
    return { tex: null, url: urls[0] ?? null };
  }

  private ensureSkinTexturesForState(state: GameState): void {
    const urlsToLoad: string[] = [];
    const queueUrl = (url?: string) => {
      if (url && !this.loadedSkinUrls.has(url)) {
        this.loadedSkinUrls.add(url);
        urlsToLoad.push(url);
      }
    };
    for (const player of state.players) {
      for (const [cardId, skinId] of Object.entries(player.equippedSkins ?? {})) {
        const urls = resolveUnitSpriteUrls(cardId, skinId);
        queueUrl(urls.frontUrl);
        queueUrl(urls.backUrl);
        queueUrl(urls.frontWalkUrl);
        queueUrl(urls.frontAttackUrl);
        queueUrl(urls.backWalkUrl);
        queueUrl(urls.backAttackUrl);
      }
    }
    for (const unit of state.units) {
      const urls = resolveUnitSpriteUrls(unit.defId, unit.skinId);
      queueUrl(urls.frontUrl);
      queueUrl(urls.backUrl);
      queueUrl(urls.frontWalkUrl);
      queueUrl(urls.frontAttackUrl);
      queueUrl(urls.backWalkUrl);
      queueUrl(urls.backAttackUrl);
    }

    const maxAniso = this.graphicsProfile.maxAnisotropy;
    for (const url of urlsToLoad) {
      void this.loadTextureAliased(url, maxAniso);
    }
  }

  setPlacementPreview(
    active: boolean,
    cardId: string | null,
    cursorPos: { x: number; y: number } | null,
    skinId?: string | null
  ): void {
    this.deployOverlay.visible = active && cardId !== null;
    this.previewActive = active && cardId !== null;
    this.previewCardId = cardId;

    if (!active || !cardId || !cursorPos) {
      this.previewPos = null;
      this.ghostContainer.visible = false;
      this.ghostSnapLine.clear();
      this.ghostSnapLine.visible = false;
      this.ghostRangeRing.clear();
      return;
    }

    const def = getCharacterDef(cardId);
    const previewSheetUrl = this.use3DMode
      ? (resolveUnitSpritesheetUrl(cardId, skinId) ?? null)
      : null;
    if (previewSheetUrl) {
      this.enqueueSpritesheet(previewSheetUrl);
    }
    const clamped = clampToDeployZone(0, cursorPos.x, cursorPos.y, this.arenaId);
    const wasClamped = Math.hypot(clamped.x - cursorPos.x, clamped.y - cursorPos.y) > 2;
    this.previewPos = clamped;

    const color = 0x0ac8b9;
    const goldColor = 0xfacc15;
    const radius = def.stats.hitRadius * def.visuals.scale + 10;

    this.ghostContainer.visible = true;
    this.ghostContainer.position.set(clamped.x, clamped.y);

    // Ligne magnétique discrète si le curseur est hors de la zone de déploiement
    this.ghostSnapLine.clear();
    if (wasClamped) {
      this.ghostSnapLine.visible = true;
      this.ghostSnapLine
        .moveTo(cursorPos.x, cursorPos.y)
        .lineTo(clamped.x, clamped.y)
        .stroke({ color: 0x0ac8b9, width: 2, alpha: 0.45 })
        .circle(cursorPos.x, cursorPos.y, 5)
        .fill({ color: 0x0ac8b9, alpha: 0.35 })
        .stroke({ color: 0xfef08a, width: 1.5, alpha: 0.7 });
    } else {
      this.ghostSnapLine.visible = false;
    }

    // Cercles de portée d'attaque et zone de splash/soin
    this.ghostRangeRing.clear();
    const rangeR = def.stats.range;
    if (rangeR > 0) {
      this.ghostRangeRing
        .circle(0, 0, rangeR)
        .fill({ color, alpha: 0.055 })
        .stroke({ color, width: 1.5, alpha: 0.38 });
    }
    const subRange = def.behaviors?.healRange ?? def.behaviors?.splashRadius;
    if (subRange && subRange > 0 && Math.abs(subRange - rangeR) > 10) {
      this.ghostRangeRing
        .circle(0, 0, subRange)
        .stroke({ color: goldColor, width: 1.2, alpha: 0.42 });
    }

    // Anneau au sol
    this.ghostRing.clear();
    this.ghostRing
      .ellipse(0, 4, radius, radius * 0.54)
      .fill({ color, alpha: 0.24 })
      .stroke({ color: INK, width: 3 })
      .ellipse(0, 4, radius - 2, (radius - 2) * 0.54)
      .stroke({ color: goldColor, width: 2 });

    // Prévisualisation réelle de la troupe (spritesheet 3D animé si dispo, sinon sprite raster, sinon rig procédural)
    const sheetUrl = previewSheetUrl;
    const loadedSheet = sheetUrl ? PIXI.Assets.get<PIXI.Spritesheet>(sheetUrl) ?? null : null;
    const activeSheet =
      loadedSheet && loadedSheet.animations && Object.keys(loadedSheet.animations).length > 0
        ? loadedSheet
        : null;

    const previewKey = `${cardId}:${skinId ?? ''}:${activeSheet ? '3d' : '2d'}`;
    const { tex, url } = this.getCachedPreviewTexture(cardId, skinId);
    const shouldRebuild =
      this.ghostSpriteDefId !== previewKey ||
      !this.ghostVisual ||
      (!activeSheet && !this.ghostVisualHasTexture && tex !== null);

    if (shouldRebuild) {
      if (this.ghostVisual) {
        this.ghostContainer.removeChild(this.ghostVisual);
        this.ghostVisual.destroy({ children: true });
        this.ghostVisual = null;
      }
      this.ghostAnimFrames = null;
      this.ghostAnimSprite = null;
      this.ghostSpriteDefId = previewKey;

      const r = def.stats.hitRadius * def.visuals.scale;
      const isFlying = def.targeting.layer === 'air';

      if (activeSheet) {
        const meta = (
          activeSheet.data as {
            meta?: { contentHeightRatio?: number; footAnchorY?: number; frameSize?: number };
          }
        )?.meta;
        const contentHeightRatio = meta?.contentHeightRatio ?? 0.76;
        const footAnchorY = meta?.footAnchorY ?? 0.88;
        const frames =
          activeSheet.animations['idle_N'] ??
          activeSheet.animations['idle_S'] ??
          Object.values(activeSheet.animations)[0] ??
          null;
        const sampleTex = frames?.[0] ?? null;

        if (sampleTex) {
          const wrapper = new PIXI.Container();
          const shadow = new PIXI.Sprite(getSoftShadowTexture());
          shadow.anchor.set(0.5);
          shadow.position.set(4.0, isFlying ? 15 : 5.0);
          shadow.width = r * 2.7;
          shadow.height = r * 1.15;
          shadow.alpha = 0.5;
          wrapper.addChild(shadow);

          const glow = new PIXI.Sprite(getSoftGlowTexture());
          glow.anchor.set(0.5);
          glow.position.set(0, isFlying ? 14 : 4);
          glow.width = r * 3.4;
          glow.height = r * 1.75;
          glow.tint = 0x0ac8b9;
          glow.blendMode = 'add';
          glow.alpha = 0.34;
          wrapper.addChild(glow);

          const targetSize = def.visuals.visualHeightPx ?? r * 3.15;
          const frameH = sampleTex.height > 0 ? sampleTex.height : (meta?.frameSize ?? 256);
          const s = targetSize / Math.max(1, frameH * contentHeightRatio);
          const sprite = new PIXI.Sprite(sampleTex);
          sprite.anchor.set(0.5, footAnchorY);
          sprite.scale.set(s);
          sprite.position.set(0, isFlying ? -14 : 2);
          wrapper.addChild(sprite);

          this.ghostVisual = wrapper;
          this.ghostVisualHasTexture = true;
          this.ghostAnimFrames = frames;
          this.ghostAnimSprite = sprite;
          this.ghostContainer.addChild(wrapper);
        }
      } else if (sheetUrl && this.ghostLoadingSheetUrl !== sheetUrl) {
        this.ghostLoadingSheetUrl = sheetUrl;
        void PIXI.Assets.load<PIXI.Spritesheet>(sheetUrl)
          .then((sheet) => {
            if (sheet?.textureSource) {
              sheet.textureSource.autoGenerateMipmaps = true;
              sheet.textureSource.scaleMode = 'linear';
              sheet.textureSource.mipmapFilter = 'nearest';
              sheet.textureSource.maxAnisotropy = 8;
              sheet.textureSource.updateMipmaps();
            }
          })
          .catch(() => {})
          .finally(() => {
            if (this.ghostLoadingSheetUrl === sheetUrl) {
              this.ghostLoadingSheetUrl = null;
            }
          });
      }

      if (!this.ghostVisual) {
        if (tex) {
          const wrapper = new PIXI.Container();
          const shadow = new PIXI.Sprite(getSoftShadowTexture());
          shadow.anchor.set(0.5);
          shadow.position.set(0, isFlying ? 14 : 4);
          shadow.width = r * 2.2;
          shadow.height = r * 0.95;
          shadow.alpha = 0.48;
          wrapper.addChild(shadow);

          const sprite = new PIXI.Sprite(tex);
          const targetSize = r * 3.15;
          const s = targetSize / Math.max(tex.width, tex.height);
          sprite.anchor.set(0.5, 0.84);
          sprite.scale.set(s);
          sprite.position.set(0, isFlying ? -14 : 2);
          wrapper.addChild(sprite);

          this.ghostVisual = wrapper;
          this.ghostVisualHasTexture = true;
          this.ghostContainer.addChild(wrapper);
        } else {
          this.ghostVisual = this.spriteFactory.createPreviewContainer(cardId);
          this.ghostVisualHasTexture = false;
          this.ghostContainer.addChild(this.ghostVisual);

          if (url && this.ghostLoadingDefId !== cardId) {
            this.ghostLoadingDefId = cardId;
            void this.loadTextureAliased(url, this.graphicsProfile.maxAnisotropy).finally(
              () => {
                if (this.ghostLoadingDefId === cardId) {
                  this.ghostLoadingDefId = null;
                }
              }
            );
          }
        }
      }
    }

    if (this.ghostAnimFrames && this.ghostAnimFrames.length > 0 && this.ghostAnimSprite) {
      const idx =
        Math.floor((this.visualTime * 0.45) * this.ghostAnimFrames.length) %
        this.ghostAnimFrames.length;
      const frame = this.ghostAnimFrames[idx];
      if (frame && this.ghostAnimSprite.texture !== frame) {
        this.ghostAnimSprite.texture = frame;
      }
    }

    if (this.ghostVisual) {
      const bob = Math.sin(this.visualTime * 5.2) * (this.ghostAnimSprite ? 1.4 : 2.5);
      this.ghostVisual.position.set(0, bob);
      this.ghostVisual.alpha = 0.92;
    }
  }

  resetVisuals(): void {
    this.frozenEnvTime = 0;
    this.visualTime = 0;
    this.hitstopTimer = 0;
    this.wasTimeStopped = false;
    this.timeStopExpand = 0;
    this.timeStopTickTimer = 0;
    this.seenProjectileIds.clear();
    this.seenPendingDeployIds.clear();
    this.seenTelegraphHazardIds.clear();
    this.sandwormWasActive = false;
    this.krakenWasActive = false;
    this.leviathanWasActive = false;
    this.arebolaWasActive = false;
    this.oscureovWasActive = false;
    this.lastRendererFxId = 0;
    this.ghostAnimFrames = null;
    this.ghostAnimSprite = null;
    this.ghostSpriteDefId = null;
    this.previewActive = false;
    this.previewCardId = null;
    this.previewPos = null;
    this.groundRipples = [];
    this.envRipplesDrawn = false;
    this.riverFoamAccum = 0.05;
    this.pennantAccum = 0.05;
    this.pendingDrawn = false;
    this.pendingLayer.clear();
    this.envRipplesGfx.clear();
    this.aggroPreviewGfx.clear();
    this.ghostSnapLine.clear();
    this.ghostSnapLine.visible = false;
    audioEngine.setTimeStop(false);

    for (const af of this.afterimages) af.sprite.destroy();
    this.afterimages = [];
    for (const dg of this.deathGhosts) dg.display.destroy({ children: true });
    this.deathGhosts = [];

    this.hazardsLayer.clear();
    this.portalsLayer.clear();
    this.zonesLayer.clear();
    this.hazardsDrawn = false;
    this.portalsDrawn = false;
    this.timeStopDrawn = false;
    for (const zv of this.zoneVisuals.values()) {
      zv.container.destroy({ children: true });
    }
    this.zoneVisuals.clear();
    this.timeStopOverlay.clear();
    this.timeStopOverlay.visible = false;
    this.skyFlashOverlay.clear();
    this.skyFlashOverlay.visible = false;
    this.sandwormRenderer.reset();
    this.sandTornadoRenderer.reset();
    this.krakenRenderer.reset();
    this.leviathanRenderer.reset();
    this.arebolaRenderer.reset();
    this.oscureovRenderer.reset();
    this.vfxLayer.reset();
    for (const handle of this.unitHandles.values()) {
      this.unitsLayer.removeChild(handle.container);
      handle.container.destroy({ children: true });
    }
    this.unitHandles.clear();

    for (const visual of this.towerVisuals) {
      if (!visual) continue;
      visual.container.zIndex = TOWERS[visual.team].y;
      visual.damageSmokeCooldown = 0.5;
      visual.explosion = createInitialExplosionState();
      visual.intactGroup.visible = true;
      visual.intactGroup.position.set(0, 0);
      visual.intactGroup.scale.set(1, 1);
      visual.intactGroup.rotation = 0;
      visual.rubbleGroup.visible = false;
      visual.rubbleGroup.scale.set(1, 1);
      visual.cracksGfx.clear();
      visual.poisonGfx.clear();
      visual.muzzleGlintGfx.clear();
      visual.hpFrame.alpha = 1;
      visual.hpTrailFill.alpha = 1;
      visual.hpFill.alpha = 1;
      visual.hpText.alpha = 1;
      visual.tag.alpha = 1;
      visual.trailRatio = 1;
      visual.lastHpDrawW = -1;
      visual.lastTrailDrawW = -1;
      visual.lastHpText = '';
      visual.lastCracksBucket = -1;
      visual.poisonDrawn = false;
      visual.muzzleGlintDrawn = false;
      if (visual.flashSprite) {
        visual.flashSprite.visible = false;
        visual.flashSprite.alpha = 0.75;
      }
    }
  }

  sync(state: GameState, dt: number): void {
    if (!this.app) return;
    const frozenByHitstop = this.hitstopTimer > 0;
    if (frozenByHitstop) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
    }
    const visualDt = frozenByHitstop ? 0 : dt;
    this.visualTime += visualDt;
    this.ensureSkinTexturesForState(state);

    const isTimeStopped = state.timeStop !== null && state.timeStop.remaining > 0;
    if (isTimeStopped && !this.wasTimeStopped) {
      const caster = state.units.find(
        (u) => u.defId === 'leoy' && isUnitLeoyTimeStop(u) && u.hp > 0
      );
      this.timeStopOrigin = caster
        ? { x: caster.x, y: caster.y }
        : { x: ARENA_WIDTH / 2, y: ARENA_HEIGHT / 2 };
      this.timeStopExpand = 0;
      this.timeStopTickTimer = 0.55;
      audioEngine.setTimeStop(true);
    } else if (!isTimeStopped && this.wasTimeStopped) {
      audioEngine.setTimeStop(false);
    }
    this.wasTimeStopped = isTimeStopped;

    if (isTimeStopped) {
      this.timeStopExpand = Math.min(1, this.timeStopExpand + dt * 3.8);
      this.timeStopTickTimer -= dt;
      if (this.timeStopTickTimer <= 0) {
        this.timeStopTickTimer = 0.72;
        audioEngine.playTimeStopTick();
      }
    }

    if (!isTimeStopped) {
      this.frozenEnvTime = state.elapsed;
    }
    const envTime = isTimeStopped ? this.frozenEnvTime : state.elapsed;

    // Audio diffing : lancement de projectiles & début d'invocation
    const activeProjIds = new Set<string>();
    for (const proj of state.projectiles) {
      activeProjIds.add(proj.id);
      if (!this.seenProjectileIds.has(proj.id)) {
        audioEngine.playProjectileLaunch(proj.x, proj.style);
      }
    }
    this.seenProjectileIds = activeProjIds;

    const activePendingIds = new Set<string>();
    for (const dep of state.pendingDeploys) {
      activePendingIds.add(dep.id);
      if (!this.seenPendingDeployIds.has(dep.id)) {
        const def = getCharacterDef(dep.defId);
        audioEngine.playDeployStart(dep.x, def.feedback?.weight ?? 'medium');
        audioEngine.playDeployVoice(dep.x, dep.defId);
      }
    }
    this.seenPendingDeployIds = activePendingIds;

    // Courant doux du canal thématique (figé pendant l'arrêt du temps ou hitstop)
    const riverYMin = this.arenaDef.riverYMin;
    const riverYMax = this.arenaDef.riverYMax;
    const riverKind = this.arenaDef.riverKind;
    const hasRiver = riverKind !== 'none' && riverYMax > riverYMin;
    if (this.waterTiling && !isTimeStopped && !frozenByHitstop) {
      const flowSpeed = riverKind === 'lava' ? 6.5 : 16;
      this.waterTiling.tilePosition.x += visualDt * flowSpeed;
    }

    this.riverFoamAccum += visualDt;
    if (this.riverFoamAccum >= 0.05) {
      this.riverFoamAccum = 0;
      this.riverFoam.clear();
      if (!hasRiver) {
        // Caverne ouverte sans rivière
      } else if (riverKind === 'acid') {
      const offset = (envTime * 11) % 84;
      for (let x = -84 + offset; x < ARENA_WIDTH + 84; x += 84) {
        const bubbleR = 3.2 + Math.sin(envTime * 4.2 + x * 0.12) * 1.5;
        this.riverFoam
          .roundRect(x, riverYMin + 14, 24, 4, 2)
          .fill({ color: 0xd9f99d, alpha: 0.48 })
          .circle(x + 42, riverYMin + 34, bubbleR)
          .fill({ color: 0xa3e635, alpha: 0.82 })
          .stroke({ color: INK, width: 1.3, alpha: 0.65 })
          .circle(x + 62, riverYMin + 22, 2.2)
          .fill({ color: 0xc084fc, alpha: 0.65 });
      }
    } else if (riverKind === 'lava') {
      const offset = (envTime * 11) % 88;
      for (let x = -88 + offset; x < ARENA_WIDTH + 88; x += 88) {
        const bubbleR = 3.2 + Math.sin(envTime * 3.5 + x * 0.1) * 1.4;
        this.riverFoam
          .roundRect(x, riverYMin + 15, 28, 4, 2)
          .fill({ color: 0xfef08a, alpha: 0.42 })
          .circle(x + 42, riverYMin + 34, bubbleR)
          .fill({ color: 0xfb923c, alpha: 0.72 })
          .stroke({ color: INK, width: 1.2, alpha: 0.55 });
      }
    } else if (riverKind === 'ice') {
      const glint = 0.25 + 0.15 * Math.sin(envTime * 2.4);
      for (let x = 32; x < ARENA_WIDTH - 40; x += 92) {
        this.riverFoam
          .moveTo(x, riverYMin + 12)
          .lineTo(x + 18, riverYMin + 24)
          .stroke({ color: 0xffffff, width: 2, alpha: glint });
      }
    } else if (riverKind === 'void') {
      const offset = (envTime * 14) % 96;
      for (let x = -96 + offset; x < ARENA_WIDTH + 96; x += 96) {
        this.riverFoam
          .circle(x + 24, riverYMin + 22, 2.2)
          .fill({ color: 0xc084fc, alpha: 0.58 })
          .circle(x + 68, riverYMin + 40, 1.8)
          .fill({ color: 0x0ac8b9, alpha: 0.55 });
      }
    } else {
      const offset = (envTime * 22) % 72;
      for (let x = -72 + offset; x < ARENA_WIDTH + 72; x += 72) {
        this.riverFoam
          .roundRect(x, riverYMin + 14, 24, 3, 1.5)
          .fill({ color: 0xfef3c7, alpha: 0.28 });
      }
    }
    }

    // Mise à jour des 2 Donjons Royaux + séquence d'explosion multi-phases
    this.pennantAccum += visualDt;
    const redrawPennant = this.pennantAccum >= 0.05;
    if (redrawPennant) {
      this.pennantAccum = 0;
    }

    for (let i = 0; i < 2; i++) {
      const tower = state.towers[i]!;
      const visual = this.towerVisuals[i];
      if (!visual) continue;

      if (i === 1 && state.pveState && state.pveState.kind !== 'base_assault') {
        visual.container.visible = false;
        visual.hudContainer.visible = false;
        continue;
      }
      visual.container.visible = true;
      visual.hudContainer.visible = true;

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
            this.vfxLayer.spawnTowerPreBlast(tower.x - 16, tower.y - 12, teamId, 1);
          }
          if (!exp.burst2Done && t >= 0.2) {
            exp.burst2Done = true;
            this.vfxLayer.spawnTowerPreBlast(tower.x + 18, tower.y - 4, teamId, 2);
          }
          if (!exp.burst3Done && t >= 0.32) {
            exp.burst3Done = true;
            this.vfxLayer.spawnTowerPreBlast(tower.x - 6, tower.y + 12, teamId, 3);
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
            visual.lastCracksBucket = -1;
            visual.muzzleGlintGfx.clear();
            visual.muzzleGlintDrawn = false;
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

        // Dégradation progressive du donjon (<60% fissures, <25% fissures incandescentes + fumée)
        const towerHpRatio = tower.maxHp > 0 ? tower.hp / tower.maxHp : 1;
        if (towerHpRatio < 0.6) {
          const dmgProgress = Math.min(1, (0.6 - towerHpRatio) / 0.55);
          const cracksBucket = Math.round(dmgProgress * 20);
          if (cracksBucket !== visual.lastCracksBucket) {
            visual.lastCracksBucket = cracksBucket;
            drawTowerCracks(visual.cracksGfx, dmgProgress, tower.radius);
          }
          if (towerHpRatio < 0.25 && !frozenByHitstop) {
            visual.damageSmokeCooldown -= dt;
            if (visual.damageSmokeCooldown <= 0) {
              this.vfxLayer.spawnTowerSmokePuff(tower.x, tower.y);
              visual.damageSmokeCooldown = 0.75 + Math.random() * 0.4;
            }
          }
        } else if (visual.lastCracksBucket !== -1) {
          visual.lastCracksBucket = -1;
          visual.cracksGfx.clear();
        }

        visual.hpFrame.alpha = 1;
        visual.hpFill.alpha = 1;
        visual.hpTrailFill.alpha = 1;
        visual.hpText.alpha = 1;
        visual.tag.alpha = 1;
        if (
          i === 1 &&
          state.pveState?.kind === 'base_assault' &&
          state.pveState.bossName
        ) {
          const upperName = state.pveState.bossName.toUpperCase();
          if (visual.tag.text !== upperName) {
            visual.tag.text = upperName;
          }
        }

        if (visual.flashSprite) {
          visual.flashSprite.visible = tower.hitFlash > 0;
          visual.flashSprite.alpha = 0.75;
        }

        // Télégraphe lumineux 0.18s avant un tir de donjon
        if (tower.targetId !== null && tower.attackCooldown > 0 && tower.attackCooldown <= 0.18) {
          visual.muzzleGlintGfx.clear();
          visual.muzzleGlintDrawn = true;
          const chargeT = 1 - tower.attackCooldown / 0.18;
          const glintR = 4 + chargeT * 9.5;
          const glintColor = i === 0 ? 0xfef08a : 0xfb7185;
          visual.muzzleGlintGfx
            .poly([
              0,
              -glintR,
              glintR * 0.28,
              -glintR * 0.28,
              glintR,
              0,
              glintR * 0.28,
              glintR * 0.28,
              0,
              glintR,
              -glintR * 0.28,
              glintR * 0.28,
              -glintR,
              0,
              -glintR * 0.28,
              -glintR * 0.28,
            ])
            .fill({ color: glintColor, alpha: 0.45 + chargeT * 0.5 })
            .circle(0, 0, 2.2 + chargeT * 2.5)
            .fill({ color: 0xffffff, alpha: 0.9 });
        } else if (visual.muzzleGlintDrawn) {
          visual.muzzleGlintGfx.clear();
          visual.muzzleGlintDrawn = false;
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

      // Animation du fanion royal au vent (cadencée à 20 Hz, accélérée sous 25% PV, figée pendant l'arrêt du temps)
      if (redrawPennant) {
        const dangerSpeed = tower.hp > 0 && tower.hp / tower.maxHp < 0.25 ? 7.5 : 4.5;
        const wave = Math.sin(envTime * dangerSpeed + i * 2) * 3.5;
        visual.pennant.clear();
        visual.pennant
          .moveTo(0, 0)
          .lineTo(0, -14)
          .stroke({ color: 0x091428, width: 2.5 });
        visual.pennant
          .poly([1, -14, 18, -10 + wave, 1, -5])
          .fill({ color: i === 0 ? 0x0ac8b9 : 0xe11d48 })
          .stroke({ color: 0x091428, width: 1.5 });
      }

      if (!shouldExplode && isTowerPoisoned(tower)) {
        visual.poisonGfx.clear();
        visual.poisonDrawn = true;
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
      } else if (visual.poisonDrawn) {
        visual.poisonGfx.clear();
        visual.poisonDrawn = false;
      }

      const displayHp = shouldExplode ? 0 : tower.hp;
      const ratio = Math.max(0, Math.min(1, displayHp / tower.maxHp));
      if (visual.trailRatio > ratio) {
        visual.trailRatio = Math.max(ratio, visual.trailRatio - dt * 0.9);
      } else {
        visual.trailRatio = ratio;
      }
      const trailDrawW =
        visual.trailRatio > ratio
          ? Math.round(visual.hpBarWidth * visual.trailRatio * 2) * 0.5
          : 0;
      if (trailDrawW !== visual.lastTrailDrawW) {
        visual.lastTrailDrawW = trailDrawW;
        visual.hpTrailFill.clear();
        if (trailDrawW > 0) {
          visual.hpTrailFill
            .roundRect(0, 0, trailDrawW, 12, 2.5)
            .fill({ color: 0xfef08a, alpha: 0.9 });
        }
      }
      const hpDrawW =
        ratio > 0 ? Math.round(visual.hpBarWidth * ratio * 2) * 0.5 : 0;
      if (hpDrawW !== visual.lastHpDrawW) {
        visual.lastHpDrawW = hpDrawW;
        visual.hpFill.clear();
        if (hpDrawW > 0) {
          visual.hpFill
            .roundRect(0, 0, hpDrawW, 12, 2.5)
            .fill({
              color:
                i === 0
                  ? 0x0ac8b9
                  : this.arenaDef.isTraining
                    ? 0xea580c
                    : 0xe11d48,
            });
        }
      }
      const roundedHp = Math.ceil(displayHp);
      const nextHpText =
        tower.maxHp >= 10000 ? roundedHp.toLocaleString('fr-FR') : `${roundedHp}`;
      if (nextHpText !== visual.lastHpText) {
        visual.lastHpText = nextHpText;
        visual.hpText.text = nextHpText;
      }
    }

    // Hazards environnementaux (télégraphes & zones actives)
    const pve = state.pveState;
    if (pve?.sandworm) {
      this.sandwormWasActive = true;
      this.sandwormRenderer.sync(state, visualDt, envTime);
    } else if (this.sandwormWasActive) {
      this.sandwormWasActive = false;
      this.sandwormRenderer.reset();
    }
    this.sandTornadoRenderer.sync(state, visualDt, envTime);
    if (pve?.kraken) {
      this.krakenWasActive = true;
      this.krakenRenderer.sync(state, visualDt, envTime);
    } else if (this.krakenWasActive) {
      this.krakenWasActive = false;
      this.krakenRenderer.reset();
    }
    if (pve?.leviathan) {
      this.leviathanWasActive = true;
      this.leviathanRenderer.sync(state, visualDt, envTime);
    } else if (this.leviathanWasActive) {
      this.leviathanWasActive = false;
      this.leviathanRenderer.reset();
    }
    if (pve?.arebola) {
      this.arebolaWasActive = true;
      this.arebolaRenderer.sync(state, envTime);
    } else if (this.arebolaWasActive) {
      this.arebolaWasActive = false;
      this.arebolaRenderer.reset();
    }
    if (pve?.oscureov) {
      this.oscureovWasActive = true;
      this.oscureovRenderer.sync(state, envTime);
    } else if (this.oscureovWasActive) {
      this.oscureovWasActive = false;
      this.oscureovRenderer.reset();
    }
    this.renderHazards(state.hazards, envTime, state);
    this.renderPortals(state.portals, envTime);

    // Zones actives (Vortex de Lantoin & Blizzard d'Elza — textures lumineuses fluides, zéro trait vectoriel)
    const activeZoneIds = new Set<string>();
    for (const zone of state.zones) {
      activeZoneIds.add(zone.id);
      let zv = this.zoneVisuals.get(zone.id);
      if (!zv) {
        const container = new PIXI.Container();
        const isVortex = zone.kind === 'lantoin_vortex';
        const glow = new PIXI.Sprite(getSoftGlowTexture());
        glow.anchor.set(0.5);
        glow.blendMode = 'add';

        const swirlTex = isVortex ? getVortexSwirlTexture() : getBlizzardMistTexture();
        const swirlA = new PIXI.Sprite(swirlTex);
        swirlA.anchor.set(0.5);
        swirlA.blendMode = 'add';

        const swirlB = new PIXI.Sprite(swirlTex);
        swirlB.anchor.set(0.5);
        swirlB.blendMode = 'add';

        const ring = new PIXI.Sprite(getRuneRingTexture());
        ring.anchor.set(0.5);
        ring.blendMode = 'add';

        const core = new PIXI.Sprite(getStarFlareTexture());
        core.anchor.set(0.5);
        core.blendMode = 'add';

        container.addChild(glow, swirlA, swirlB, ring, core);
        this.zoneSpritesLayer.addChild(container);
        zv = { container, glow, swirlA, swirlB, ring, core };
        this.zoneVisuals.set(zone.id, zv);
      }

      zv.container.position.set(zone.x, zone.y);
      const lifeNorm = Math.max(0, Math.min(1, zone.remaining / Math.max(0.1, zone.duration)));
      const fade = lifeNorm < 0.2 ? lifeNorm / 0.2 : 1;

      if (zone.kind === 'lantoin_vortex') {
        const delayRem = zone.pullDelayRemaining ?? 0;
        const delayDur = Math.max(0.1, zone.pullDelayDuration ?? 1.5);
        const isCharging = delayRem > 0;
        const chargeProgress = isCharging ? Math.max(0, Math.min(1, 1 - delayRem / delayDur)) : 1;
        const primary = zone.team === 0 ? 0x10b981 : 0xf43f5e;
        const accent = zone.team === 0 ? 0x5eead4 : 0xfda4af;
        const diam = zone.radius * 2.08;

        zv.glow.tint = primary;
        zv.glow.width = diam * 1.12;
        zv.glow.height = diam * 1.12;
        zv.glow.alpha = (isCharging ? 0.20 + 0.14 * chargeProgress : 0.36) * fade;

        zv.swirlA.tint = accent;
        const swirlScale = isCharging ? 0.55 + 0.45 * chargeProgress : 1.0 + 0.04 * Math.sin(envTime * 6);
        zv.swirlA.width = diam * swirlScale;
        zv.swirlA.height = diam * swirlScale;
        zv.swirlA.rotation = envTime * (isCharging ? 1.2 + chargeProgress * 1.8 : 2.8);
        zv.swirlA.alpha = (isCharging ? 0.38 + 0.22 * chargeProgress : 0.72) * fade;

        zv.swirlB.tint = isCharging ? 0xfef08a : primary;
        zv.swirlB.width = diam * (isCharging ? 0.72 : 0.82);
        zv.swirlB.height = diam * (isCharging ? 0.72 : 0.82);
        zv.swirlB.rotation = -envTime * (isCharging ? 0.8 : 1.9);
        zv.swirlB.alpha = (isCharging ? 0.22 : 0.48) * fade;

        const ringDiam = isCharging ? Math.max(28, diam * (1.0 - chargeProgress * 0.78)) : diam * 0.94;
        zv.ring.tint = isCharging ? 0xfef08a : accent;
        zv.ring.width = ringDiam;
        zv.ring.height = ringDiam;
        zv.ring.rotation = envTime * 0.9;
        zv.ring.alpha = (isCharging ? 0.65 : 0.34) * fade;

        const coreSz = isCharging ? 28 + 26 * chargeProgress : 52 + 12 * Math.sin(envTime * 11);
        zv.core.tint = 0xfef08a;
        zv.core.width = coreSz;
        zv.core.height = coreSz;
        zv.core.rotation = envTime * 2.4;
        zv.core.alpha = (isCharging ? 0.48 + 0.3 * chargeProgress : 0.86) * fade;
      } else if (zone.kind === 'elza_blizzard') {
        const isSilver = zone.sourceSkinId === 'elza_silver_frost';
        const diam = zone.radius * 2.08;
        const primary = isSilver ? 0xe2e8f0 : 0x7dd3fc;
        const bright = isSilver ? 0xffffff : 0xe0f2fe;

        zv.glow.tint = primary;
        zv.glow.width = diam * 1.1;
        zv.glow.height = diam * 1.1;
        zv.glow.alpha = 0.28 * fade;

        zv.swirlA.tint = bright;
        zv.swirlA.width = diam;
        zv.swirlA.height = diam;
        zv.swirlA.rotation = envTime * 1.15;
        zv.swirlA.alpha = 0.68 * fade;

        zv.swirlB.tint = primary;
        zv.swirlB.width = diam * 0.82;
        zv.swirlB.height = diam * 0.82;
        zv.swirlB.rotation = -envTime * 0.85;
        zv.swirlB.alpha = 0.56 * fade;

        zv.ring.tint = bright;
        zv.ring.width = diam * 0.95;
        zv.ring.height = diam * 0.95;
        zv.ring.rotation = envTime * 0.5;
        zv.ring.alpha = (isSilver ? 0.48 : 0.26) * fade;

        zv.core.tint = bright;
        zv.core.width = diam * 0.24;
        zv.core.height = diam * 0.24;
        zv.core.rotation = envTime * 1.2;
        zv.core.alpha = 0.32 * fade;
      }
    }
    for (const [zid, zv] of this.zoneVisuals) {
      if (!activeZoneIds.has(zid)) {
        zv.container.destroy({ children: true });
        this.zoneVisuals.delete(zid);
      }
    }

    // Sceau d'invocation arcanique rotatif lors du déploiement (0.8s)
    if (state.pendingDeploys.length > 0) {
      this.pendingLayer.clear();
      this.pendingDrawn = true;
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
      }
    } else if (this.pendingDrawn) {
      this.pendingLayer.clear();
      this.pendingDrawn = false;
    }

    // Synchronisation des unités, afterimages & micro-ondulations au sol
    this.enqueueActiveSpritesheets(state);
    const activeIds = new Set<string>();
    for (const unit of state.units) {
      activeIds.add(unit.id);
      let handle = this.unitHandles.get(unit.id);
      if (!handle) {
        handle = this.spriteFactory.createUnitVisual(unit);
        this.unitHandles.set(unit.id, handle);
        this.unitsLayer.addChild(handle.container);
      } else {
        this.spriteFactory.refreshUnitTexturesIfReady(handle);
      }
      const unitFrozen = isUnitFrozenByTimeStop(state, unit);
      this.spriteFactory.updateUnitVisual(
        handle,
        unit,
        this.visualTime,
        visualDt,
        unitFrozen
      );

      // Détection de bris de bouclier (ex. Aleix)
      if (handle.prevShieldHp > 0 && unit.shieldHp <= 0 && unit.hp > 0) {
        const rad = handle.def.stats.hitRadius * handle.def.visuals.scale;
        this.vfxLayer.spawnShieldShatter(unit.x, unit.y - rad * 0.8, rad);
      }
      handle.prevShieldHp = unit.shieldHp;
      handle.lastX = unit.x;
      handle.lastY = unit.y;
      handle.lastFacingLeft = unit.facingLeft;

      if (!frozenByHitstop && !unitFrozen) {
        const isAfterimageActive =
          (unit.defId === 'leoy' && isUnitLeoyTimeStop(unit)) ||
          (unit.defId === 'yso' && unit.pounceTimer > 0) ||
          (unit.defId === 'pauwl' && unit.dashTimer > 0);
        if (
          isAfterimageActive &&
          handle.afterimageCooldown <= 0 &&
          handle.mainSprite &&
          handle.mainSprite.texture
        ) {
          handle.afterimageCooldown = 0.065;
          while (this.afterimages.length >= MAX_AFTERIMAGES) {
            const old = this.afterimages.shift();
            old?.sprite.destroy();
          }
          const ghost = new PIXI.Sprite(handle.mainSprite.texture);
          ghost.anchor.copyFrom(handle.mainSprite.anchor);
          ghost.position.set(
            unit.x + handle.body.x,
            unit.y + handle.body.y
          );
          ghost.scale.set(handle.body.scale.x * handle.mainSprite.scale.x, handle.body.scale.y * handle.mainSprite.scale.y);
          ghost.rotation = handle.body.rotation;
          ghost.tint =
            unit.defId === 'leoy'
              ? 0xc084fc
              : unit.defId === 'pauwl'
                ? 0xef4444
                : unit.defId === 'yso' && unit.skinId === 'yso_shadow_panther'
                  ? 0xa855f7
                  : 0xfacc15;
          const maxAlpha = 0.45;
          ghost.alpha = maxAlpha;
          this.afterimageLayer.addChild(ghost);
          this.afterimages.push({ sprite: ghost, age: 0, ttl: 0.24, maxAlpha });
        }

        if (!isStaticUnit(handle.def) && unit.animState === 'walk') {
          const crossedHalfStep =
            (handle.prevWalkPhase < 0.25 && handle.walkPhase >= 0.25) ||
            (handle.prevWalkPhase < 0.75 && handle.walkPhase >= 0.75) ||
            handle.walkPhase < handle.prevWalkPhase;
          if (crossedHalfStep) {
            if (unit.team === 0 && isUnitStealthed(unit)) {
              this.pushGroundRipple(unit.x, unit.y + 4, 10, 0xc084fc, 0.35, 0.45);
            } else if (!isUnitFlying(unit)) {
              if (hasRiver && unit.y >= riverYMin && unit.y <= riverYMax) {
                this.pushGroundRipple(
                  unit.x + (Math.random() - 0.5) * 14,
                  unit.y + 4,
                  9,
                  this.arenaDef.visualTheme.rippleColor,
                  0.42,
                  0.45
                );
              } else if (
                handle.def.feedback?.weight === 'heavy' ||
                handle.def.feedback?.weight === 'colossus' ||
                unit.defId === 'viktor' ||
                unit.defId === 'yso'
              ) {
                const rad = handle.def.feedback?.weight === 'colossus' ? 11 : 7;
                this.pushGroundRipple(unit.x, unit.y + 4, rad, 0xd6d3d1, 0.34, 0.36);
              }
            }
          }
        }
      }
    }

    // Déclenche l'animation 'ult' one-shot d'Antonn lorsqu'il invoque la Foudre de l'Olympe instantanément
    for (const ev of state.fxEvents) {
      if (ev.id <= this.lastRendererFxId) continue;
      this.lastRendererFxId = ev.id;
      if (ev.type === 'lightning_strike' && ev.sourceDefId === 'antonn') {
        let bestUnit: (typeof state.units)[number] | null = null;
        let bestDist = Number.POSITIVE_INFINITY;
        for (const u of state.units) {
          if (u.defId !== 'antonn' || u.team !== ev.team || u.hp <= 0) continue;
          const d = Math.hypot(u.x - ev.x, u.y - ev.y);
          if (d < bestDist) {
            bestDist = d;
            bestUnit = u;
          }
        }
        if (bestUnit) {
          const h = this.unitHandles.get(bestUnit.id);
          if (h) {
            h.lastDirAngle = Math.atan2(ev.y - bestUnit.y, ev.x - bestUnit.x);
            this.spriteFactory.triggerUltCast(h, 0.85);
          }
        }
      } else if (
        ev.type === 'ultimate_activate' &&
        ev.sourceDefId &&
        ev.sourceDefId !== 'tagi' &&
        ev.sourceDefId !== 'saasha' &&
        ev.sourceDefId !== 'pauwl' &&
        ev.sourceDefId !== 'yso'
      ) {
        let bestUnit: (typeof state.units)[number] | null = null;
        let bestDist = Number.POSITIVE_INFINITY;
        for (const u of state.units) {
          if (u.defId !== ev.sourceDefId || u.team !== ev.team || u.hp <= 0) continue;
          // Préfère le lanceur déjà présent à l'écran (évite que le clone de Batys joue 'ult')
          if (u.spawnAge <= 0.05) continue;
          const d = Math.hypot(u.x - ev.x, u.y - ev.y);
          if (d < bestDist) {
            bestDist = d;
            bestUnit = u;
          }
        }
        if (bestUnit) {
          const h = this.unitHandles.get(bestUnit.id);
          if (h) {
            this.spriteFactory.triggerUltCast(h, 0.85);
          }
        }
      }
    }

    // Mise à jour des afterimages
    if (!frozenByHitstop) {
      const nextAfter: AfterimageItem[] = [];
      for (const af of this.afterimages) {
        af.age += dt;
        if (af.age >= af.ttl) {
          af.sprite.destroy();
          continue;
        }
        af.sprite.alpha = af.maxAlpha * (1 - af.age / af.ttl);
        nextAfter.push(af);
      }
      this.afterimages = nextAfter;

      // Mise à jour des ondulations au sol (pas / pont / furtivité)
      if (this.groundRipples.length > 0 || this.envRipplesDrawn) {
        this.envRipplesGfx.clear();
        const nextRipples: GroundRipple[] = [];
        for (const rp of this.groundRipples) {
          rp.age += dt;
          if (rp.age >= rp.ttl) continue;
          const t = rp.age / rp.ttl;
          const rad = rp.r * (0.6 + 0.9 * t);
          this.envRipplesGfx
            .ellipse(rp.x, rp.y, rad, rad * 0.52)
            .stroke({ color: rp.color, width: 1.4, alpha: rp.maxAlpha * (1 - t) });
          nextRipples.push(rp);
        }
        this.groundRipples = nextRipples;
        this.envRipplesDrawn = nextRipples.length > 0;
      }
    }

    // Mise à jour des particules ambiantes d'arène
    if (!isTimeStopped && !frozenByHitstop) {
      for (const m of this.ambientMotes) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.x > ARENA_WIDTH + 10) m.x = -10;
        if (m.x < -10) m.x = ARENA_WIDTH + 10;
        if (m.y > ARENA_HEIGHT + 10) m.y = -10;
        if (m.y < -10) m.y = ARENA_HEIGHT + 10;
        m.sprite.position.set(m.x, m.y);
        m.sprite.alpha = m.baseAlpha * (0.65 + 0.35 * Math.sin(this.visualTime * 2.2 + m.phase));
      }
    }

    // Nuages noirs du volcan (bordures + passages devant l'arène)
    if (this.clouds.length > 0 && !frozenByHitstop) {
      for (const c of this.clouds) {
        if (c.passing) {
          c.x += c.vx * dt;
          if (c.x > ARENA_WIDTH + 190) c.x = -230;
        } else {
          c.x = c.baseX + Math.sin(this.visualTime * 0.35 + c.phase) * 14;
        }
        c.gfx.position.set(c.x, c.y + Math.sin(this.visualTime * 0.5 + c.phase) * 5);
      }
    }

    // Voile Vide Statique + onde radiale (arrêt du temps de Léoy)
    if (isTimeStopped && state.timeStop) {
      this.timeStopOverlay.clear();
      this.timeStopDrawn = true;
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

      if (this.timeStopExpand < 1) {
        const waveR = this.timeStopExpand * 720;
        const waveAlpha = (1 - this.timeStopExpand) * 0.85;
        this.timeStopOverlay
          .circle(this.timeStopOrigin.x, this.timeStopOrigin.y, waveR)
          .stroke({ color: 0xc084fc, width: 8, alpha: waveAlpha })
          .circle(this.timeStopOrigin.x, this.timeStopOrigin.y, waveR * 0.86)
          .stroke({ color: 0xfacc15, width: 3.5, alpha: waveAlpha * 0.9 });
      }
    } else {
      if (this.timeStopDrawn) {
        this.timeStopOverlay.clear();
        this.timeStopDrawn = false;
      }
      this.timeStopOverlay.visible = false;
    }

    for (const [id, handle] of this.unitHandles) {
      if (!activeIds.has(id)) {
        // Projection de mort cartoon (ou animation de mort 3D dédiée si disponible) — pas pour les bâtiments statiques
        if (!frozenByHitstop && !handle.isFadingOut && !isStaticUnit(handle.def) && handle.container.alpha > 0.05) {
          while (this.deathGhosts.length >= MAX_DEATH_GHOSTS) {
            const old = this.deathGhosts.shift();
            old?.display.destroy({ children: true });
          }
          const deathFrames =
            handle.spritesheet?.animations[`death_${handle.lastAngleKey}`] ??
            handle.spritesheet?.animations['death_S'];

          if (deathFrames && deathFrames.length > 0) {
            const ghostContainer = new PIXI.Container();
            ghostContainer.position.set(handle.lastX, handle.lastY);
            const sp = new PIXI.Sprite(deathFrames[0]);
            sp.anchor.set(0.5, handle.sheetAnchorY);
            sp.scale.set(handle.sheetScale * handle.lastFlipX, handle.sheetScale);
            ghostContainer.addChild(sp);
            this.deathGhostsLayer.addChild(ghostContainer);
            this.deathGhosts.push({
              display: ghostContainer,
              vx: 0,
              vy: 0,
              spin: 0,
              age: 0,
              ttl: 0.95,
              maxAlpha: 1,
              frames: deathFrames,
              sprite: sp,
            });
          } else {
            const ghostContainer = new PIXI.Container();
            ghostContainer.position.set(handle.lastX, handle.lastY);
            if (handle.mainSprite && handle.mainSprite.texture) {
              const sp = new PIXI.Sprite(handle.mainSprite.texture);
              sp.anchor.copyFrom(handle.mainSprite.anchor);
              sp.scale.copyFrom(handle.mainSprite.scale);
              if (handle.lastFacingLeft) sp.scale.x *= -1;
              sp.tint = 0xffffff;
              ghostContainer.addChild(sp);
            } else {
              const r = handle.def.stats.hitRadius * handle.def.visuals.scale;
              const g = new PIXI.Graphics();
              g.circle(0, -r * 0.75, r)
                .fill({ color: 0xfef08a })
                .stroke({ color: INK, width: 2 });
              ghostContainer.addChild(g);
            }
            this.deathGhostsLayer.addChild(ghostContainer);
            const dir = handle.lastFacingLeft ? 1 : -1;
            this.deathGhosts.push({
              display: ghostContainer,
              vx: dir * (48 + Math.random() * 28),
              vy: -88,
              spin: dir * 7.5,
              age: 0,
              ttl: 0.28,
              maxAlpha: 0.88,
            });
          }
        }

        this.unitsLayer.removeChild(handle.container);
        handle.container.destroy({ children: true });
        this.unitHandles.delete(id);
      }
    }

    // Mise à jour des fantômes d'éjection de mort
    if (!frozenByHitstop) {
      const nextDeathGhosts: DeathGhost[] = [];
      for (const dg of this.deathGhosts) {
        dg.age += dt;
        if (dg.age >= dg.ttl) {
          dg.display.destroy({ children: true });
          continue;
        }
        const t = dg.age / dg.ttl;
        if (dg.frames && dg.sprite) {
          const animT = Math.min(1, t / 0.75);
          const frameIdx = Math.min(
            dg.frames.length - 1,
            Math.floor(animT * dg.frames.length)
          );
          if (dg.sprite.texture !== dg.frames[frameIdx]) {
            dg.sprite.texture = dg.frames[frameIdx];
          }
          dg.display.alpha = t > 0.75 ? dg.maxAlpha * (1 - (t - 0.75) / 0.25) : dg.maxAlpha;
        } else {
          dg.vy += 360 * dt;
          dg.display.x += dg.vx * dt;
          dg.display.y += dg.vy * dt;
          dg.display.rotation += dg.spin * dt;
          dg.display.scale.set(1 + t * 0.14, Math.max(0.35, 1 - t * 0.55));
          dg.display.alpha = dg.maxAlpha * (1 - t);
        }
        nextDeathGhosts.push(dg);
      }
      this.deathGhosts = nextDeathGhosts;
    }

    // Aperçu d'aggro tactique et courbe de pose pendant le drag
    this.aggroPreviewGfx.clear();
    if (this.deployOverlay.visible) {
      this.deployOverlay.alpha = 0.88 + 0.12 * Math.sin(this.visualTime * 6);
    }
    if (
      this.previewActive &&
      this.previewCardId &&
      this.previewPos &&
      isInsideDeployZone(0, this.previewPos.x, this.previewPos.y, this.arenaId)
    ) {
      const pDef = getCharacterDef(this.previewCardId);
      const px = this.previewPos.x;
      const py = this.previewPos.y;
      const startX = ARENA_WIDTH * 0.5;
      const startY = ARENA_HEIGHT;
      const ctrlX = (startX + px) * 0.5;
      const ctrlY = Math.min(startY, py) - 24;

      this.aggroPreviewGfx
        .moveTo(startX, startY)
        .quadraticCurveTo(ctrlX, ctrlY, px, py)
        .stroke({ color: 0x0ac8b9, width: 2.2, alpha: 0.24 });

      const pulse = 0.92 + 0.08 * Math.sin(this.visualTime * 10);
      const targetsFilter = pDef.targeting.targets;
      if (targetsFilter !== 'buildings') {
        const candidates: Array<{ x: number; y: number; dist: number }> = [];
        for (const u of state.units) {
          if (u.team !== 1 || u.hp <= 0 || isUnitStealthed(u)) continue;
          const uDef = getCharacterDef(u.defId);
          if (targetsFilter === 'ground' && isUnitFlying(u)) continue;
          if (targetsFilter === 'air' && !isUnitFlying(u)) continue;

          const dist = Math.hypot(u.x - px, u.y - py);
          if (dist <= pDef.stats.aggroRadius + uDef.stats.hitRadius) {
            const inAttackRange = dist <= pDef.stats.range + uDef.stats.hitRadius;
            const ringCol = inAttackRange ? 0xfacc15 : 0x0ac8b9;
            const ringR = (uDef.stats.hitRadius * uDef.visuals.scale + 7) * pulse;
            this.aggroPreviewGfx
              .ellipse(u.x, u.y + 4, ringR, ringR * 0.54)
              .stroke({ color: ringCol, width: inAttackRange ? 2.4 : 1.8, alpha: 0.85 });
            candidates.push({ x: u.x, y: u.y, dist });
          }
        }
        candidates.sort((a, b) => a.dist - b.dist);
        for (let i = 0; i < Math.min(2, candidates.length); i++) {
          const c = candidates[i]!;
          this.aggroPreviewGfx
            .moveTo(px, py)
            .lineTo(c.x, c.y)
            .stroke({ color: 0xfacc15, width: 1.5, alpha: 0.35 });
        }
      }

      if (pDef.behaviors?.healRange) {
        const healR = pDef.behaviors.healRange;
        for (const u of state.units) {
          if (u.team !== 0 || u.hp <= 0 || u.hp >= u.maxHp) continue;
          const uDef = getCharacterDef(u.defId);
          if (Math.hypot(u.x - px, u.y - py) <= healR + uDef.stats.hitRadius) {
            const ringR = (uDef.stats.hitRadius * uDef.visuals.scale + 7) * pulse;
            this.aggroPreviewGfx
              .ellipse(u.x, u.y + 4, ringR, ringR * 0.54)
              .stroke({ color: 0x34d399, width: 2.2, alpha: 0.85 });
          }
        }
      }

      if (pDef.behaviors?.allyAuraAttackSpeed) {
        const auraR = pDef.behaviors.allyAuraAttackSpeed.radius ?? pDef.stats.range;
        for (const u of state.units) {
          if (u.team !== 0 || u.hp <= 0) continue;
          const uDef = getCharacterDef(u.defId);
          if (Math.hypot(u.x - px, u.y - py) <= auraR + uDef.stats.hitRadius) {
            const ringR = (uDef.stats.hitRadius * uDef.visuals.scale + 7) * pulse;
            this.aggroPreviewGfx
              .ellipse(u.x, u.y + 4, ringR, ringR * 0.54)
              .stroke({ color: 0x38bdf8, width: 2.2, alpha: 0.88 });
            this.aggroPreviewGfx
              .moveTo(px, py)
              .lineTo(u.x, u.y)
              .stroke({ color: 0x38bdf8, width: 1.5, alpha: 0.35 });
          }
        }
      }
    }

    // VFX + hitstop + micro screen-shake + micro-zoom + flash ciel
    const tVfx0 = performance.now();
    const vfxRes = this.vfxLayer.update(state, dt, frozenByHitstop);
    this.lastVfxMs = performance.now() - tVfx0;
    if (vfxRes.hitstopSec > 0) {
      this.hitstopTimer = Math.max(this.hitstopTimer, vfxRes.hitstopSec);
    }

    this.skyFlashOverlay.clear();
    if (vfxRes.skyFlashAlpha > 0.01) {
      this.skyFlashOverlay.visible = true;
      this.skyFlashOverlay
        .rect(0, 0, ARENA_WIDTH, ARENA_HEIGHT)
        .fill({ color: 0xe0f2fe, alpha: vfxRes.skyFlashAlpha * 0.55 });
    } else {
      this.skyFlashOverlay.visible = false;
    }

    const effectiveScaleX = this.worldScaleX * (1 + vfxRes.zoomPunch);
    const effectiveScaleY = this.worldScaleY * (1 + vfxRes.zoomPunch);
    const zoomShiftX = ARENA_WIDTH * (effectiveScaleX - this.worldScaleX) * 0.5;
    const zoomShiftY = ARENA_HEIGHT * (effectiveScaleY - this.worldScaleY) * 0.5;
    this.world.scale.set(effectiveScaleX, effectiveScaleY);
    this.world.position.set(
      this.worldOffsetX - zoomShiftX + vfxRes.shakeX * effectiveScaleX,
      this.worldOffsetY - zoomShiftY + vfxRes.shakeY * effectiveScaleY
    );
  }

  private initClouds(): void {
    for (const c of this.clouds) c.gfx.destroy();
    this.clouds = [];
    for (const zv of this.zoneVisuals.values()) {
      zv.container.destroy({ children: true });
    }
    this.zoneVisuals.clear();
    if (this.arenaDef.id !== 'volcano_caldera') return;

    const blobs: Array<[number, number, number]> = [
      [-44, 8, 30],
      [-14, -8, 40],
      [24, 2, 36],
      [56, 12, 26],
      [8, 18, 34],
    ];
    const make = (scale: number, alpha: number): PIXI.Graphics => {
      const g = new PIXI.Graphics();
      for (const [bx, by, br] of blobs) {
        g.circle(bx * scale, by * scale + 5, br * scale).fill({ color: 0x0c0a09 });
      }
      for (const [bx, by, br] of blobs) {
        g.circle(bx * scale, by * scale, br * scale).fill({ color: 0x292524 });
      }
      g.alpha = alpha;
      this.cloudsLayer.addChild(g);
      return g;
    };

    // Nuages denses sur les bords gauche / droit
    for (let i = 0; i < 12; i++) {
      const left = i % 2 === 0;
      const baseX = left ? -6 + (i % 3) * 14 : ARENA_WIDTH + 6 - (i % 3) * 14;
      const y = 30 + (i / 12) * (ARENA_HEIGHT - 60) + (i % 3) * 10;
      const g = make(1.05 + (i % 3) * 0.2, 0.62);
      this.clouds.push({ gfx: g, baseX, x: baseX, y, vx: 0, phase: i * 1.7, passing: false });
    }

    // Nuages qui traversent l'arène et gênent la vue
    for (let i = 0; i < 4; i++) {
      const g = make(1.5 + (i % 2) * 0.5, 0.42);
      const x = -200 + i * 190;
      this.clouds.push({
        gfx: g,
        baseX: x,
        x,
        y: 140 + i * 175,
        vx: 10 + i * 3,
        phase: i * 2.3,
        passing: true,
      });
    }
  }

  private renderPortals(
    portals: readonly { id: string; pairId: string; x: number; y: number; radius: number; remaining: number; duration: number }[],
    envTime: number
  ): void {
    if (portals.length === 0) {
      if (this.portalsDrawn) {
        this.portalsLayer.clear();
        this.portalsDrawn = false;
      }
      return;
    }
    this.portalsLayer.clear();
    this.portalsDrawn = true;
    for (const p of portals) {
      const age = p.duration - p.remaining;
      const fade = Math.max(0, Math.min(1, age / 0.6, p.remaining / 0.8));
      const rx = p.radius;
      const ry = p.radius * 0.62;
      const spin = envTime * 3.2;
      this.portalsLayer
        .ellipse(p.x, p.y + 4, rx + 6, ry + 5)
        .fill({ color: 0x120a2e, alpha: 0.7 * fade })
        .stroke({ color: INK, width: 4, alpha: fade })
        .ellipse(p.x, p.y + 4, rx, ry)
        .stroke({ color: 0xa855f7, width: 3, alpha: 0.95 * fade })
        .ellipse(p.x, p.y + 4, rx * 0.64, ry * 0.64)
        .fill({ color: 0x0ac8b9, alpha: 0.22 * fade })
        .stroke({ color: 0x0ac8b9, width: 2, alpha: 0.9 * fade });
      for (let k = 0; k < 4; k++) {
        const a = spin + (Math.PI / 2) * k;
        this.portalsLayer
          .circle(p.x + Math.cos(a) * rx * 0.82, p.y + 4 + Math.sin(a) * ry * 0.82, 2.6)
          .fill({ color: 0xfef08a, alpha: 0.9 * fade });
      }
    }
  }

  private renderHazards(
    hazards: readonly ArenaHazardState[],
    envTime: number,
    state: GameState
  ): void {
    const hasGuardShield =
      state.pveState?.kind === 'base_assault' &&
      (state.pveState.guardRelicsRemaining ?? 0) > 0 &&
      state.towers[1].hp > 0;
    if (hazards.length === 0 && !hasGuardShield) {
      if (this.hazardsDrawn) {
        this.hazardsLayer.clear();
        this.hazardsDrawn = false;
      }
      if (this.seenTelegraphHazardIds.size > 0) {
        this.seenTelegraphHazardIds.clear();
      }
      return;
    }
    this.hazardsLayer.clear();
    this.hazardsDrawn = true;
    const activeTelegraphs = new Set<string>();

    // Ambiance visuelle de tempête de sable dynamique dans le désert
    if (
      this.arenaDef.id === 'desert_ruins' &&
      hazards.some(
        (h) =>
          h.phase === 'active' &&
          (h.kind === 'sandstorm' || h.kind === 'sand_tornado' || h.kind === 'sand_gust')
      )
    ) {
      const hazePulse = 0.06 + 0.03 * Math.sin(envTime * 2.4);
      this.hazardsLayer
        .rect(0, 0, ARENA_WIDTH, ARENA_HEIGHT)
        .fill({ color: 0xd97706, alpha: hazePulse });

      for (let i = 0; i < 14; i++) {
        const speed = 260 + (i % 4) * 55;
        const sx = ((envTime * speed + i * 117) % (ARENA_WIDTH + 160)) - 80;
        const sy = ((envTime * 72 + i * 67) % ARENA_HEIGHT);
        const len = 42 + (i % 3) * 22;
        this.hazardsLayer
          .moveTo(sx, sy)
          .lineTo(sx + len, sy + len * 0.24)
          .stroke({ color: 0xfde68a, width: 2.0, alpha: 0.24 });
      }
    }

    // Sceau Solaire de la Grande Pyramide relié aux Obélisques gardiens
    if (
      state.pveState?.kind === 'base_assault' &&
      (state.pveState.guardRelicsRemaining ?? 0) > 0 &&
      state.towers[1].hp > 0
    ) {
      const pyr = state.towers[1];
      const pulse = 0.72 + 0.28 * Math.sin(envTime * 4.5);
      const shieldR = pyr.radius + 18;
      this.hazardsLayer
        .circle(pyr.x, pyr.y, shieldR)
        .fill({ color: 0xfacc15, alpha: 0.11 * pulse })
        .stroke({ color: INK, width: 4.5, alpha: 0.7 })
        .circle(pyr.x, pyr.y, shieldR)
        .stroke({ color: 0xfef08a, width: 2.5, alpha: 0.9 * pulse });

      for (const u of state.units) {
        if (u.team !== 1 || !u.isBoss || u.hp <= 0) continue;
        this.hazardsLayer
          .moveTo(u.x, u.y - 24)
          .lineTo(pyr.x, pyr.y)
          .stroke({ color: 0xf59e0b, width: 6, alpha: 0.35 * pulse })
          .moveTo(u.x, u.y - 24)
          .lineTo(pyr.x, pyr.y)
          .stroke({ color: 0xfef08a, width: 2.4, alpha: 0.85 * pulse });
      }
    }

    for (const h of hazards) {
      const total = Math.max(0.1, h.duration);
      const progress = Math.max(0, Math.min(1, 1 - h.remaining / total));
      const colorMap = {
        lava_surge: { main: 0xf97316, accent: 0xfef08a },
        meteor_strike: { main: 0xef4444, accent: 0xfacc15 },
        frost_storm: { main: 0x38bdf8, accent: 0xe0f2fe },
        arcane_lightning: { main: 0xa855f7, accent: 0x0ac8b9 },
        boss_slam: { main: 0xef4444, accent: 0xfacc15 },
        rock_rain: { main: 0x78716c, accent: 0xf59e0b },
        sandstorm: { main: 0xd97706, accent: 0xfde68a },
        cannon_barrage: { main: 0xef4444, accent: 0xf59e0b },
        tidal_wave: { main: 0x0284c7, accent: 0x67e8f9 },
        whirlpool: { main: 0x0e7490, accent: 0x22d3ee },
        abyss_geyser: { main: 0x0284c7, accent: 0xe0f2fe },
        ink_cloud: { main: 0x1e1b4b, accent: 0xc084fc },
        tentacle_whip: { main: 0x9f1239, accent: 0xfb7185 },
        sand_tornado: { main: 0xd97706, accent: 0xfef08a },
        sand_gust: { main: 0xb45309, accent: 0xfde68a },
        toxic_spore_cloud: { main: 0x65a30d, accent: 0xc084fc },
        root_eruption: { main: 0x4d7c0f, accent: 0xa3e635 },
        eclipse_mist: { main: 0x3b0764, accent: 0xa855f7 },
        shadow_rift: { main: 0x581c87, accent: 0xf43f5e },
        blizzard_gust: { main: 0x0284c7, accent: 0xe0f2fe },
      } as const;
      const palette = colorMap[h.kind];

      if (h.phase === 'telegraph') {
        activeTelegraphs.add(h.id);
        if (!this.seenTelegraphHazardIds.has(h.id)) {
          this.seenTelegraphHazardIds.add(h.id);
          audioEngine.playHazardTelegraph(h.x, h.kind);
        }
        if (h.kind === 'sand_tornado') {
          continue;
        }

        const pulse = 0.72 + 0.28 * Math.sin(envTime * 12);
        if (h.shape === 'circle') {
          this.hazardsLayer
            .circle(h.x, h.y, h.radius)
            .fill({ color: palette.main, alpha: 0.14 + progress * 0.16 })
            .stroke({ color: INK, width: 4.5, alpha: 0.85 })
            .circle(h.x, h.y, h.radius)
            .stroke({ color: palette.accent, width: 2.5, alpha: pulse });

          this.hazardsLayer
            .circle(h.x, h.y, Math.max(6, h.radius * progress))
            .fill({ color: palette.accent, alpha: 0.18 })
            .stroke({ color: palette.main, width: 2, alpha: 0.9 });

          if (h.kind === 'rock_rain') {
            const fallY = h.y - (1 - progress) * 210;
            const rockR = 11 + progress * 9;
            this.hazardsLayer
              .poly([
                h.x - rockR * 0.85,
                fallY - rockR * 0.35,
                h.x - rockR * 0.2,
                fallY - rockR * 0.95,
                h.x + rockR * 0.78,
                fallY - rockR * 0.55,
                h.x + rockR * 0.95,
                fallY + rockR * 0.25,
                h.x + rockR * 0.18,
                fallY + rockR * 0.85,
                h.x - rockR * 0.72,
                fallY + rockR * 0.5,
              ])
              .fill({ color: 0x57534e, alpha: 0.95 })
              .stroke({ color: INK, width: 2.5, alpha: 0.95 })
              .poly([
                h.x - rockR * 0.2,
                fallY - rockR * 0.85,
                h.x + rockR * 0.65,
                fallY - rockR * 0.45,
                h.x + rockR * 0.1,
                fallY - rockR * 0.05,
              ])
              .fill({ color: 0xa8a29e, alpha: 0.9 })
              .poly([
                h.x - rockR * 0.1,
                fallY - rockR * 0.4,
                h.x + rockR * 0.28,
                fallY - rockR * 0.1,
                h.x,
                fallY + rockR * 0.32,
              ])
              .fill({ color: 0x38bdf8, alpha: 0.88 });
          } else if (h.kind === 'cannon_barrage') {
            const fallY = h.y - (1 - progress) * 230;
            const ballR = 8 + progress * 6;
            this.hazardsLayer
              .circle(h.x, fallY, ballR)
              .fill({ color: 0x1e293b, alpha: 0.96 })
              .stroke({ color: INK, width: 2.5, alpha: 0.95 })
              .circle(h.x - ballR * 0.28, fallY - ballR * 0.28, ballR * 0.35)
              .fill({ color: 0xf97316, alpha: 0.85 });
          }
        } else if (h.kind === 'tidal_wave') {
          const left = h.x - h.width * 0.5;
          const top = h.y - h.height * 0.5;
          const bot = top + h.height;
          const samples = 12;

          // Undulating abyssal warning band
          const bandPts: number[] = [];
          for (let i = 0; i <= samples; i++) {
            const x = left + (h.width * i) / samples;
            const wave = Math.sin(envTime * 7 + i * 0.85) * 4;
            bandPts.push(x, top + wave);
          }
          for (let i = samples; i >= 0; i--) {
            const x = left + (h.width * i) / samples;
            const wave = Math.sin(envTime * 7 + i * 0.85 + 1.3) * 4;
            bandPts.push(x, bot + wave);
          }
          this.hazardsLayer
            .poly(bandPts)
            .fill({ color: 0x082f49, alpha: 0.16 + progress * 0.16 })
            .stroke({ color: INK, width: 4, alpha: 0.85 })
            .poly(bandPts)
            .stroke({ color: 0x22d3ee, width: 2.5, alpha: pulse });

          // Subtle animated southward current ribbons
          for (let r = 0; r < 6; r++) {
            const rx = left + 28 + ((h.width - 56) * r) / 5;
            const ryOff = (envTime * 110 + r * 37) % Math.max(24, h.height - 46);
            this.hazardsLayer
              .moveTo(rx, top + 10 + ryOff)
              .lineTo(rx + Math.sin(envTime * 6 + r) * 5, top + 40 + ryOff)
              .stroke({ color: 0x38bdf8, width: 2.2, alpha: 0.28, cap: 'round' });
          }

          // 3 columns × 2 rows of scrolling cyan + pale-gold southward wave chevrons
          for (let col = 0; col < 3; col++) {
            const cx = left + h.width * (0.2 + col * 0.3);
            for (let row = 0; row < 2; row++) {
              const rawY = (row * (h.height * 0.5) + envTime * 115) % Math.max(20, h.height);
              const cy = top + rawY;
              const edgeFade = Math.min(1, Math.min(rawY / 28, (h.height - rawY) / 28));
              this.hazardsLayer
                .moveTo(cx - 26, cy - 8)
                .lineTo(cx, cy + 9)
                .lineTo(cx + 26, cy - 8)
                .stroke({ color: 0x22d3ee, width: 5.5, alpha: 0.38 * edgeFade, cap: 'round', join: 'round' })
                .moveTo(cx - 22, cy - 7)
                .lineTo(cx, cy + 8)
                .lineTo(cx + 22, cy - 7)
                .stroke({ color: 0xfef08a, width: 2.4, alpha: 0.85 * edgeFade, cap: 'round', join: 'round' });
            }
          }

          // Growing pre-break foam swell along the top edge
          const foamCount = 12;
          for (let i = 0; i <= foamCount; i++) {
            const fx = left + 8 + ((h.width - 16) * i) / foamCount;
            const fy = top + 6 + Math.sin(envTime * 14 + i * 1.1) * (3 + progress * 3);
            const fr = (6 + progress * 11) * (0.8 + 0.2 * Math.sin(envTime * 12 + i));
            this.hazardsLayer
              .ellipse(fx, fy, fr * 1.5, fr * 0.72)
              .fill({ color: i % 2 === 0 ? 0xf0f9ff : 0xbae6fd, alpha: 0.28 + progress * 0.56 });
          }
        } else {
          const left = h.x - h.width * 0.5;
          const top = h.y - h.height * 0.5;
          this.hazardsLayer
            .roundRect(left, top, h.width, h.height, 10)
            .fill({ color: palette.main, alpha: 0.14 + progress * 0.18 })
            .stroke({ color: INK, width: 4, alpha: 0.85 })
            .roundRect(left, top, h.width, h.height, 10)
            .stroke({ color: palette.accent, width: 2.5, alpha: pulse });

          const fillH = Math.max(8, h.height * progress);
          this.hazardsLayer
            .roundRect(left + 4, h.y - fillH * 0.5, h.width - 8, fillH, 6)
            .fill({ color: palette.accent, alpha: 0.18 });

          if (h.kind === 'sand_gust' || h.kind === 'blizzard_gust') {
            const chevronCol = h.kind === 'blizzard_gust' ? 0xe0f2fe : 0xfef08a;
            for (let row = -1; row <= 1; row++) {
              const cy = h.y + row * (h.height * 0.28);
              this.hazardsLayer
                .moveTo(h.x - 28, cy - 8)
                .lineTo(h.x, cy + 8)
                .lineTo(h.x + 28, cy - 8)
                .stroke({ color: chevronCol, width: 3, alpha: 0.78 * pulse });
            }
          }
        }
      } else if (h.phase === 'active') {
        if (h.kind === 'sand_tornado') {
          continue;
        }
        const lifeNorm = Math.max(0, Math.min(1, h.remaining / total));
        const fade = lifeNorm < 0.25 ? lifeNorm / 0.25 : 1;

        if (h.shape === 'circle') {
          this.hazardsLayer
            .circle(h.x, h.y, h.radius)
            .fill({ color: palette.main, alpha: 0.24 * fade })
            .stroke({ color: INK, width: 3.5, alpha: 0.75 * fade })
            .circle(h.x, h.y, h.radius)
            .stroke({ color: palette.accent, width: 2.2, alpha: 0.88 * fade });

          if (h.kind === 'frost_storm' || h.kind === 'sandstorm') {
            const speckColor = h.kind === 'sandstorm' ? 0xfef08a : 0xffffff;
            for (let k = 0; k < 10; k++) {
              const a = envTime * (h.kind === 'sandstorm' ? 3.8 : 2.8) + (Math.PI * 2 * k) / 10;
              const dist = h.radius * (0.32 + (k % 3) * 0.22);
              const fx = h.x + Math.cos(a) * dist;
              const fy = h.y + Math.sin(a) * dist;
              this.hazardsLayer
                .circle(fx, fy, h.kind === 'sandstorm' ? 3.0 : 2.5)
                .fill({ color: speckColor, alpha: 0.85 * fade });
            }
          } else if (h.kind === 'whirlpool') {
            for (let ring = 0; ring < 3; ring++) {
              const r = h.radius * (0.35 + ring * 0.28);
              this.hazardsLayer
                .circle(h.x, h.y, r)
                .stroke({ color: 0x67e8f9, width: 2.0, alpha: 0.65 * fade });
            }
            for (let k = 0; k < 8; k++) {
              const a = -envTime * 4.5 + (Math.PI * 2 * k) / 8;
              const d = h.radius * (0.25 + ((k * 0.23 + envTime * 0.4) % 0.65));
              this.hazardsLayer
                .circle(h.x + Math.cos(a) * d, h.y + Math.sin(a) * d, 3.2)
                .fill({ color: 0xe0f2fe, alpha: 0.88 * fade });
            }
          } else if (h.kind === 'ink_cloud') {
            this.hazardsLayer
              .circle(h.x, h.y, h.radius * 0.72)
              .fill({ color: 0x090d16, alpha: 0.52 * fade });
            for (let k = 0; k < 6; k++) {
              const a = envTime * 1.4 + (Math.PI * 2 * k) / 6;
              const d = h.radius * (0.35 + (k % 2) * 0.28);
              this.hazardsLayer
                .circle(h.x + Math.cos(a) * d, h.y + Math.sin(a) * d, 5.5)
                .fill({ color: 0x7e22ce, alpha: 0.65 * fade })
                .stroke({ color: INK, width: 1.5, alpha: 0.7 * fade });
            }
          } else if (h.kind === 'toxic_spore_cloud') {
            this.hazardsLayer
              .circle(h.x, h.y, h.radius * 0.78)
              .fill({ color: 0x365314, alpha: 0.34 * fade });
            for (let k = 0; k < 7; k++) {
              const a = envTime * 1.6 + (Math.PI * 2 * k) / 7;
              const d = h.radius * (0.28 + (k % 3) * 0.22);
              const sx = h.x + Math.cos(a) * d;
              const sy = h.y + Math.sin(a) * d * 0.82;
              this.hazardsLayer
                .circle(sx, sy, 5.2 + (k % 2) * 1.8)
                .fill({ color: k % 2 === 0 ? 0xa3e635 : 0xc084fc, alpha: 0.72 * fade })
                .stroke({ color: INK, width: 1.4, alpha: 0.7 * fade });
            }
          } else if (h.kind === 'eclipse_mist') {
            this.hazardsLayer
              .circle(h.x, h.y, h.radius * 0.8)
              .fill({ color: 0x1e1b4b, alpha: 0.44 * fade });
            for (let k = 0; k < 7; k++) {
              const a = -envTime * 1.9 + (Math.PI * 2 * k) / 7;
              const d = h.radius * (0.28 + (k % 3) * 0.22);
              this.hazardsLayer
                .circle(h.x + Math.cos(a) * d, h.y + Math.sin(a) * d * 0.82, 5.4)
                .fill({ color: k % 2 === 0 ? 0xa855f7 : 0x6366f1, alpha: 0.7 * fade })
                .stroke({ color: INK, width: 1.3, alpha: 0.7 * fade });
            }
          } else if (h.kind === 'root_eruption') {
            for (let k = 0; k < 6; k++) {
              const a = (Math.PI * 2 * k) / 6 + 0.3;
              this.hazardsLayer
                .moveTo(h.x, h.y)
                .lineTo(h.x + Math.cos(a) * h.radius * 0.85, h.y + Math.sin(a) * h.radius * 0.72)
                .stroke({ color: 0xa3e635, width: 4 * fade, alpha: 0.9 * fade, cap: 'round' });
            }
          } else if (h.kind === 'shadow_rift') {
            this.hazardsLayer
              .circle(h.x, h.y, h.radius * 0.65)
              .fill({ color: 0x090414, alpha: 0.7 * fade });
            for (let k = 0; k < 4; k++) {
              const a = (Math.PI * k) / 4 + 0.2;
              this.hazardsLayer
                .moveTo(h.x - Math.cos(a) * h.radius * 0.85, h.y - Math.sin(a) * h.radius * 0.85)
                .lineTo(h.x + Math.cos(a) * h.radius * 0.85, h.y + Math.sin(a) * h.radius * 0.85)
                .stroke({ color: 0xf43f5e, width: 3.2 * fade, alpha: 0.92 * fade });
            }
          }
        } else if (h.kind === 'tidal_wave') {
          const left = h.x - h.width * 0.5;
          const top = h.y - h.height * 0.5;
          const sweepProgress = Math.max(0, Math.min(1, 1 - h.remaining / total));
          const eased = 1 - Math.pow(1 - sweepProgress, 3);
          const crestY = top + 16 + eased * Math.max(24, h.height - 28);
          const wakeH = Math.max(14, crestY - top);

          // Swept turbulent foam wake from top down to crestY
          this.hazardsLayer
            .roundRect(left, top, h.width, wakeH, 10)
            .fill({ color: 0x0284c7, alpha: 0.3 * fade });

          for (let r = 0; r < 8; r++) {
            const rx = left + 22 + ((h.width - 44) * r) / 7;
            const sy = top + 8 + ((r * 23) % Math.max(12, Math.floor(wakeH * 0.6)));
            this.hazardsLayer
              .moveTo(rx, sy)
              .lineTo(rx + Math.sin(envTime * 7 + r) * 8, crestY - 12)
              .stroke({
                color: r % 2 === 0 ? 0xbae6fd : 0x67e8f9,
                width: r % 2 === 0 ? 2.8 : 2.0,
                alpha: 0.48 * fade,
                cap: 'round',
              });
          }

          for (let k = 0; k < 5; k++) {
            const ex = left + 48 + ((h.width - 96) * k) / 4 + Math.sin(envTime * 5 + k) * 10;
            const ey = Math.max(top + 12, crestY - 28 - (k % 2) * 24);
            this.hazardsLayer
              .ellipse(ex, ey, 16, 7)
              .stroke({ color: 0x67e8f9, width: 1.8, alpha: 0.42 * fade });
          }

          // Full-width sweeping cel-shaded tsunami crest
          const cols = 12;
          const spanLeft = left - 8;
          const spanRight = left + h.width + 8;
          const sampleX = (i: number) => spanLeft + ((spanRight - spanLeft) * i) / cols;
          const sampleBow = (i: number) => {
            const u = (i / cols) * 2 - 1;
            return (1 - u * u) * 16;
          };
          const sampleChop = (i: number) => Math.sin(envTime * 16 + i * 1.2) * 4.5;

          // Trough shadow
          const shPts: number[] = [];
          for (let i = 0; i <= cols; i++) {
            shPts.push(sampleX(i), crestY + sampleBow(i) + 8);
          }
          for (let i = cols; i >= 0; i--) {
            shPts.push(sampleX(i), crestY + sampleBow(i) + 26);
          }
          this.hazardsLayer.poly(shPts).fill({ color: 0x041521, alpha: 0.36 * fade });

          // Multi-tiered ocean wave body
          const basePts: number[] = [];
          for (let i = 0; i <= cols; i++) {
            basePts.push(sampleX(i), crestY + sampleBow(i) - 36 + sampleChop(i) * 0.4);
          }
          for (let i = cols; i >= 0; i--) {
            basePts.push(sampleX(i), crestY + sampleBow(i) + 12);
          }
          this.hazardsLayer
            .poly(basePts)
            .fill({ color: 0x0c4a6e, alpha: 0.9 * fade })
            .stroke({ color: INK, width: 3.2, alpha: fade });

          const midPts: number[] = [];
          for (let i = 0; i <= cols; i++) {
            midPts.push(sampleX(i), crestY + sampleBow(i) - 26 + sampleChop(i) * 0.55);
          }
          for (let i = cols; i >= 0; i--) {
            midPts.push(sampleX(i), crestY + sampleBow(i) + 6);
          }
          this.hazardsLayer.poly(midPts).fill({ color: 0x0ea5e9, alpha: 0.88 * fade });

          const innerPts: number[] = [];
          for (let i = 0; i <= cols; i++) {
            innerPts.push(sampleX(i), crestY + sampleBow(i) - 14 + sampleChop(i) * 0.7);
          }
          for (let i = cols; i >= 0; i--) {
            innerPts.push(sampleX(i), crestY + sampleBow(i) + 1);
          }
          this.hazardsLayer.poly(innerPts).fill({ color: 0x22d3ee, alpha: 0.74 * fade });

          // 12 overlapping sculpted cartoon foam billows + leaping spray streaks
          for (let i = 0; i <= cols; i++) {
            const fx = sampleX(i);
            const fy = crestY + sampleBow(i) + sampleChop(i) - 4;
            const fr = 12 + (i % 2) * 3.5;
            this.hazardsLayer
              .ellipse(fx, fy + 2, fr * 1.45, fr * 0.72)
              .fill({ color: 0xbae6fd, alpha: 0.94 * fade })
              .stroke({ color: INK, width: 2.0, alpha: fade })
              .ellipse(fx - fr * 0.14, fy - fr * 0.2, fr * 1.12, fr * 0.52)
              .fill({ color: 0xf8fafc, alpha: 0.97 * fade });
            if (i % 2 === 1 && i < cols) {
              const sprayLen = 14 + (i % 3) * 6;
              const u = (i / cols) * 2 - 1;
              this.hazardsLayer
                .moveTo(fx, fy + 4)
                .lineTo(fx + u * 10, fy + 4 + sprayLen)
                .stroke({ color: 0xe0f2fe, width: 2.4, alpha: 0.82 * fade, cap: 'round' });
            }
          }
        } else {
          const left = h.x - h.width * 0.5;
          const top = h.y - h.height * 0.5;
          this.hazardsLayer
            .roundRect(left, top, h.width, h.height, 10)
            .fill({ color: palette.main, alpha: 0.34 * fade })
            .stroke({ color: INK, width: 4, alpha: 0.8 * fade })
            .roundRect(left, top, h.width, h.height, 10)
            .stroke({ color: palette.accent, width: 2.5, alpha: 0.9 * fade });

          for (let k = 0; k < 5; k++) {
            const bx = h.x + Math.sin(envTime * 3.2 + k * 1.7) * (h.width * 0.3);
            const by = top + 24 + ((envTime * 36 + k * 72) % Math.max(40, h.height - 48));
            this.hazardsLayer
              .circle(bx, by, 5.5)
              .fill({ color: palette.accent, alpha: 0.75 * fade })
              .stroke({ color: INK, width: 1.5, alpha: 0.6 * fade });
          }
          if (h.kind === 'sand_gust' || h.kind === 'blizzard_gust') {
            const streakCol = h.kind === 'blizzard_gust' ? 0xf0f9ff : 0xfef08a;
            for (let s = 0; s < 8; s++) {
              const sy = top + 14 + ((s * 24 + envTime * 190) % Math.max(30, h.height - 28));
              const sx = left + 24 + ((s * 61) % Math.max(40, h.width - 110));
              this.hazardsLayer
                .moveTo(sx, sy)
                .lineTo(sx + 58, sy + 18)
                .stroke({ color: streakCol, width: 2.8, alpha: 0.88 * fade });
            }
          }
        }
      }
    }

    for (const id of this.seenTelegraphHazardIds) {
      if (!activeTelegraphs.has(id)) {
        this.seenTelegraphHazardIds.delete(id);
      }
    }
  }

  private pushGroundRipple(
    x: number,
    y: number,
    r: number,
    color: number,
    ttl: number,
    maxAlpha: number
  ): void {
    while (this.groundRipples.length >= MAX_RIPPLES) {
      this.groundRipples.shift();
    }
    this.groundRipples.push({ x, y, r, color, age: 0, ttl, maxAlpha });
  }

  destroy(): void {
    this.destroyed = true;
    audioEngine.setTimeStop(false);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    for (const af of this.afterimages) af.sprite.destroy();
    this.afterimages = [];
    for (const dg of this.deathGhosts) dg.display.destroy({ children: true });
    this.deathGhosts = [];
    this.checkedSpritesheetKeys.clear();
    for (const m of this.ambientMotes) m.sprite.destroy();
    this.ambientMotes = [];
    for (const c of this.clouds) c.gfx.destroy();
    this.clouds = [];
    for (const zv of this.zoneVisuals.values()) {
      zv.container.destroy({ children: true });
    }
    this.zoneVisuals.clear();
    if (this.ghostVisual) {
      this.ghostVisual.destroy({ children: true });
      this.ghostVisual = null;
    }
    this.sandwormRenderer.destroy();
    this.sandTornadoRenderer.destroy();
    this.krakenRenderer.destroy();
    this.leviathanRenderer.destroy();
    this.arebolaRenderer.destroy();
    this.oscureovRenderer.destroy();
    this.vfxLayer.destroy();
    if (this.app) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }
  }
}
