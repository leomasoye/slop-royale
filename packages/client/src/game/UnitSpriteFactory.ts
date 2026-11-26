import * as PIXI from 'pixi.js';
import { getCharacterDef, type CharacterDef, type UnitState } from '@slop-royale/shared';

const INK = 0x1a0f07;

export interface UnitVisualHandle {
  container: PIXI.Container;
  body: PIXI.Container;
  weaponPivot: PIXI.Container;
  arcaneRings: PIXI.Graphics[];
  veinsOverlay: PIXI.Graphics | null;
  magicOrb: PIXI.Graphics | null;
  mainSprite: PIXI.Sprite | null;
  flashSprite: PIXI.Sprite | null;
  fallbackFlash: PIXI.Graphics | null;
  hpFill: PIXI.Graphics;
  hpWidth: number;
  def: CharacterDef;
}

function buildTagiRig(
  body: PIXI.Container,
  weaponPivot: PIXI.Container,
  arcaneRings: PIXI.Graphics[],
  r: number,
  teamColor: number
): PIXI.Graphics {
  // Anneaux dorés arcaniques façon Mel en rotation derrière elle
  const ring1 = new PIXI.Graphics();
  ring1.circle(0, -r * 0.75, r * 1.15).stroke({ color: 0xfacc15, width: 2.2 });
  ring1.circle(r * 1.15, -r * 0.75, 2.5).fill({ color: 0xfef08a });
  body.addChild(ring1);
  arcaneRings.push(ring1);

  // Robe blanche et or royale
  const dress = new PIXI.Graphics();
  dress
    .poly([-r * 0.85, r * 0.2, -r * 0.45, -r * 0.85, r * 0.45, -r * 0.85, r * 0.85, r * 0.2])
    .fill({ color: 0xfaf5eb })
    .stroke({ color: INK, width: 2.4 });
  // Plastron/ceinture dorée + liseré équipe
  dress
    .poly([-r * 0.46, -r * 0.82, r * 0.46, -r * 0.82, 0, -r * 0.2])
    .fill({ color: 0xeab308 })
    .stroke({ color: INK, width: 1.6 });
  dress.roundRect(-r * 0.5, -r * 0.3, r, 4, 2).fill({ color: teamColor });

  // Tête peau foncée chaude + cheveux relevés ornés d'or
  dress
    .circle(0, -r * 1.25, r * 0.54)
    .fill({ color: 0x3b2316 })
    .stroke({ color: INK, width: 2.2 });
  dress
    .circle(0, -r * 1.05, r * 0.46)
    .fill({ color: 0x6b3b24 })
    .stroke({ color: INK, width: 2 });
  // Diadème doré & yeux expressifs
  dress.beginPath();
  dress.arc(0, -r * 1.15, r * 0.42, Math.PI * 1.15, Math.PI * 1.85).stroke({
    color: 0xfde047,
    width: 2.6,
  });
  dress.circle(-3, -r * 1.05, 1.8).fill({ color: 0xfef08a });
  dress.circle(3, -r * 1.05, 1.8).fill({ color: 0xfef08a });
  body.addChild(dress);

  // Orbe magique doré au bout du pivot d'attaque
  const magicOrb = new PIXI.Graphics();
  magicOrb.position.set(r * 0.9, -r * 0.55);
  magicOrb
    .circle(0, 0, r * 0.4)
    .fill({ color: 0xfacc15 })
    .stroke({ color: 0xfef9c3, width: 2 });
  weaponPivot.addChild(magicOrb);

  return magicOrb;
}

function buildLeoyRig(
  body: PIXI.Container,
  weaponPivot: PIXI.Container,
  r: number,
  teamColor: number
): void {
  const hero = new PIXI.Graphics();
  // Tunique légère sans grosse armure + bandoulière
  hero
    .roundRect(-r * 0.78, -r * 0.95, r * 1.56, r * 1.15, 6)
    .fill({ color: 0xd6cfc2 })
    .stroke({ color: INK, width: 2.4 });
  hero
    .roundRect(-r * 0.78, -r * 0.95, r * 1.56, r * 0.48, 5)
    .fill({ color: teamColor })
    .stroke({ color: INK, width: 2 });
  // Épaulière légère unique
  hero
    .circle(-r * 0.68, -r * 0.78, r * 0.34)
    .fill({ color: 0x94a3b8 })
    .stroke({ color: INK, width: 2 });
  // Visage + cheveux châtains mi-longs en bataille
  hero
    .circle(0, -r * 1.28, r * 0.52)
    .fill({ color: 0xf3c6a5 })
    .stroke({ color: INK, width: 2.2 });
  hero
    .poly([
      -r * 0.68, -r * 1.22,
      -r * 0.55, -r * 1.72,
      -r * 0.15, -r * 1.88,
      r * 0.25, -r * 1.78,
      r * 0.65, -r * 1.55,
      r * 0.72, -r * 1.15,
      r * 0.38, -r * 1.35,
      0, -r * 1.52,
      -r * 0.42, -r * 1.35,
    ])
    .fill({ color: 0x7c4a2d })
    .stroke({ color: INK, width: 2 });
  body.addChild(hero);

  // Épée bleue lumineuse sur pivot
  const sword = new PIXI.Graphics();
  sword
    .roundRect(r * 0.35, -3.5, r * 0.38, 7, 2)
    .fill({ color: 0xeab308 })
    .stroke({ color: INK, width: 1.8 });
  sword
    .poly([r * 0.65, -4.5, r * 1.85, 0, r * 0.65, 4.5])
    .fill({ color: 0x38bdf8 })
    .stroke({ color: INK, width: 2 });
  sword
    .moveTo(r * 0.75, 0)
    .lineTo(r * 1.65, 0)
    .stroke({ color: 0xe0f2fe, width: 2 });
  weaponPivot.addChild(sword);
}

function buildAleixRig(
  body: PIXI.Container,
  weaponPivot: PIXI.Container,
  r: number,
  teamColor: number
): PIXI.Graphics {
  // Torse massif + bras très musclés apparents (armure partielle)
  const colossus = new PIXI.Graphics();

  // Bras musclés découverts gauche & droit
  colossus
    .ellipse(-r * 0.96, -r * 0.55, r * 0.42, r * 0.56)
    .fill({ color: 0xd99b72 })
    .stroke({ color: INK, width: 2.5 });
  colossus
    .ellipse(r * 0.96, -r * 0.55, r * 0.42, r * 0.56)
    .fill({ color: 0xd99b72 })
    .stroke({ color: INK, width: 2.5 });

  // Torse musclé + plastron partiel en acier + ceinture équipe
  colossus
    .roundRect(-r * 0.85, -r * 1.05, r * 1.7, r * 1.3, 8)
    .fill({ color: 0xd99b72 })
    .stroke({ color: INK, width: 2.8 });
  colossus
    .poly([-r * 0.85, -r * 1.05, r * 0.85, -r * 1.05, r * 0.55, -r * 0.45, -r * 0.55, -r * 0.45])
    .fill({ color: 0x64748b })
    .stroke({ color: INK, width: 2.4 });
  colossus
    .roundRect(-r * 0.85, -r * 0.2, r * 1.7, r * 0.35, 3)
    .fill({ color: teamColor })
    .stroke({ color: INK, width: 2 });

  // Grosse épaulière asymétrique acier & or
  colossus
    .circle(-r * 0.88, -r * 0.95, r * 0.46)
    .fill({ color: 0x94a3b8 })
    .stroke({ color: INK, width: 2.5 });
  colossus.beginPath();
  colossus
    .arc(-r * 0.88, -r * 0.95, r * 0.34, Math.PI, Math.PI * 1.9)
    .stroke({ color: 0xfacc15, width: 3 });

  // Heaume de chevalier fendu
  colossus
    .roundRect(-r * 0.46, -r * 1.55, r * 0.92, r * 0.72, 6)
    .fill({ color: 0x94a3b8 })
    .stroke({ color: INK, width: 2.6 });
  colossus.roundRect(-r * 0.32, -r * 1.24, r * 0.64, 4, 1.5).fill({ color: INK });
  colossus.roundRect(-r * 0.24, -r * 1.23, r * 0.48, 2.5, 1).fill({ color: 0x4ade80 });
  body.addChild(colossus);

  // Veines vert fluorescentes pulsantes sur ses muscles et bras !
  const veins = new PIXI.Graphics();
  veins
    .moveTo(-r * 1.08, -r * 0.78)
    .lineTo(-r * 0.92, -r * 0.52)
    .lineTo(-r * 1.05, -r * 0.25)
    .moveTo(r * 1.06, -r * 0.78)
    .lineTo(r * 0.9, -r * 0.48)
    .lineTo(r * 1.02, -r * 0.24)
    .moveTo(-r * 0.35, -r * 0.35)
    .lineTo(0, -r * 0.5)
    .lineTo(r * 0.32, -r * 0.32)
    .stroke({ color: 0x4ade80, width: 2.8 });
  body.addChild(veins);

  // Énorme marteau de guerre sur le pivot
  const hammer = new PIXI.Graphics();
  hammer
    .roundRect(r * 0.45, -3, r * 0.95, 6, 2)
    .fill({ color: 0x78350f })
    .stroke({ color: INK, width: 2 });
  hammer
    .roundRect(r * 1.15, -r * 0.55, r * 0.52, r * 1.1, 4)
    .fill({ color: 0x64748b })
    .stroke({ color: INK, width: 2.5 });
  hammer.rect(r * 1.25, -r * 0.42, r * 0.14, r * 0.84).fill({ color: 0x4ade80 });
  weaponPivot.addChild(hammer);

  return veins;
}

function buildViktorRig(
  body: PIXI.Container,
  weaponPivot: PIXI.Container,
  r: number,
  teamColor: number
): void {
  const rogue = new PIXI.Graphics();
  // Cape & écharpe sombre dynamique
  rogue
    .poly([-r * 0.85, -r * 0.3, -r * 1.1, r * 0.22, -r * 0.2, r * 0.1])
    .fill({ color: 0x312e81 })
    .stroke({ color: INK, width: 2 });
  // Tunique d'assassin agile
  rogue
    .roundRect(-r * 0.72, -r * 0.92, r * 1.44, r * 1.08, 6)
    .fill({ color: 0x1e1b4b })
    .stroke({ color: INK, width: 2.4 });
  rogue
    .poly([-r * 0.68, -r * 0.88, r * 0.68, -r * 0.88, 0, -r * 0.25])
    .fill({ color: teamColor });
  // Capuche pointue + yeux perçants
  rogue
    .poly([0, -r * 1.82, r * 0.62, -r * 0.95, -r * 0.62, -r * 0.95])
    .fill({ color: 0x312e81 })
    .stroke({ color: INK, width: 2.3 });
  rogue.circle(0, -r * 1.18, r * 0.36).fill({ color: 0x0f172a });
  rogue.circle(-3, -r * 1.2, 2).fill({ color: 0xc084fc });
  rogue.circle(3, -r * 1.2, 2).fill({ color: 0xc084fc });
  body.addChild(rogue);

  // Doubles dagues acérées
  const daggers = new PIXI.Graphics();
  daggers
    .poly([r * 0.45, -r * 0.52, r * 1.45, -r * 0.36, r * 0.45, -r * 0.2])
    .fill({ color: 0xe2e8f0 })
    .stroke({ color: INK, width: 1.8 });
  daggers
    .poly([r * 0.45, r * 0.2, r * 1.45, r * 0.36, r * 0.45, r * 0.52])
    .fill({ color: 0xe2e8f0 })
    .stroke({ color: INK, width: 1.8 });
  weaponPivot.addChild(daggers);
}

export class UnitSpriteFactory {
  createUnitVisual(unit: UnitState): UnitVisualHandle {
    const def = getCharacterDef(unit.defId);
    const container = new PIXI.Container();
    const isFlying = def.targeting.layer === 'air';
    const radius = def.stats.hitRadius * def.visuals.scale;

    const teamRingColor = unit.team === 0 ? 0x2563eb : 0xdc2626;
    const teamTrimColor = unit.team === 0 ? 0xfacc15 : 0xfb923c;

    // Ombre douce ancrée au sol
    const shadow = new PIXI.Graphics();
    shadow.ellipse(0, isFlying ? 18 : 5, radius * 0.95, radius * 0.42).fill({
      color: 0x0f0905,
      alpha: isFlying ? 0.34 : 0.46,
    });
    container.addChild(shadow);

    // Anneau héraldique de camp pour lisibilité instantanée
    const teamRing = new PIXI.Graphics();
    teamRing
      .ellipse(0, isFlying ? 18 : 4, radius + 3.5, (radius + 3.5) * 0.52)
      .stroke({ color: INK, width: 3.5, alpha: 0.75 })
      .ellipse(0, isFlying ? 18 : 4, radius + 3.5, (radius + 3.5) * 0.52)
      .stroke({ color: teamRingColor, width: 2.2, alpha: 0.95 })
      .ellipse(0, isFlying ? 18 : 4, radius + 1.2, (radius + 1.2) * 0.52)
      .stroke({ color: teamTrimColor, width: 1.1, alpha: 0.8 });
    container.addChild(teamRing);

    const body = new PIXI.Container();
    body.y = isFlying ? -16 : 2;
    const weaponPivot = new PIXI.Container();
    weaponPivot.y = -radius * 0.45;
    const arcaneRings: PIXI.Graphics[] = [];
    let veinsOverlay: PIXI.Graphics | null = null;
    let magicOrb: PIXI.Graphics | null = null;

    const tex = def.visuals.spriteUrl
      ? PIXI.Assets.get<PIXI.Texture>(def.visuals.spriteUrl)
      : undefined;

    let mainSprite: PIXI.Sprite | null = null;
    let flashSprite: PIXI.Sprite | null = null;
    let fallbackFlash: PIXI.Graphics | null = null;

    if (tex && tex.width > 0) {
      const targetVisualSize = radius * 3.1;
      const baseScale = targetVisualSize / Math.max(tex.width, tex.height);

      mainSprite = new PIXI.Sprite(tex);
      mainSprite.anchor.set(0.5, 0.82);
      mainSprite.scale.set(baseScale);
      if (unit.team === 1) {
        mainSprite.tint = 0xffd7d7;
      }
      body.addChild(mainSprite);

      flashSprite = new PIXI.Sprite(tex);
      flashSprite.anchor.set(0.5, 0.82);
      flashSprite.scale.set(baseScale);
      flashSprite.blendMode = 'add';
      flashSprite.alpha = 0.78;
      flashSprite.visible = false;
      body.addChild(flashSprite);
    } else {
      if (def.id === 'tagi') {
        magicOrb = buildTagiRig(body, weaponPivot, arcaneRings, radius, teamRingColor);
      } else if (def.id === 'leoy') {
        buildLeoyRig(body, weaponPivot, radius, teamRingColor);
      } else if (def.id === 'aleix') {
        veinsOverlay = buildAleixRig(body, weaponPivot, radius, teamRingColor);
      } else {
        buildViktorRig(body, weaponPivot, radius, teamRingColor);
      }
      body.addChild(weaponPivot);

      fallbackFlash = new PIXI.Graphics();
      fallbackFlash
        .circle(0, -radius * 0.75, radius * 1.15)
        .fill({ color: 0xffffff, alpha: 0.75 });
      fallbackFlash.visible = false;
      body.addChild(fallbackFlash);
    }

    container.addChild(body);

    // Barre de PV cerclée de fer
    const hpWidth = Math.max(30, radius * 2.1);
    const hpY = -radius * 2.35 - (isFlying ? 18 : 8);

    const hpFrame = new PIXI.Graphics();
    hpFrame
      .roundRect(-hpWidth / 2 - 2, hpY - 2, hpWidth + 4, 8, 3)
      .fill({ color: INK })
      .stroke({ color: 0x78716c, width: 1 });
    container.addChild(hpFrame);

    const hpFill = new PIXI.Graphics();
    hpFill.position.set(-hpWidth / 2, hpY);
    container.addChild(hpFill);

    return {
      container,
      body,
      weaponPivot,
      arcaneRings,
      veinsOverlay,
      magicOrb,
      mainSprite,
      flashSprite,
      fallbackFlash,
      hpFill,
      hpWidth,
      def,
    };
  }

  updateUnitVisual(handle: UnitVisualHandle, unit: UnitState, elapsed: number): void {
    handle.container.position.set(unit.x, unit.y);

    const spawnPop = Math.min(1, unit.spawnAge / 0.18);
    const popScale = 0.55 + 0.45 * spawnPop;
    const isFlying = handle.def.targeting.layer === 'air';
    const baseY = isFlying ? -16 + Math.sin(elapsed * 5.2 + unit.x * 0.04) * 3.5 : 2;
    const flipX = Math.abs(unit.vx) > 8 ? (unit.vx < 0 ? -1 : 1) : 1;

    // Animation des anneaux dorés de Tagi & veines fluorescentes d'Aleix
    for (const ring of handle.arcaneRings) {
      ring.rotation = elapsed * 2.2;
    }
    if (handle.veinsOverlay) {
      handle.veinsOverlay.alpha = 0.6 + 0.4 * Math.sin(elapsed * 5.5);
    }
    if (handle.magicOrb) {
      const orbPulse = unit.isWindingUp ? 1.35 : 0.85 + 0.15 * Math.sin(elapsed * 6);
      handle.magicOrb.scale.set(orbPulse);
    }

    handle.weaponPivot.rotation = unit.attackAngle;

    if (unit.animState === 'walk') {
      const stride = Math.sin(elapsed * 10 + unit.x * 0.05);
      const hop = Math.abs(stride) * (isFlying ? 1.5 : 4.2);
      handle.body.x = 0;
      handle.body.y = baseY - hop;
      handle.body.rotation = stride * (isFlying ? 0.04 : 0.08);
      handle.body.scale.set(
        flipX * popScale * (1 + Math.abs(stride) * 0.045),
        popScale * (1 - Math.abs(stride) * 0.045)
      );
      handle.weaponPivot.position.set(0, -handle.def.stats.hitRadius * 0.45);
    } else if (unit.animState === 'attack') {
      if (unit.isWindingUp) {
        handle.body.x = -Math.cos(unit.attackAngle) * 3;
        handle.body.y = baseY - 2 - Math.sin(unit.attackAngle) * 2;
        handle.body.rotation = -Math.cos(unit.attackAngle) * 0.14;
        handle.body.scale.set(flipX * popScale * 0.94, popScale * 1.07);
        handle.weaponPivot.position.set(
          -Math.cos(unit.attackAngle) * 4,
          -handle.def.stats.hitRadius * 0.45 - Math.sin(unit.attackAngle) * 4
        );
      } else {
        const lunging = unit.attackCooldown > handle.def.stats.attackInterval * 0.48;
        const thrust = lunging ? 6.5 : 0;
        handle.body.x = Math.cos(unit.attackAngle) * thrust * 0.4;
        handle.body.y = baseY + Math.sin(unit.attackAngle) * thrust * 0.4;
        handle.body.rotation = lunging ? Math.cos(unit.attackAngle) * 0.12 : 0;
        handle.body.scale.set(flipX * popScale, popScale);
        handle.weaponPivot.position.set(
          Math.cos(unit.attackAngle) * thrust,
          -handle.def.stats.hitRadius * 0.45 + Math.sin(unit.attackAngle) * thrust
        );
      }
    } else {
      handle.body.x = 0;
      handle.body.y = baseY;
      handle.body.rotation = 0;
      handle.body.scale.set(flipX * popScale, popScale);
      handle.weaponPivot.position.set(0, -handle.def.stats.hitRadius * 0.45);
    }

    if (handle.flashSprite) {
      handle.flashSprite.visible = unit.hitFlash > 0;
    }
    if (handle.fallbackFlash) {
      handle.fallbackFlash.visible = unit.hitFlash > 0;
    }

    const ratio = Math.max(0, Math.min(1, unit.hp / unit.maxHp));
    const color = unit.team === 0 ? 0x3b82f6 : 0xef4444;
    handle.hpFill.clear();
    if (ratio > 0) {
      handle.hpFill.roundRect(0, 0, handle.hpWidth * ratio, 4, 1.5).fill({ color });
    }
  }
}
