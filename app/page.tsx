"use client";

import { PointerEvent, WheelEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

const TILE_W = 64;
const TILE_H = 32;
const LEVEL_H = 13;
const MAP_W = 32;
const MAP_H = 64;
const AIR_SUPPORT_CHARGES = 0;
const TOTAL_DAYS = 5;
const COMMAND_POINTS_PER_DAY = 7;
const AIRCRAFT_ALTITUDE_LEVELS = 8;
const AIRCRAFT_SPRITE_SIZE = 96;
const PUBLIC_BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").replace(/\/$/, "");
const publicAsset = (path: string) => `${PUBLIC_BASE_PATH}${path}`;
const AIRCRAFT_SPRITE_PATH = publicAsset("/assets/attack-aircraft-1.png");
const GRASS_TILE_PATH = publicAsset("/assets/tiles/grass-tile.png");
const DIRT_TILE_PATH = publicAsset("/assets/tiles/dirt-tile.png");
const LARGE_UNIT_SPRITE_PATHS = {
  ally: {
    artillery: publicAsset("/assets/units/qf-25-pounder-ne.png"),
    armoredCar: publicAsset("/assets/units/daimler-armored-car-ne.png"),
    lightTank: publicAsset("/assets/units/m3-stuart-ne.png"),
    mediumTank: publicAsset("/assets/units/m4-sherman-ne.png"),
    heavyTank: publicAsset("/assets/units/churchill-heavy-ne.png"),
  },
  enemy: {
    artillery: publicAsset("/assets/units/qf-25-pounder.png"),
    armoredCar: publicAsset("/assets/units/daimler-armored-car.png"),
    lightTank: publicAsset("/assets/units/m3-stuart.png"),
    mediumTank: publicAsset("/assets/units/m4-sherman.png"),
    heavyTank: publicAsset("/assets/units/churchill-heavy.png"),
  },
} as const;
type LargeUnitSpriteKey = keyof typeof LARGE_UNIT_SPRITE_PATHS.ally;
type LargeUnitSpriteLayout = { width: number; height: number; groundY: number; muzzleForward: number; muzzleY: number };
const ALLY_LARGE_UNIT_SPRITE_LAYOUTS: Record<LargeUnitSpriteKey, LargeUnitSpriteLayout> = {
  artillery: { width: 96, height: 96, groundY: 78, muzzleForward: 37, muzzleY: -62 },
  armoredCar: { width: 96, height: 96, groundY: 78, muzzleForward: 29, muzzleY: -55 },
  lightTank: { width: 96, height: 96, groundY: 78, muzzleForward: 31, muzzleY: -53 },
  mediumTank: { width: 96, height: 96, groundY: 78, muzzleForward: 42, muzzleY: -67 },
  heavyTank: { width: 96, height: 96, groundY: 78, muzzleForward: 35, muzzleY: -61 },
};
const ENEMY_LARGE_UNIT_SPRITE_LAYOUTS: Record<LargeUnitSpriteKey, LargeUnitSpriteLayout> = {
  artillery: { width: 96, height: 72, groundY: 62, muzzleForward: 44, muzzleY: -27 },
  armoredCar: { width: 80, height: 62, groundY: 56, muzzleForward: 29, muzzleY: -26 },
  lightTank: { width: 88, height: 66, groundY: 63, muzzleForward: 34, muzzleY: -34 },
  mediumTank: { width: 96, height: 68, groundY: 63, muzzleForward: 42, muzzleY: -31 },
  heavyTank: { width: 112, height: 78, groundY: 70, muzzleForward: 50, muzzleY: -33 },
};
const LARGE_UNIT_REFERENCE_NAMES: Record<LargeUnitSpriteKey, string> = {
  artillery: "QF 25-pounder型野戦砲",
  armoredCar: "Daimler Mk I型装甲車",
  lightTank: "M3 Stuart型軽戦車",
  mediumTank: "M4 Sherman型中戦車",
  heavyTank: "Churchill Mk IV型重戦車",
};
const TERRAIN_TILE_MIDLINE = 36;
const GRASS_TILE_FILTER = "saturate(38%) brightness(76%) contrast(88%) sepia(14%)";
const AIRCRAFT_FORMATION_SPACING = 3.2;
const AIRCRAFT_FORMATION_TRAIL = 2;
const AIRCRAFT_EDGE_OVERSHOOT = 8;
const AIRCRAFT_PATH_OVERSHOOT = AIRCRAFT_EDGE_OVERSHOOT + AIRCRAFT_FORMATION_TRAIL * 2;
const AIRCRAFT_FLIGHT_DELAY = 2600;
const AIRCRAFT_FLIGHT_DURATION = 6500;
const AIRSTRIKE_CARPET_LENGTH = 5;
const AIRSTRIKE_CARPET_WIDTH = 4;
const AIRSTRIKE_CARPET_DAMAGE = 85;
const AIRSTRIKE_BLAST_COUNT = 6;
const AIRSTRIKE_BLAST_DURATION = 1400;
const ARTILLERY_RANGE = 14.5;
const UNIT_HEALTH_MULTIPLIER = 1.5;
const MEDIC_HEAL_RANGE = 3;
const MEDIC_HEAL_AMOUNT = 16;
const GLOBAL_RANGE_MULTIPLIER = 1.3;
const INFANTRY_SOFT_COLLISION_DISTANCE = 0.78;
const INFANTRY_SEPARATION_SPEED = 0.58;
const ROUTE_CORNER_BLEND_DISTANCE = 0.9;
const INITIAL_CAMERA: ScreenPoint = { x: 1400, y: -570 };

type Terrain = "grass" | "road" | "mud" | "water" | "rubble";
type Tile = { x: number; y: number; elevation: number; terrain: Terrain; blocked?: boolean };
type GridPoint = { x: number; y: number };
type Weapon = "rifle" | "smg" | "medic" | "hmg" | "smallCannon" | "largeCannon" | "artillery";
type ArmorClass = "infantry" | "armoredCar" | "lightTank" | "mediumTank" | "heavyTank";
type AttackClass = "rifle" | "heavyMachineGun" | "smallCannon" | "largeCannon";
type Unit = { id: string; name: string; x: number; y: number; team: "ally" | "enemy"; weapon: Weapon; armorClass?: ArmorClass; speed?: number; move: number; hp: number; maxHp: number; attack: number; range: number; cooldownMultiplier?: number; medicLevel?: number; medicHealRange?: number; medicHealAmount?: number; lastHealedAt?: number; route?: GridPoint[]; manualOrder?: boolean; manualAttackTargetId?: string; holdPosition?: boolean };
type ObjectKind = "house" | "tree";
type BattlefieldObject = { id: string; name: string; kind: ObjectKind; x: number; y: number; hp: number; maxHp: number; blocksMovement: boolean; blocksBullets: boolean };
type CombatTarget = Unit | BattlefieldObject;
type ScreenPoint = { x: number; y: number };
type SelectionRect = { x1: number; y1: number; x2: number; y2: number };
type CameraDrag = { pointer: ScreenPoint; camera: ScreenPoint };
type PinchGesture = { startDistance: number; startZoom: number; sceneAnchor: ScreenPoint };
type TreePinchGesture = { startDistance: number; startZoom: number; contentAnchor: ScreenPoint };
type CommandMode = "move" | "attack" | "airstrike" | null;
type GamePhase = "title" | "training" | "playing" | "paused" | "upgrade" | "gameover" | "victory";
type UpgradeStage = "supply" | "skills";
type SupplyCardId = "rifle-reinforce" | "artillery-reinforce" | "medic-reinforce" | "field-hospital" | "ammunition" | "entrenchment" | "air-sortie" | "vehicle-reinforce";
type SkillId = "field-command" | "logistics-network" | "combined-arms" | "infantry-health" | "infantry-fire" | "infantry-range" | "infantry-drill" | "hmg-team" | "artillery-range" | "artillery-drill" | "artillery-power" | "artillery-fortification" | "artillery-battery" | "medical-training" | "medical-range" | "medical-vitality" | "medical-reserve" | "field-surgery" | "armored-car" | "armor-plating" | "light-tank" | "tank-gunnery" | "medium-tank" | "air-support" | "air-reserve" | "air-strike-power" | "air-strike-width" | "air-squadron";
type SkillNode = { id: SkillId; branch: string; title: string; description: string; cost: number; requires?: SkillId };
type AttackImpact = { targetId: string; targetName: string; targetType: "unit" | "object"; damage: number; remainingHp: number };
type AttackEffect = { attackerIds: string[]; target: GridPoint; targetId: string; targetName: string; damage: number; remainingHp: number; impacts: AttackImpact[]; startedAt: number; impactDelay: number; duration: number; spreadSeed: number; telegraphDelay?: number; areaRadius?: number; parallel?: boolean; releaseManual?: boolean };
type AirStrikeEffect = { id: number; target: GridPoint; startedAt: number; flightDelay: number; impactDelay: number; duration: number; radius: number; carpetLength: number; carpetWidth: number; aircraftCount: number; damageMultiplier: number };
type TrainingStep = { label: string; title: string; description: string; tips?: string[] };
type TrainingDrill = { id: string; stepTitle: string; description: string; tips: string[]; units: Unit[]; traineeId: string; targetId?: string; patientId?: string; goal: "attack" | "heal" };

const TRAINING_START: GridPoint = { x: 4, y: 57 };
const TRAINING_MOVE_TARGET: GridPoint = { x: 7, y: 52 };
const TRAINING_DRILL_START: GridPoint = { x: 4, y: 57 };
const TRAINING_DRILL_TARGET: GridPoint = { x: 14, y: 43 };
const TRAINING_AIR_TARGET: GridPoint = { x: 17, y: 40 };
const TRAINING_COVER: BattlefieldObject = { id: "training-cover", name: "訓練用家屋", kind: "house", x: 4, y: 55, hp: 900, maxHp: 900, blocksMovement: true, blocksBullets: true };
const trainingTarget = (id: string, name: string, x: number, y: number, hp: number, armorClass: ArmorClass = "infantry"): Unit => ({
  id,
  name,
  x,
  y,
  team: "enemy",
  weapon: "rifle",
  armorClass,
  move: 0,
  hp,
  maxHp: hp,
  attack: 0,
  range: 1,
  route: [],
  manualOrder: false,
  holdPosition: true,
});
const TRAINING_UNITS: Unit[] = [
  { id: "training-rifle", name: "訓練小銃分隊", x: TRAINING_START.x, y: TRAINING_START.y, team: "ally", weapon: "rifle", move: 4, hp: 180, maxHp: 180, attack: 36, range: 6.8, route: [], manualOrder: false },
  { id: "training-dummy", name: "北東訓練標的", x: TRAINING_DRILL_TARGET.x, y: TRAINING_DRILL_TARGET.y, team: "enemy", weapon: "rifle", move: 0, hp: 70, maxHp: 70, attack: 0, range: 1, route: [], manualOrder: false, holdPosition: true },
  trainingTarget("training-air-1", "航空支援標的A", TRAINING_AIR_TARGET.x, TRAINING_AIR_TARGET.y, 30),
  trainingTarget("training-air-2", "航空支援標的B", TRAINING_AIR_TARGET.x + 1, TRAINING_AIR_TARGET.y, 30),
  trainingTarget("training-air-3", "航空支援標的C", TRAINING_AIR_TARGET.x, TRAINING_AIR_TARGET.y + 1, 30),
];
const TRAINING_DRILLS: TrainingDrill[] = [
  {
    id: "rifle",
    stepTitle: "小銃兵：戦線の基礎",
    description: "小銃兵を選び、赤い歩兵標的へ攻撃命令を出してください。長い射程と安定した連射で、遮蔽から敵歩兵を削る主力です。",
    tips: ["長射程", "対歩兵", "汎用主力"],
    traineeId: "training-drill-rifle",
    targetId: "training-drill-rifle-target",
    goal: "attack",
    units: [
      { id: "training-drill-rifle", name: "教導小銃分隊", x: TRAINING_DRILL_START.x, y: TRAINING_DRILL_START.y, team: "ally", weapon: "rifle", move: 4, hp: 180, maxHp: 180, attack: 54, range: 6.8, route: [], manualOrder: false },
      trainingTarget("training-drill-rifle-target", "北東歩兵標的", TRAINING_DRILL_TARGET.x, TRAINING_DRILL_TARGET.y, 80),
    ],
  },
  {
    id: "smg",
    stepTitle: "短機関銃兵：近距離突撃",
    description: "短機関銃兵で近距離標的を攻撃してください。射程は短い一方、接近後の弾幕が強力です。家屋や森を使って被弾時間を減らします。",
    tips: ["短射程", "高連射", "接近戦"],
    traineeId: "training-drill-smg",
    targetId: "training-drill-smg-target",
    goal: "attack",
    units: [
      { id: "training-drill-smg", name: "教導短機関銃分隊", x: TRAINING_DRILL_START.x, y: TRAINING_DRILL_START.y, team: "ally", weapon: "smg", move: 3, hp: 165, maxHp: 165, attack: 50, range: 3.6, route: [], manualOrder: false },
      trainingTarget("training-drill-smg-target", "北東近距離標的", TRAINING_DRILL_TARGET.x, TRAINING_DRILL_TARGET.y, 75),
    ],
  },
  {
    id: "hmg",
    stepTitle: "重機関銃兵：制圧射撃",
    description: "重機関銃兵へ攻撃命令を出してください。射撃時は伏せて長い弾幕を張ります。射程と手数に優れますが、移動中は火力を発揮できません。",
    tips: ["長射程", "強力な弾幕", "据え付け射撃"],
    traineeId: "training-drill-hmg",
    targetId: "training-drill-hmg-target",
    goal: "attack",
    units: [
      { id: "training-drill-hmg", name: "教導重機関銃分隊", x: TRAINING_DRILL_START.x, y: TRAINING_DRILL_START.y, team: "ally", weapon: "hmg", move: 3, hp: 188, maxHp: 188, attack: 45, range: 6.8, route: [], manualOrder: false },
      trainingTarget("training-drill-hmg-target", "北東制圧射撃標的", TRAINING_DRILL_TARGET.x, TRAINING_DRILL_TARGET.y, 110),
    ],
  },
  {
    id: "medic",
    stepTitle: "衛生兵：負傷者の回復",
    description: "衛生兵を選択してください。選択を確認すると、近くの負傷小銃兵を自動治療します。負傷者がいない時だけ非力な銃で応戦します。",
    tips: ["歩兵を自動回復", "初期2部隊まで", "攻撃力は低い"],
    traineeId: "training-drill-medic",
    patientId: "training-drill-patient",
    goal: "heal",
    units: [
      { id: "training-drill-medic", name: "教導衛生兵分隊", x: TRAINING_DRILL_START.x, y: TRAINING_DRILL_START.y, team: "ally", weapon: "medic", move: 4, hp: 172, maxHp: 172, attack: 6, range: 5.5, medicLevel: 1, route: [], manualOrder: false },
      { id: "training-drill-patient", name: "北東前進中の負傷小銃分隊", x: TRAINING_DRILL_START.x + 3, y: TRAINING_DRILL_START.y - 4, team: "ally", weapon: "rifle", move: 4, hp: 45, maxHp: 150, attack: 24, range: 6.8, route: [], manualOrder: false, holdPosition: true },
      trainingTarget("training-drill-medic-observer", "北東射撃禁止標的", TRAINING_DRILL_TARGET.x, TRAINING_DRILL_TARGET.y, 999),
    ],
  },
  {
    id: "artillery",
    stepTitle: "火砲：遠距離範囲攻撃",
    description: "火砲で遠方の装甲標的を攻撃してください。砲弾は放物線を描き、着弾地点の周囲へ範囲ダメージを与えます。接近戦には非常に脆弱です。",
    tips: ["最長射程", "範囲攻撃", "脆弱・後衛配置"],
    traineeId: "training-drill-artillery",
    targetId: "training-drill-artillery-target",
    goal: "attack",
    units: [
      { id: "training-drill-artillery", name: "教導QF 25-pounder", x: TRAINING_DRILL_START.x, y: TRAINING_DRILL_START.y, team: "ally", weapon: "artillery", move: 2, hp: 112, maxHp: 112, attack: 90, range: 14.5, route: [], manualOrder: false },
      trainingTarget("training-drill-artillery-target", "北東装甲車標的", TRAINING_DRILL_TARGET.x, TRAINING_DRILL_TARGET.y, 120, "armoredCar"),
    ],
  },
  {
    id: "armored-car",
    stepTitle: "装甲車：高速偵察",
    description: "装甲車で歩兵標的を攻撃してください。歩兵より速く、重機関銃で敵歩兵を掃討できますが、戦車砲には弱いため正面決戦は避けます。",
    tips: ["最高速", "対歩兵機銃", "砲撃に弱い"],
    traineeId: "training-drill-armored-car",
    targetId: "training-drill-armored-car-target",
    goal: "attack",
    units: [
      { id: "training-drill-armored-car", name: "教導Daimler装甲車", x: TRAINING_DRILL_START.x, y: TRAINING_DRILL_START.y, team: "ally", weapon: "hmg", armorClass: "armoredCar", speed: 1.45, move: 6, hp: 330, maxHp: 330, attack: 35, range: 5.85, route: [], manualOrder: false },
      trainingTarget("training-drill-armored-car-target", "北東歩兵陣地標的", TRAINING_DRILL_TARGET.x, TRAINING_DRILL_TARGET.y, 90),
    ],
  },
  {
    id: "light-tank",
    stepTitle: "軽戦車：機動火力",
    description: "軽戦車で装甲車標的を撃破してください。高速な小口径砲は歩兵と装甲車に有効ですが、他の戦車や大口径砲との撃ち合いは不利です。",
    tips: ["高速", "小口径砲", "対装甲車"],
    traineeId: "training-drill-light-tank",
    targetId: "training-drill-light-tank-target",
    goal: "attack",
    units: [
      { id: "training-drill-light-tank", name: "教導M3 Stuart", x: TRAINING_DRILL_START.x, y: TRAINING_DRILL_START.y, team: "ally", weapon: "smallCannon", armorClass: "lightTank", speed: 1.25, move: 5, hp: 450, maxHp: 450, attack: 50, range: 6.5, route: [], manualOrder: false },
      trainingTarget("training-drill-light-tank-target", "北東装甲車標的", TRAINING_DRILL_TARGET.x, TRAINING_DRILL_TARGET.y, 120, "armoredCar"),
    ],
  },
  {
    id: "medium-tank",
    stepTitle: "中戦車：対戦車戦闘",
    description: "中戦車で軽戦車標的を攻撃してください。大口径砲は歩兵をほぼ一撃で倒し、戦車にも高い威力を持ちますが、再装填には約8秒かかります。",
    tips: ["大口径砲", "高い対戦車火力", "装填約8秒"],
    traineeId: "training-drill-medium-tank",
    targetId: "training-drill-medium-tank-target",
    goal: "attack",
    units: [
      { id: "training-drill-medium-tank", name: "教導M4 Sherman", x: TRAINING_DRILL_START.x, y: TRAINING_DRILL_START.y, team: "ally", weapon: "largeCannon", armorClass: "mediumTank", speed: 1, move: 4, hp: 780, maxHp: 780, attack: 95, range: 7.8, route: [], manualOrder: false },
      trainingTarget("training-drill-medium-tank-target", "北東軽戦車標的", TRAINING_DRILL_TARGET.x, TRAINING_DRILL_TARGET.y, 150, "lightTank"),
    ],
  },
  {
    id: "heavy-tank",
    stepTitle: "重戦車：突破の盾",
    description: "重戦車で中戦車標的を攻撃してください。機銃をほぼ無力化する重装甲と大口径砲を備えます。非常に遅いため、前線への投入時期が重要です。",
    tips: ["最重装甲", "大口径砲", "低速"],
    traineeId: "training-drill-heavy-tank",
    targetId: "training-drill-heavy-tank-target",
    goal: "attack",
    units: [
      { id: "training-drill-heavy-tank", name: "教導Churchill Mk IV", x: TRAINING_DRILL_START.x, y: TRAINING_DRILL_START.y, team: "ally", weapon: "largeCannon", armorClass: "heavyTank", speed: 0.68, move: 3, hp: 1140, maxHp: 1140, attack: 120, range: 7.8, route: [], manualOrder: false },
      trainingTarget("training-drill-heavy-tank-target", "北東中戦車標的", TRAINING_DRILL_TARGET.x, TRAINING_DRILL_TARGET.y, 180, "mediumTank"),
    ],
  },
];
const COMMAND_TRAINING_STEPS: TrainingStep[] = [
  { label: "STEP 01 / SELECT", title: "部隊を選択", description: "右の「部隊選択」を押し、青い訓練小銃分隊をタップしてください。複数部隊はドラッグで囲めます。選択中は時間が25%へ低下します。", tips: ["タップ選択", "ドラッグ複数選択", "選択中 TIME ×0.25"] },
  { label: "STEP 02 / MOVE", title: "北東へ前進", description: "選択完了後に「移動」を押し、右上で点滅する緑の地点をタップしてください。左下の出発陣地から北東へ前進し、到着後に自動戦闘へ戻ります。", tips: ["左下→右上へ進撃", "命令は自動AIより優先", "到着後は自動行動"] },
  { label: "STEP 03 / ATTACK", title: "前進攻撃", description: "小銃分隊を再選択し、「攻撃」から右上の赤い訓練標的を指定してください。部隊は射程へ入るまで北東へ移動し、接敵後は標的が倒れるまで攻撃します。", tips: ["射程外なら自動接近", "接敵後に射撃開始", "新命令で上書き"] },
  { label: "STEP 04 / HOLD", title: "待機命令", description: "小銃分隊を選択して「待機」を押してください。その場から一歩も動かず、射程内へ入った敵だけを攻撃する防衛向け命令です。", tips: ["移動禁止", "射撃は継続", "陣地防衛向け"] },
  { label: "STEP 05 / RETREAT", title: "退避命令", description: "もう一度小銃分隊を選択し「退避」を押してください。部隊は敵から見て反対側にある最寄りの家屋・樹木の遮蔽へ自動移動します。", tips: ["遮蔽物を自動検索", "被弾を抑える"] },
  { label: "STEP 06 / AIR SUPPORT", title: "航空支援", description: "右の「航空支援」を押し、点滅する標的群をタップしてください。要請から数秒後に攻撃機が飛来し、指定範囲を爆撃します。回数制なので密集敵へ使います。", tips: ["到着まで遅延", "範囲攻撃", "使用回数制"] },
];
const TRAINING_DRILL_START_STEP = COMMAND_TRAINING_STEPS.length;
const TRAINING_STEPS: TrainingStep[] = [
  ...COMMAND_TRAINING_STEPS,
  ...TRAINING_DRILLS.map((drill, index) => ({
    label: `UNIT ${String(index + 1).padStart(2, "0")} / ${drill.id.toUpperCase()}`,
    title: drill.stepTitle,
    description: drill.description,
    tips: ["左下→右上へ前進", "射程に入ってから攻撃", ...drill.tips],
  })),
  { label: "TRAINING COMPLETE", title: "実戦訓練完了", description: `主要命令と全9兵科の役割を習得しました。本作戦では1日3ウェーブをしのぎ、日ごとに補給1枚と${COMMAND_POINTS_PER_DAY} CPを獲得します。` },
];
const TRAINING_COMPLETE_STEP = TRAINING_STEPS.length - 1;

function trainingDrillForStep(step: number): TrainingDrill | undefined {
  return TRAINING_DRILLS[step - TRAINING_DRILL_START_STEP];
}

const LEGACY_MAP_W = 64;
const LEGACY_MAP_H = 44;
const MAP_X_SCALE = (MAP_W - 1) / (LEGACY_MAP_W - 1);
const MAP_Y_SCALE = (MAP_H - 1) / (LEGACY_MAP_H - 1);

function remapLegacyPoint<T extends GridPoint>(point: T): T {
  return {
    ...point,
    x: Math.round(point.x * MAP_X_SCALE),
    y: Math.round(point.y * MAP_Y_SCALE),
  };
}

function strengthenUnit(unit: Unit): Unit {
  return {
    ...unit,
    hp: Math.round(unit.hp * UNIT_HEALTH_MULTIPLIER),
    maxHp: Math.round(unit.maxHp * UNIT_HEALTH_MULTIPLIER),
    range: Number((unit.range * GLOBAL_RANGE_MULTIPLIER).toFixed(2)),
  };
}

function deepenEnemyDeployment(unit: Unit): Unit {
  return {
    ...unit,
    x: Math.min(MAP_W - 2, unit.x + 9),
    y: Math.max(2, unit.y - 11),
  };
}

// One step north projects to +32px horizontally and -16px vertically: an exact 2:1 tile-axis slope.
const AIRCRAFT_MAP_DIRECTION: GridPoint = { x: 0, y: -1 };
const MAP_FLIGHT_BOUNDS = { left: -0.5, right: MAP_W - 0.5, top: -0.5, bottom: MAP_H - 0.5 };

function airStrikeFlightPath(target: GridPoint) {
  const distanceToMapEdge = (dx: number, dy: number) => {
    const xDistance = dx > 0
      ? (MAP_FLIGHT_BOUNDS.right - target.x) / dx
      : dx < 0 ? (MAP_FLIGHT_BOUNDS.left - target.x) / dx : Number.POSITIVE_INFINITY;
    const yDistance = dy > 0
      ? (MAP_FLIGHT_BOUNDS.bottom - target.y) / dy
      : dy < 0 ? (MAP_FLIGHT_BOUNDS.top - target.y) / dy : Number.POSITIVE_INFINITY;
    return Math.min(xDistance, yDistance);
  };
  const inboundDistance = distanceToMapEdge(-AIRCRAFT_MAP_DIRECTION.x, -AIRCRAFT_MAP_DIRECTION.y) + AIRCRAFT_PATH_OVERSHOOT;
  const outboundDistance = distanceToMapEdge(AIRCRAFT_MAP_DIRECTION.x, AIRCRAFT_MAP_DIRECTION.y) + AIRCRAFT_PATH_OVERSHOOT;
  return {
    start: {
      x: target.x - AIRCRAFT_MAP_DIRECTION.x * inboundDistance,
      y: target.y - AIRCRAFT_MAP_DIRECTION.y * inboundDistance,
    },
    end: {
      x: target.x + AIRCRAFT_MAP_DIRECTION.x * outboundDistance,
      y: target.y + AIRCRAFT_MAP_DIRECTION.y * outboundDistance,
    },
    impactProgress: inboundDistance / (inboundDistance + outboundDistance),
  };
}

function carpetStrikeStrength(effect: AirStrikeEffect, point: GridPoint) {
  const dx = point.x - effect.target.x;
  const dy = point.y - effect.target.y;
  const along = dx * AIRCRAFT_MAP_DIRECTION.x + dy * AIRCRAFT_MAP_DIRECTION.y;
  const across = dx * -AIRCRAFT_MAP_DIRECTION.y + dy * AIRCRAFT_MAP_DIRECTION.x;
  const normalizedDistance = Math.hypot(along / (effect.carpetLength / 2), across / (effect.carpetWidth / 2));
  return normalizedDistance <= 1 ? 1 - normalizedDistance : 0;
}

const MAIN_ROAD: GridPoint[] = [
  { x: 1, y: 42 }, { x: 7, y: 40 }, { x: 11, y: 37 }, { x: 15, y: 33 },
  { x: 18, y: 29 }, { x: 22, y: 25 }, { x: 26, y: 21 }, { x: 30, y: 19 },
  { x: 36, y: 18 }, { x: 42, y: 19 }, { x: 48, y: 15 }, { x: 54, y: 10 },
  { x: 61, y: 6 },
].map(remapLegacyPoint);
const SOUTHERN_ROAD: GridPoint[] = [
  { x: 1, y: 43 }, { x: 9, y: 42 }, { x: 16, y: 39 }, { x: 22, y: 34 },
  { x: 28, y: 29 }, { x: 34, y: 27 }, { x: 42, y: 26 }, { x: 49, y: 23 },
  { x: 56, y: 18 }, { x: 63, y: 15 },
].map(remapLegacyPoint);
const NORTHERN_ROAD: GridPoint[] = [
  { x: 24, y: 23 }, { x: 30, y: 17 }, { x: 37, y: 13 }, { x: 45, y: 9 },
  { x: 53, y: 6 }, { x: 62, y: 4 },
].map(remapLegacyPoint);
const UPPER_FOREST_BYPASS: GridPoint[] = [
  { x: 14, y: 33 }, { x: 9, y: 28 }, { x: 4, y: 22 }, { x: 5, y: 17 },
  { x: 11, y: 14 }, { x: 19, y: 13 }, { x: 26, y: 16 }, { x: 31, y: 18 },
].map(remapLegacyPoint);

function distanceToRoad(x: number, y: number, road: GridPoint[]) {
  let nearest = Number.POSITIVE_INFINITY;
  for (let index = 0; index < road.length - 1; index++) {
    const start = road[index];
    const end = road[index + 1];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    const progress = Math.max(0, Math.min(1, ((x - start.x) * dx + (y - start.y) * dy) / lengthSquared));
    nearest = Math.min(nearest, Math.hypot(x - (start.x + dx * progress), y - (start.y + dy * progress)));
  }
  return nearest;
}

const elevations = Array.from({ length: MAP_H }, (_, y) =>
  Array.from({ length: MAP_W }, (_, x) => {
    const legacyX = x / MAP_X_SCALE;
    const legacyY = y / MAP_Y_SCALE;
    const allyRidge = Math.exp(-(((legacyX - 5) ** 2) / 46 + ((legacyY - 40) ** 2) / 22)) * 2.2;
    const enemyRidge = Math.exp(-(((legacyX - 34) ** 2) / 68 + ((legacyY - 14) ** 2) / 28)) * 2.15;
    const northeastRidge = Math.exp(-(((legacyX - 54) ** 2) / 82 + ((legacyY - 6) ** 2) / 34)) * 1.85;
    const easternFlank = Math.exp(-(((legacyX - 47) ** 2) / 88 + ((legacyY - 26) ** 2) / 62)) * 1.3;
    const centralValley = Math.exp(-(((legacyX - 21) ** 2) + ((legacyY - 29) ** 2)) / 76) * 0.95;
    const rolling = Math.sin(legacyX * 0.43) * 0.3 + Math.cos(legacyY * 0.51) * 0.28;
    return Math.max(0, Math.min(3, Math.round(0.45 + allyRidge + enemyRidge + northeastRidge + easternFlank - centralValley + rolling)));
  }),
);
const formationOffsets: GridPoint[] = [
  { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 },
  { x: 1, y: 1 }, { x: -1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: -1 },
  { x: 2, y: 0 }, { x: 0, y: 2 }, { x: -2, y: 0 }, { x: 0, y: -2 },
];

const MAP: Tile[] = elevations.flatMap((row, y) =>
  row.map((elevation, x) => {
    const legacyX = x / MAP_X_SCALE;
    const legacyY = y / MAP_Y_SCALE;
    const crossroadsStreet = legacyX >= 26 && legacyX <= 39 && legacyY >= 15 && legacyY <= 27
      && ([18, 21, 24].some((line) => Math.abs(legacyY - line) < 0.38) || [29, 33, 37].some((line) => Math.abs(legacyX - line) < 0.58));
    const northeastStreet = legacyX >= 45 && legacyX <= 61 && legacyY >= 3 && legacyY <= 16
      && ([6, 10, 14].some((line) => Math.abs(legacyY - line) < 0.38) || [48, 53, 58].some((line) => Math.abs(legacyX - line) < 0.58));
    const onRoad = distanceToRoad(x, y, MAIN_ROAD) <= 0.56
      || distanceToRoad(x, y, SOUTHERN_ROAD) <= 0.56
      || distanceToRoad(x, y, NORTHERN_ROAD) <= 0.56
      || distanceToRoad(x, y, UPPER_FOREST_BYPASS) <= 0.72
      || crossroadsStreet || northeastStreet;
    const riverY = (18.5 + legacyX * 0.36 + Math.sin(legacyX * 0.42) * 0.58) * MAP_Y_SCALE;
    const inRiver = legacyX >= 0 && legacyX <= 61 && Math.abs(y - riverY) <= Math.max(0.6, MAP_Y_SCALE * 0.6);
    const inLake = legacyX >= 53 && legacyY >= 36 && legacyX + legacyY >= 95;
    const inRubble = ((legacyX >= 10 && legacyX <= 24 && legacyY >= 25 && legacyY <= 37) || (legacyX >= 25 && legacyX <= 39 && legacyY >= 17 && legacyY <= 29))
      && (x * 3 + y * 5) % 4 !== 0;
    const inMud = legacyX >= 3 && legacyX <= 62 && Math.abs(y - riverY) <= MAP_Y_SCALE * 1.9 && (x + y) % 3 !== 0;
    const terrain: Terrain = onRoad ? "road" : inLake || inRiver ? "water" : inRubble ? "rubble" : inMud ? "mud" : "grass";
    return { x, y, elevation, terrain, blocked: terrain === "water" };
  }),
);
const SORTED_MAP = [...MAP].sort((a, b) => (a.x + a.y) - (b.x + b.y) || a.x - b.x);

const ALLY_UNIT_TEMPLATES: Unit[] = ([
  { id: "rifle", name: "第1小銃分隊", x: 4, y: 38, team: "ally", weapon: "rifle", move: 4, hp: 120, maxHp: 120, attack: 24, range: 5.25 },
  { id: "rifle-2", name: "第2小銃分隊", x: 3, y: 40, team: "ally", weapon: "rifle", move: 4, hp: 120, maxHp: 120, attack: 24, range: 5.25 },
  { id: "mg", name: "第1短機関銃分隊", x: 6, y: 39, team: "ally", weapon: "smg", move: 3, hp: 105, maxHp: 105, attack: 34, range: 2.75 },
  { id: "mg-2", name: "第2短機関銃分隊", x: 7, y: 41, team: "ally", weapon: "smg", move: 3, hp: 105, maxHp: 105, attack: 34, range: 2.75 },
  { id: "tank", name: "M8 装甲車", x: 15, y: 34, team: "ally", weapon: "hmg", armorClass: "armoredCar", speed: 1.45, move: 6, hp: 220, maxHp: 220, attack: 22, range: 4.5 },
  { id: "tank-2", name: "M5 軽戦車", x: 18, y: 33, team: "ally", weapon: "smallCannon", armorClass: "lightTank", speed: 1.25, move: 5, hp: 300, maxHp: 300, attack: 42, range: 5 },
  { id: "artillery", name: "105mm 野戦砲", x: 2, y: 43, team: "ally", weapon: "artillery", move: 2, hp: 75, maxHp: 75, attack: 78, range: ARTILLERY_RANGE },
  { id: "rifle-3", name: "第3小銃分隊", x: 5, y: 42, team: "ally", weapon: "rifle", move: 4, hp: 120, maxHp: 120, attack: 24, range: 5.25 },
  { id: "rifle-4", name: "第4小銃分隊", x: 9, y: 38, team: "ally", weapon: "rifle", move: 4, hp: 120, maxHp: 120, attack: 24, range: 5.25 },
  { id: "mg-3", name: "第3短機関銃分隊", x: 1, y: 40, team: "ally", weapon: "smg", move: 3, hp: 105, maxHp: 105, attack: 34, range: 2.75 },
  { id: "tank-3", name: "M4 中戦車", x: 17, y: 31, team: "ally", weapon: "largeCannon", armorClass: "mediumTank", speed: 1, move: 4, hp: 520, maxHp: 520, attack: 60, range: 6 },
  { id: "tank-4", name: "M26 重戦車", x: 14, y: 32, team: "ally", weapon: "largeCannon", armorClass: "heavyTank", speed: 0.68, move: 3, hp: 760, maxHp: 760, attack: 68, range: 6 },
  { id: "artillery-2", name: "第2 105mm野戦砲", x: 5, y: 43, team: "ally", weapon: "artillery", move: 2, hp: 75, maxHp: 75, attack: 78, range: ARTILLERY_RANGE },
  { id: "artillery-3", name: "第3 105mm野戦砲", x: 16, y: 43, team: "ally", weapon: "artillery", move: 2, hp: 75, maxHp: 75, attack: 78, range: ARTILLERY_RANGE },
  { id: "artillery-4", name: "第4 105mm野戦砲", x: 20, y: 43, team: "ally", weapon: "artillery", move: 2, hp: 75, maxHp: 75, attack: 78, range: ARTILLERY_RANGE },
  { id: "rifle-5", name: "第5小銃分隊", x: 12, y: 42, team: "ally", weapon: "rifle", move: 4, hp: 120, maxHp: 120, attack: 24, range: 5.25 },
  { id: "rifle-6", name: "第6小銃分隊", x: 3, y: 37, team: "ally", weapon: "rifle", move: 4, hp: 120, maxHp: 120, attack: 24, range: 5.25 },
  { id: "rifle-7", name: "第7小銃分隊", x: 7, y: 37, team: "ally", weapon: "rifle", move: 4, hp: 120, maxHp: 120, attack: 24, range: 5.25 },
  { id: "rifle-8", name: "第8小銃分隊", x: 12, y: 37, team: "ally", weapon: "rifle", move: 4, hp: 120, maxHp: 120, attack: 24, range: 5.25 },
  { id: "mg-4", name: "第4短機関銃分隊", x: 13, y: 40, team: "ally", weapon: "smg", move: 3, hp: 105, maxHp: 105, attack: 34, range: 2.75 },
  { id: "mg-5", name: "第5短機関銃分隊", x: 5, y: 35, team: "ally", weapon: "smg", move: 3, hp: 105, maxHp: 105, attack: 34, range: 2.75 },
  { id: "mg-6", name: "第6短機関銃分隊", x: 10, y: 35, team: "ally", weapon: "smg", move: 3, hp: 105, maxHp: 105, attack: 34, range: 2.75 },
  { id: "medic", name: "第1衛生兵分隊", x: 5, y: 42, team: "ally", weapon: "medic", move: 4, hp: 115, maxHp: 115, attack: 6, range: 4.25, medicLevel: 1 },
  { id: "medic-2", name: "第2衛生兵分隊", x: 8, y: 43, team: "ally", weapon: "medic", move: 4, hp: 115, maxHp: 115, attack: 6, range: 4.25, medicLevel: 1 },
  { id: "medic-3", name: "第3衛生兵分隊", x: 11, y: 41, team: "ally", weapon: "medic", move: 4, hp: 115, maxHp: 115, attack: 6, range: 4.25, medicLevel: 1 },
  { id: "medic-4", name: "第4衛生兵分隊", x: 13, y: 42, team: "ally", weapon: "medic", move: 4, hp: 115, maxHp: 115, attack: 6, range: 4.25, medicLevel: 1 },
  { id: "medic-5", name: "第5衛生兵分隊", x: 3, y: 40, team: "ally", weapon: "medic", move: 4, hp: 115, maxHp: 115, attack: 6, range: 4.25, medicLevel: 1 },
  { id: "hmg-squad", name: "第1重機関銃分隊", x: 4, y: 43, team: "ally", weapon: "hmg", move: 3, hp: 125, maxHp: 125, attack: 28, range: 5.25 },
  { id: "hmg-squad-2", name: "第2重機関銃分隊", x: 7, y: 42, team: "ally", weapon: "hmg", move: 3, hp: 125, maxHp: 125, attack: 28, range: 5.25 },
  { id: "hmg-squad-3", name: "第3重機関銃分隊", x: 10, y: 43, team: "ally", weapon: "hmg", move: 3, hp: 125, maxHp: 125, attack: 28, range: 5.25 },
  { id: "hmg-squad-4", name: "第4重機関銃分隊", x: 12, y: 41, team: "ally", weapon: "hmg", move: 3, hp: 125, maxHp: 125, attack: 28, range: 5.25 },
  { id: "hmg-squad-5", name: "第5重機関銃分隊", x: 14, y: 42, team: "ally", weapon: "hmg", move: 3, hp: 125, maxHp: 125, attack: 28, range: 5.25 },
] satisfies Unit[]).map(remapLegacyPoint).map(strengthenUnit);

const INITIAL_UNITS: Unit[] = ALLY_UNIT_TEMPLATES.filter((unit) =>
  ["rifle", "rifle-2", "rifle-3", "rifle-4", "rifle-5", "artillery", "artillery-2", "medic", "medic-2"].includes(unit.id),
);

const ENEMY_UNIT_TEMPLATES: Unit[] = ([
  { id: "enemy-a", name: "敵第1小銃分隊", x: 33, y: 14, team: "enemy", weapon: "rifle", move: 3, hp: 110, maxHp: 110, attack: 18, range: 5 },
  { id: "enemy-a2", name: "敵第2小銃分隊", x: 35, y: 13, team: "enemy", weapon: "rifle", move: 3, hp: 110, maxHp: 110, attack: 18, range: 5 },
  { id: "enemy-b", name: "敵装甲車", x: 28, y: 22, team: "enemy", weapon: "hmg", armorClass: "armoredCar", speed: 1.45, move: 6, hp: 220, maxHp: 220, attack: 20, range: 4.5 },
  { id: "enemy-c", name: "敵第1短機関銃分隊", x: 32, y: 16, team: "enemy", weapon: "smg", move: 3, hp: 100, maxHp: 100, attack: 32, range: 2.75 },
  { id: "enemy-c2", name: "敵第2短機関銃分隊", x: 37, y: 14, team: "enemy", weapon: "smg", move: 3, hp: 100, maxHp: 100, attack: 32, range: 2.75 },
  { id: "enemy-d", name: "敵軽戦車", x: 30, y: 21, team: "enemy", weapon: "smallCannon", armorClass: "lightTank", speed: 1.25, move: 5, hp: 300, maxHp: 300, attack: 36, range: 5 },
  { id: "enemy-tank", name: "敵中戦車", x: 29, y: 23, team: "enemy", weapon: "largeCannon", armorClass: "mediumTank", speed: 1, move: 4, hp: 500, maxHp: 500, attack: 55, range: 5.5 },
  { id: "enemy-artillery", name: "敵105mm 野戦砲", x: 38, y: 9, team: "enemy", weapon: "artillery", move: 2, hp: 70, maxHp: 70, attack: 72, range: ARTILLERY_RANGE },
  { id: "enemy-a3", name: "敵第3小銃分隊", x: 31, y: 13, team: "enemy", weapon: "rifle", move: 3, hp: 110, maxHp: 110, attack: 18, range: 5 },
  { id: "enemy-a4", name: "敵第4小銃分隊", x: 39, y: 12, team: "enemy", weapon: "rifle", move: 3, hp: 110, maxHp: 110, attack: 18, range: 5 },
  { id: "enemy-c3", name: "敵第3短機関銃分隊", x: 31, y: 17, team: "enemy", weapon: "smg", move: 3, hp: 100, maxHp: 100, attack: 32, range: 2.75 },
  { id: "enemy-tank-2", name: "敵重戦車", x: 31, y: 20, team: "enemy", weapon: "largeCannon", armorClass: "heavyTank", speed: 0.68, move: 3, hp: 720, maxHp: 720, attack: 62, range: 6 },
  { id: "enemy-artillery-2", name: "敵第2野戦砲", x: 42, y: 8, team: "enemy", weapon: "artillery", move: 2, hp: 70, maxHp: 70, attack: 72, range: ARTILLERY_RANGE },
  { id: "enemy-b2", name: "敵軽戦車2号", x: 27, y: 20, team: "enemy", weapon: "smallCannon", armorClass: "lightTank", speed: 1.25, move: 5, hp: 280, maxHp: 280, attack: 34, range: 4.8 },
  { id: "enemy-a5", name: "敵第5小銃分隊", x: 30, y: 11, team: "enemy", weapon: "rifle", move: 3, hp: 110, maxHp: 110, attack: 18, range: 5 },
  { id: "enemy-a6", name: "敵第6小銃分隊", x: 34, y: 10, team: "enemy", weapon: "rifle", move: 3, hp: 110, maxHp: 110, attack: 18, range: 5 },
  { id: "enemy-a7", name: "敵第7小銃分隊", x: 40, y: 10, team: "enemy", weapon: "rifle", move: 3, hp: 110, maxHp: 110, attack: 18, range: 5 },
  { id: "enemy-a8", name: "敵第8小銃分隊", x: 43, y: 11, team: "enemy", weapon: "rifle", move: 3, hp: 110, maxHp: 110, attack: 18, range: 5 },
  { id: "enemy-c4", name: "敵第4短機関銃分隊", x: 30, y: 19, team: "enemy", weapon: "smg", move: 3, hp: 100, maxHp: 100, attack: 32, range: 2.75 },
  { id: "enemy-c5", name: "敵第5短機関銃分隊", x: 40, y: 19, team: "enemy", weapon: "smg", move: 3, hp: 100, maxHp: 100, attack: 32, range: 2.75 },
  { id: "enemy-c6", name: "敵第6短機関銃分隊", x: 43, y: 14, team: "enemy", weapon: "smg", move: 3, hp: 100, maxHp: 100, attack: 32, range: 2.75 },
  { id: "enemy-medic", name: "敵第1衛生兵分隊", x: 34, y: 13, team: "enemy", weapon: "medic", move: 4, hp: 110, maxHp: 110, attack: 5, range: 4, medicLevel: 1 },
  { id: "enemy-medic-2", name: "敵第2衛生兵分隊", x: 37, y: 12, team: "enemy", weapon: "medic", move: 4, hp: 110, maxHp: 110, attack: 5, range: 4, medicLevel: 1 },
  { id: "enemy-medic-3", name: "敵第3衛生兵分隊", x: 40, y: 14, team: "enemy", weapon: "medic", move: 4, hp: 110, maxHp: 110, attack: 5, range: 4, medicLevel: 1 },
  { id: "enemy-medic-4", name: "敵第4衛生兵分隊", x: 42, y: 11, team: "enemy", weapon: "medic", move: 4, hp: 110, maxHp: 110, attack: 5, range: 4, medicLevel: 1 },
  { id: "enemy-medic-5", name: "敵第5衛生兵分隊", x: 32, y: 15, team: "enemy", weapon: "medic", move: 4, hp: 110, maxHp: 110, attack: 5, range: 4, medicLevel: 1 },
  { id: "enemy-hmg", name: "敵第1重機関銃分隊", x: 34, y: 18, team: "enemy", weapon: "hmg", move: 3, hp: 120, maxHp: 120, attack: 26, range: 5 },
  { id: "enemy-hmg-2", name: "敵第2重機関銃分隊", x: 36, y: 17, team: "enemy", weapon: "hmg", move: 3, hp: 120, maxHp: 120, attack: 26, range: 5 },
  { id: "enemy-hmg-3", name: "敵第3重機関銃分隊", x: 39, y: 18, team: "enemy", weapon: "hmg", move: 3, hp: 120, maxHp: 120, attack: 26, range: 5 },
  { id: "enemy-hmg-4", name: "敵第4重機関銃分隊", x: 41, y: 16, team: "enemy", weapon: "hmg", move: 3, hp: 120, maxHp: 120, attack: 26, range: 5 },
  { id: "enemy-hmg-5", name: "敵第5重機関銃分隊", x: 43, y: 18, team: "enemy", weapon: "hmg", move: 3, hp: 120, maxHp: 120, attack: 26, range: 5 },
] satisfies Unit[]).map(remapLegacyPoint).map(deepenEnemyDeployment).map(strengthenUnit);

function enemyCopies(sourceId: string, count: number, deploymentId: string, powerScale: number, xOffset = 0, yOffset = 0): Unit[] {
  const source = ENEMY_UNIT_TEMPLATES.find((unit) => unit.id === sourceId);
  if (!source) return [];
  return Array.from({ length: count }, (_, index) => ({
    ...source,
    id: `${deploymentId}-${sourceId}-${index + 1}`,
    name: `${source.name} ${index + 1}`,
    x: Math.max(1, Math.min(MAP_W - 2, source.x + xOffset + (index % 4) - 1.5)),
    y: Math.max(2, Math.min(MAP_H - 2, source.y + yOffset + Math.floor(index / 4) * 1.5)),
    hp: Math.max(1, Math.round(source.hp * powerScale)),
    maxHp: Math.max(1, Math.round(source.maxHp * powerScale)),
    attack: Math.max(1, Math.round(source.attack * powerScale)),
  }));
}

type EnemyGroup = [sourceId: string, count: number];
const ENEMY_DAY_SPECS: EnemyGroup[][][] = [
  [[['enemy-a', 4], ['enemy-b', 1]], [['enemy-a', 5], ['enemy-c', 2], ['enemy-b', 1]], [['enemy-a', 6], ['enemy-c', 2], ['enemy-d', 1], ['enemy-medic', 1]]],
  [[['enemy-a', 6], ['enemy-b', 2], ['enemy-c', 2]], [['enemy-a', 7], ['enemy-c', 3], ['enemy-d', 2], ['enemy-medic', 1]], [['enemy-a', 7], ['enemy-hmg', 2], ['enemy-d', 2], ['enemy-artillery', 1], ['enemy-medic', 1]]],
  [[['enemy-a', 7], ['enemy-b', 2], ['enemy-d', 2], ['enemy-c', 2]], [['enemy-a', 8], ['enemy-c', 4], ['enemy-d', 2], ['enemy-hmg', 2], ['enemy-medic', 1]], [['enemy-a', 8], ['enemy-tank', 2], ['enemy-artillery', 2], ['enemy-hmg', 3], ['enemy-medic', 2]]],
  [[['enemy-a', 8], ['enemy-d', 3], ['enemy-hmg', 3], ['enemy-c', 3]], [['enemy-a', 9], ['enemy-tank', 3], ['enemy-artillery', 2], ['enemy-hmg', 4], ['enemy-medic', 2]], [['enemy-a', 8], ['enemy-tank', 3], ['enemy-tank-2', 1], ['enemy-hmg', 5], ['enemy-artillery', 2], ['enemy-medic', 2]]],
  [[['enemy-a', 10], ['enemy-tank', 3], ['enemy-hmg', 5], ['enemy-artillery', 2]], [['enemy-a', 10], ['enemy-tank', 4], ['enemy-tank-2', 2], ['enemy-hmg', 6], ['enemy-artillery', 2], ['enemy-medic', 2]], [['enemy-a', 8], ['enemy-tank', 4], ['enemy-tank-2', 4], ['enemy-hmg', 8], ['enemy-artillery', 3], ['enemy-medic', 2]]],
];
const ENEMY_DAYS: Unit[][][] = ENEMY_DAY_SPECS.map((day, dayIndex) => day.map((groups, waveIndex) =>
  groups.flatMap(([sourceId, count], groupIndex) => enemyCopies(
    sourceId,
    count,
    `day-${dayIndex + 1}-wave-${waveIndex + 1}-group-${groupIndex + 1}`,
    0.66 + dayIndex * 0.11,
    (groupIndex % 3) - 1,
    Math.floor(groupIndex / 3),
  )),
));
const ENEMY_WAVE_NAMES = ["RECON DIVISION", "MAIN FORCE", "HEAVY DIVISION"];
const TOTAL_WAVES = 3;

const SUPPLY_CARDS: Record<SupplyCardId, { title: string; tag: string; description: string }> = {
  "rifle-reinforce": { title: "歩兵補充", tag: "REINFORCEMENT", description: "小銃分隊を5個追加する" },
  "artillery-reinforce": { title: "砲兵補充", tag: "REINFORCEMENT", description: "105mm野戦砲を2門追加する" },
  "medic-reinforce": { title: "救護班補充", tag: "REINFORCEMENT", description: "衛生兵分隊を2個追加する" },
  "field-hospital": { title: "野戦病院", tag: "RECOVERY", description: "生存している全味方のHPを40%回復する" },
  ammunition: { title: "追加弾薬", tag: "SUPPLY", description: "生存している全味方の攻撃力を10%強化する" },
  entrenchment: { title: "防御資材", tag: "SUPPLY", description: "全歩兵の最大HPとHPを12%増加する" },
  "air-sortie": { title: "航空燃料", tag: "AIR SUPPORT", description: "航空支援の使用回数を2回追加する" },
  "vehicle-reinforce": { title: "車両補充", tag: "REINFORCEMENT", description: "現在保有する車両兵科を2両追加する" },
};

const SKILL_NODES: SkillNode[] = [
  { id: "field-command", branch: "統合", title: "野戦司令部", description: "全味方の最大HP +8%", cost: 1 },
  { id: "logistics-network", branch: "統合", title: "兵站網整備", description: "全味方の攻撃力 +8%", cost: 1, requires: "field-command" },
  { id: "combined-arms", branch: "統合", title: "諸兵科連合", description: "全味方の射程 +5%。各兵科ドクトリンを解禁", cost: 1, requires: "logistics-network" },
  { id: "infantry-health", branch: "歩兵", title: "野戦装備", description: "全歩兵の最大HP +15%", cost: 1, requires: "combined-arms" },
  { id: "infantry-fire", branch: "歩兵", title: "熟練射手", description: "全歩兵の攻撃力 +15%", cost: 1, requires: "infantry-health" },
  { id: "infantry-range", branch: "歩兵", title: "選抜射手", description: "全歩兵の射程 +10%", cost: 2, requires: "infantry-fire" },
  { id: "infantry-drill", branch: "歩兵", title: "射撃訓練", description: "全歩兵の射撃間隔 -12%", cost: 2, requires: "infantry-range" },
  { id: "hmg-team", branch: "歩兵", title: "重機関銃中隊", description: "重機関銃兵を3個分隊配備", cost: 2, requires: "infantry-drill" },
  { id: "artillery-range", branch: "砲兵", title: "前進観測班", description: "火砲の射程 +12%", cost: 1, requires: "combined-arms" },
  { id: "artillery-drill", branch: "砲兵", title: "砲兵操典", description: "火砲の装填時間 -18%", cost: 1, requires: "artillery-range" },
  { id: "artillery-power", branch: "砲兵", title: "改良榴弾", description: "火砲の攻撃力 +20%", cost: 2, requires: "artillery-drill" },
  { id: "artillery-fortification", branch: "砲兵", title: "掩体構築", description: "火砲の最大HP +30%", cost: 2, requires: "artillery-power" },
  { id: "artillery-battery", branch: "砲兵", title: "砲兵大隊", description: "火砲を2門追加配備", cost: 2, requires: "artillery-fortification" },
  { id: "medical-training", branch: "衛生", title: "救護訓練", description: "衛生兵の同時治療人数 +1", cost: 1, requires: "combined-arms" },
  { id: "medical-range", branch: "衛生", title: "担架班", description: "衛生兵の回復範囲 +35%", cost: 1, requires: "medical-training" },
  { id: "medical-vitality", branch: "衛生", title: "防弾救護装備", description: "衛生兵の最大HP +25%", cost: 2, requires: "medical-range" },
  { id: "medical-reserve", branch: "衛生", title: "予備救護班", description: "衛生兵を2個分隊配備", cost: 2, requires: "medical-vitality" },
  { id: "field-surgery", branch: "衛生", title: "野戦外科", description: "衛生兵の回復量 +50%", cost: 2, requires: "medical-reserve" },
  { id: "armored-car", branch: "機甲", title: "偵察車両隊", description: "装甲車を2両配備し、車両補給を解禁", cost: 2, requires: "combined-arms" },
  { id: "armor-plating", branch: "機甲", title: "追加装甲", description: "全車両の最大HP +20%", cost: 1, requires: "armored-car" },
  { id: "light-tank", branch: "機甲", title: "軽戦車中隊", description: "軽戦車を2両配備", cost: 2, requires: "armor-plating" },
  { id: "tank-gunnery", branch: "機甲", title: "戦車砲術", description: "全車両の攻撃力 +18%", cost: 2, requires: "light-tank" },
  { id: "medium-tank", branch: "機甲", title: "中戦車小隊", description: "中戦車を2両配備", cost: 3, requires: "tank-gunnery" },
  { id: "air-support", branch: "航空", title: "航空隊との連携", description: "航空支援を解禁し、2回使用可能", cost: 2, requires: "combined-arms" },
  { id: "air-reserve", branch: "航空", title: "予備航空隊", description: "航空支援回数 +3", cost: 1, requires: "air-support" },
  { id: "air-strike-power", branch: "航空", title: "大型爆弾", description: "航空支援ダメージ +25%", cost: 2, requires: "air-reserve" },
  { id: "air-strike-width", branch: "航空", title: "散開爆撃", description: "爆撃幅 +40%", cost: 2, requires: "air-strike-power" },
  { id: "air-squadron", branch: "航空", title: "攻撃飛行隊", description: "3機編隊化・航空支援回数 +5", cost: 3, requires: "air-strike-width" },
];
const SKILL_BRANCHES = ["歩兵", "砲兵", "衛生", "機甲", "航空"];
const SKILL_TRUNK = SKILL_NODES.filter((node) => node.branch === "統合");

function shuffled<T>(values: T[]) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

function drawSupplyCards(currentUnits: Unit[], airUnlocked: boolean): SupplyCardId[] {
  const alliedUnits = currentUnits.filter((unit) => unit.team === "ally");
  const relevant: SupplyCardId[] = [];
  if (alliedUnits.some((unit) => unit.weapon === "rifle")) relevant.push("rifle-reinforce");
  if (alliedUnits.some((unit) => unit.weapon === "artillery")) relevant.push("artillery-reinforce");
  if (alliedUnits.some((unit) => unit.weapon === "medic")) relevant.push("medic-reinforce");
  if (alliedUnits.some(isArmoredVehicle)) relevant.push("vehicle-reinforce");
  if (airUnlocked) relevant.push("air-sortie");
  const common: SupplyCardId[] = ["field-hospital", "ammunition", "entrenchment"];
  const choices = [...shuffled(relevant).slice(0, 2), shuffled(common)[0]];
  return shuffled(choices.length >= 3 ? choices : [...choices, ...common.filter((card) => !choices.includes(card))].slice(0, 3));
}

const HOUSE_POSITIONS = ([
  { x: 13, y: 27, name: "川沿いの農家" }, { x: 16, y: 28, name: "橋頭堡の家屋" },
  { x: 18, y: 31, name: "街道沿いの家屋" }, { x: 15, y: 35, name: "南西集落の家屋" },
  { x: 27, y: 16, name: "中央住宅街" }, { x: 30, y: 16, name: "中央住宅街" },
  { x: 32, y: 15, name: "中央住宅街" }, { x: 35, y: 16, name: "中央住宅街" },
  { x: 27, y: 19, name: "中央住宅街" }, { x: 31, y: 20, name: "中央住宅街" },
  { x: 35, y: 19, name: "中央住宅街" }, { x: 27, y: 23, name: "中央住宅街" },
  { x: 30, y: 23, name: "中央住宅街" }, { x: 32, y: 23, name: "中央住宅街" },
  { x: 35, y: 23, name: "中央住宅街" },
  { x: 46, y: 4, name: "北東住宅街" }, { x: 50, y: 4, name: "北東住宅街" },
  { x: 55, y: 4, name: "北東住宅街" }, { x: 60, y: 3, name: "北東住宅街" },
  { x: 46, y: 7, name: "北東住宅街" }, { x: 50, y: 8, name: "北東住宅街" },
  { x: 55, y: 8, name: "北東住宅街" }, { x: 60, y: 8, name: "北東住宅街" },
  { x: 46, y: 12, name: "北東住宅街" }, { x: 50, y: 12, name: "北東住宅街" },
  { x: 55, y: 12, name: "北東住宅街" }, { x: 60, y: 12, name: "北東住宅街" },
  { x: 46, y: 18, name: "北東郊外の家屋" }, { x: 50, y: 16, name: "北東郊外の家屋" },
  { x: 55, y: 16, name: "北東郊外の家屋" }, { x: 62, y: 17, name: "北東郊外の家屋" },
] satisfies Array<GridPoint & { name: string }>).map(remapLegacyPoint);
const TREE_POSITIONS: GridPoint[] = [
  { x: 6, y: 29 }, { x: 7, y: 30 }, { x: 8, y: 30 }, { x: 9, y: 30 },
  { x: 6, y: 31 }, { x: 8, y: 32 }, { x: 10, y: 31 }, { x: 7, y: 33 },
  { x: 9, y: 33 }, { x: 11, y: 32 },
  { x: 28, y: 31 }, { x: 30, y: 26 }, { x: 31, y: 27 }, { x: 29, y: 31 },
  { x: 32, y: 34 }, { x: 30, y: 32 }, { x: 33, y: 30 }, { x: 34, y: 33 },
  { x: 35, y: 34 }, { x: 32, y: 33 }, { x: 31, y: 33 },
  { x: 38, y: 20 }, { x: 40, y: 20 }, { x: 39, y: 22 }, { x: 36, y: 20 },
  { x: 38, y: 22 }, { x: 40, y: 22 }, { x: 36, y: 22 }, { x: 39, y: 25 },
  { x: 39, y: 5 }, { x: 41, y: 5 }, { x: 43, y: 6 }, { x: 40, y: 7 },
  { x: 42, y: 6 }, { x: 44, y: 8 },
  { x: 49, y: 18 }, { x: 50, y: 19 }, { x: 51, y: 18 }, { x: 52, y: 20 },
  { x: 53, y: 19 }, { x: 54, y: 21 }, { x: 55, y: 22 }, { x: 56, y: 21 },
  { x: 57, y: 22 }, { x: 58, y: 23 }, { x: 59, y: 21 }, { x: 60, y: 22 },
  { x: 61, y: 23 }, { x: 62, y: 25 }, { x: 57, y: 25 }, { x: 55, y: 25 },
  { x: 52, y: 23 }, { x: 49, y: 20 },
].map(remapLegacyPoint).filter((point) => tileAt(point.x, point.y).terrain !== "road");

function buildDenseForest(xStart: number, xEnd: number, yStart: number, yEnd: number, seed: number) {
  const trees: GridPoint[] = [];
  for (let y = yStart; y <= yEnd; y++) {
    for (let x = xStart; x <= xEnd; x++) {
      const tile = MAP[y * MAP_W + x];
      const clearing = (x * 31 + y * 17 + seed) % 5 < 2;
      const irregularInnerEdge = x === xEnd && (y * 7 + seed) % 4 === 0;
      if (!tile || tile.terrain === "water" || tile.terrain === "road" || clearing || irregularInnerEdge) continue;
      trees.push({ x, y });
    }
  }
  return trees;
}

const EXISTING_SCENERY_KEYS = new Set([
  ...HOUSE_POSITIONS.map((point) => `${point.x},${point.y}`),
  ...TREE_POSITIONS.map((point) => `${point.x},${point.y}`),
]);
const DENSE_EDGE_FOREST_POSITIONS = [
  ...buildDenseForest(0, 5, 12, 39, 3),
  ...buildDenseForest(MAP_W - 6, MAP_W - 1, 24, 52, 11),
].filter((point) => !EXISTING_SCENERY_KEYS.has(`${point.x},${point.y}`));
const FOREST_OCCUPIED_KEYS = new Set([
  ...EXISTING_SCENERY_KEYS,
  ...DENSE_EDGE_FOREST_POSITIONS.map((point) => `${point.x},${point.y}`),
]);
const DEPLOYMENT_UNITS = [...INITIAL_UNITS, ...ENEMY_DAYS.flat(2)];
const BATTLEFIELD_FOREST_POSITIONS = MAP
  .filter((tile) => tile.terrain !== "road" && tile.terrain !== "water")
  .filter((tile) => !FOREST_OCCUPIED_KEYS.has(`${tile.x},${tile.y}`))
  .filter((tile) => !DEPLOYMENT_UNITS.some((unit) => Math.hypot(tile.x - unit.x, tile.y - unit.y) <= 2.3))
  .filter((tile) => {
    const clusterNoise = Math.sin(tile.x * 0.47) + Math.cos(tile.y * 0.31) + Math.sin((tile.x + tile.y) * 0.19);
    const densityRoll = (tile.x * 73 + tile.y * 37 + tile.x * tile.y * 11 + 17) % 100;
    return clusterNoise > -0.85 && densityRoll < 22;
  })
  .map(({ x, y }) => ({ x, y }));

const INITIAL_OBJECTS: BattlefieldObject[] = [
  ...HOUSE_POSITIONS.map((house, index) => ({
    id: `house-${index + 1}`, name: house.name, kind: "house" as const, x: house.x, y: house.y,
    hp: index < 4 ? 340 : 320, maxHp: index < 4 ? 340 : 320, blocksMovement: true, blocksBullets: true,
  })),
  ...TREE_POSITIONS.map((tree, index) => ({
    id: `tree-${index + 1}`, name: "樹木", kind: "tree" as const, x: tree.x, y: tree.y,
    hp: 80, maxHp: 80, blocksMovement: true, blocksBullets: false,
  })),
  ...DENSE_EDGE_FOREST_POSITIONS.map((tree, index) => ({
    id: `dense-forest-tree-${index + 1}`, name: "密集林", kind: "tree" as const, x: tree.x, y: tree.y,
    hp: 80, maxHp: 80, blocksMovement: true, blocksBullets: false,
  })),
  ...BATTLEFIELD_FOREST_POSITIONS.map((tree, index) => ({
    id: `battlefield-tree-${index + 1}`, name: "戦場林", kind: "tree" as const, x: tree.x, y: tree.y,
    hp: 80, maxHp: 80, blocksMovement: true, blocksBullets: false,
  })),
];
const TOTAL_TREE_COUNT = INITIAL_OBJECTS.filter((object) => object.kind === "tree").length;

const SPAWN_EXIT_DIRECTIONS: GridPoint[] = [
  { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 },
  { x: 1, y: 1 }, { x: -1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: -1 },
];

function spawnTileIsSafe(
  candidate: GridPoint,
  unit: Unit,
  occupied: Set<string>,
  blockedObjects: BattlefieldObject[],
) {
  if (candidate.x < 0 || candidate.y < 0 || candidate.x >= MAP_W || candidate.y >= MAP_H) return false;
  if (occupied.has(key(candidate.x, candidate.y)) || tileAt(candidate.x, candidate.y).blocked) return false;
  const spawnClearance = isArmoredVehicle(unit) ? 1.55 : 1.1;
  if (blockedObjects.some((object) => Math.hypot(candidate.x - object.x, candidate.y - object.y) < spawnClearance)) return false;

  const exitClearance = isArmoredVehicle(unit) ? 1.12 : 0.78;
  const openExits = SPAWN_EXIT_DIRECTIONS.filter((direction) => {
    const exit = { x: candidate.x + direction.x, y: candidate.y + direction.y };
    if (exit.x < 0 || exit.y < 0 || exit.x >= MAP_W || exit.y >= MAP_H) return false;
    if (occupied.has(key(exit.x, exit.y)) || tileAt(exit.x, exit.y).blocked) return false;
    return !blockedObjects.some((object) => Math.hypot(exit.x - object.x, exit.y - object.y) < exitClearance);
  }).length;
  return openExits >= 2;
}

function placeWaveInOpenTiles(wave: Unit[], currentUnits: Unit[], currentObjects: BattlefieldObject[]) {
  const occupied = new Set(currentUnits.map((unit) => key(Math.round(unit.x), Math.round(unit.y))));
  const blockedObjects = currentObjects.filter((object) => object.blocksMovement);
  return wave.map((unit) => {
    const origin = { x: Math.round(unit.x), y: Math.round(unit.y) };
    let destination: GridPoint | undefined;
    for (let radius = 0; radius <= Math.max(MAP_W, MAP_H) && !destination; radius++) {
      for (let dy = -radius; dy <= radius && !destination; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
          const candidate = { x: origin.x + dx, y: origin.y + dy };
          if (!spawnTileIsSafe(candidate, unit, occupied, blockedObjects)) continue;
          destination = candidate;
          break;
        }
      }
    }
    const placed = destination ?? origin;
    occupied.add(key(placed.x, placed.y));
    return { ...unit, ...placed };
  });
}

const terrainNames: Record<Terrain, string> = {
  grass: "草地",
  road: "道路",
  mud: "泥地",
  water: "水面（進入不可）",
  rubble: "瓦礫",
};

const terrainColors: Record<Terrain, string> = {
  grass: "#71824d",
  road: "#8b806b",
  mud: "#5e5545",
  water: "#426a78",
  rubble: "#77736a",
};

function key(x: number, y: number) {
  return `${x},${y}`;
}

function weaponProfile(unit: Unit) {
  const cooldownMultiplier = unit.cooldownMultiplier ?? 1;
  if (unit.weapon === "smg") return { burst: 9, shotGap: 44, spread: 10, cooldown: 760 * cooldownMultiplier, flightDuration: 150, blastRadius: 0 };
  if (unit.weapon === "medic") return { burst: 1, shotGap: 0, spread: 2.4, cooldown: 2200 * cooldownMultiplier, flightDuration: 150, blastRadius: 0 };
  if (unit.weapon === "hmg") return { burst: 14, shotGap: 58, spread: 4.5, cooldown: 1450 * cooldownMultiplier, flightDuration: 150, blastRadius: 0 };
  if (unit.weapon === "smallCannon") return { burst: 1, shotGap: 0, spread: 1.8, cooldown: 1850 * cooldownMultiplier, flightDuration: 170, blastRadius: 0 };
  if (unit.weapon === "largeCannon") return { burst: 1, shotGap: 0, spread: 1.1, cooldown: 8000 * cooldownMultiplier, flightDuration: 190, blastRadius: 0 };
  if (unit.weapon === "artillery") return { burst: 1, shotGap: 0, spread: 2, cooldown: 3400 * cooldownMultiplier, flightDuration: 680, blastRadius: 2.5 };
  return { burst: 3, shotGap: 110, spread: 1.6, cooldown: 1150 * cooldownMultiplier, flightDuration: 150, blastRadius: 0 };
}

function unitToken(unit: Unit) {
  return unit.weapon === "artillery" ? "A" : unit.armorClass && unit.armorClass !== "infantry" ? "T" : unit.weapon === "medic" ? "+" : unit.weapon === "hmg" ? "H" : "I";
}

type SpriteAction = "idle" | "walk" | "shoot";

function largeUnitSpriteKey(unit: Unit): LargeUnitSpriteKey | undefined {
  if (unit.weapon === "artillery") return "artillery";
  const armorClass = armorClassFor(unit);
  return armorClass === "infantry" ? undefined : armorClass;
}

function largeUnitSpriteLayout(unit: Unit, spriteKey: LargeUnitSpriteKey): LargeUnitSpriteLayout {
  return unit.team === "ally" ? ALLY_LARGE_UNIT_SPRITE_LAYOUTS[spriteKey] : ENEMY_LARGE_UNIT_SPRITE_LAYOUTS[spriteKey];
}

function largeUnitMuzzlePoint(unit: Unit, point: ScreenPoint, facing: number): ScreenPoint | undefined {
  const spriteKey = largeUnitSpriteKey(unit);
  if (!spriteKey) return undefined;
  const layout = largeUnitSpriteLayout(unit, spriteKey);
  return {
    x: point.x + (facing >= 0 ? layout.muzzleForward : -layout.muzzleForward),
    y: point.y + layout.muzzleY,
  };
}

function pixelRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, color: string) {
  context.fillStyle = color;
  context.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
}

function drawPixelUnitSprite(
  context: CanvasRenderingContext2D,
  unit: Unit,
  point: ScreenPoint,
  action: SpriteAction,
  animationFrame: number,
  facing: number,
  largeUnitSprite?: HTMLImageElement,
) {
  const ally = unit.team === "ally";
  const body = ally ? "#507b75" : "#86624d";
  const bodyLight = ally ? "#78a28e" : "#ad8060";
  const bodyDark = ally ? "#263f3d" : "#48362d";
  const outline = "#171c19";
  const metal = "#303933";
  const metalLight = "#657168";
  const skin = "#c2a179";
  const phase = animationFrame % 4;
  const walkPhase = phase < 2 ? -1 : 1;
  const largeSpriteKey = largeUnitSpriteKey(unit);
  // Vehicles and field guns stay locked to their wheel/track contact point.
  const bob = largeSpriteKey ? 0 : action === "walk" ? (phase % 2) : action === "idle" && phase === 2 ? 1 : 0;
  const recoil = action === "shoot" && phase % 2 === 0 ? 2 : 0;

  context.save();
  context.translate(Math.round(point.x), Math.round(point.y + bob));
  context.scale(facing >= 0 ? 1 : -1, 1);
  context.imageSmoothingEnabled = false;

  if (largeUnitSprite && largeSpriteKey) {
    const { width, height, groundY } = largeUnitSpriteLayout(unit, largeSpriteKey);
    const chassisRecoil = action === "shoot" ? recoil * 0.7 : 0;
    context.filter = ally ? "none" : "sepia(28%) hue-rotate(318deg) saturate(92%) brightness(82%)";
    context.drawImage(
      largeUnitSprite,
      Math.round(-width / 2 - chassisRecoil),
      Math.round(3 - groundY),
      width,
      height,
    );
    context.filter = "none";
    context.restore();
    return;
  }

  if (unit.weapon === "artillery") {
    const wheelTurn = action === "walk" ? phase % 2 : 0;
    pixelRect(context, -14, -7, 23, 7, outline);
    pixelRect(context, -12, -9, 20, 7, body);
    pixelRect(context, -8, -12, 13, 4, bodyLight);
    pixelRect(context, -2 - recoil, -15, 21, 4, outline);
    pixelRect(context, 0 - recoil, -14, 20, 2, metalLight);
    pixelRect(context, 18 - recoil, -15, 4, 4, metal);
    for (const wheelX of [-9, 7]) {
      pixelRect(context, wheelX - 4, -3, 9, 7, outline);
      pixelRect(context, wheelX - 3, -4, 7, 9, outline);
      pixelRect(context, wheelX - 2, -2, 5, 5, bodyDark);
      pixelRect(context, wheelX + (wheelTurn ? 1 : -1), 0, 2, 2, metalLight);
    }
    pixelRect(context, -18, 1, 10, 3, metal);
    pixelRect(context, 6, 1, 12, 3, metal);
    context.restore();
    return;
  }

  if (isArmoredVehicle(unit)) {
    const armor = armorClassFor(unit);
    const half = armor === "armoredCar" ? 15 : armor === "lightTank" ? 17 : armor === "mediumTank" ? 20 : 24;
    const hullTop = armor === "armoredCar" ? -13 : armor === "lightTank" ? -15 : armor === "mediumTank" ? -18 : -21;
    const trackShift = action === "walk" ? phase % 2 : 0;
    if (armor === "armoredCar") {
      for (const wheelX of [-10, 10]) {
        pixelRect(context, wheelX - 4, -3, 8, 8, outline);
        pixelRect(context, wheelX - 3, -2, 6, 6, bodyDark);
        pixelRect(context, wheelX - 1, trackShift, 2, 2, metalLight);
      }
      pixelRect(context, -half, -12, half * 2, 12, outline);
      pixelRect(context, -half + 2, -11, half * 2 - 4, 9, body);
      pixelRect(context, -7, -17, 14, 6, outline);
      pixelRect(context, -5, -16, 10, 4, bodyLight);
      pixelRect(context, 3 - recoil, -16, 18, 3, metal);
      pixelRect(context, 18 - recoil, -17, 5, 5, outline);
      pixelRect(context, -4, -10, 5, 3, "#a9c0ad");
    } else {
      pixelRect(context, -half - 1, -5, half * 2 + 2, 10, outline);
      pixelRect(context, -half, -4, half * 2, 8, bodyDark);
      for (let x = -half + 3 + trackShift; x < half - 2; x += 6) pixelRect(context, x, 1, 3, 2, metalLight);
      pixelRect(context, -half + 1, hullTop, half * 2 - 2, -hullTop - 1, outline);
      pixelRect(context, -half + 3, hullTop + 2, half * 2 - 6, -hullTop - 5, body);
      pixelRect(context, -half + 5, hullTop + 3, Math.max(7, half - 5), 3, bodyLight);
      const turretHalf = armor === "lightTank" ? 6 : armor === "mediumTank" ? 9 : 12;
      const turretY = hullTop - (armor === "heavyTank" ? 9 : 7);
      pixelRect(context, -turretHalf, turretY, turretHalf * 2, armor === "heavyTank" ? 9 : 7, outline);
      pixelRect(context, -turretHalf + 2, turretY + 2, turretHalf * 2 - 4, armor === "heavyTank" ? 5 : 3, bodyLight);
      const barrel = armor === "lightTank" ? 18 : armor === "mediumTank" ? 24 : 29;
      const thickness = armor === "heavyTank" ? 5 : armor === "mediumTank" ? 4 : 3;
      pixelRect(context, turretHalf - recoil, turretY + 2, barrel, thickness, outline);
      pixelRect(context, turretHalf + 1 - recoil, turretY + 3, barrel - 3, Math.max(1, thickness - 2), metalLight);
      pixelRect(context, turretHalf + barrel - 3 - recoil, turretY + 1, 5, thickness + 2, metal);
      if (armor === "heavyTank") {
        pixelRect(context, -half + 2, -11, 5, 8, bodyDark);
        pixelRect(context, half - 7, -11, 5, 8, bodyDark);
      }
    }
    context.restore();
    return;
  }

  if (unit.weapon === "hmg" && action === "shoot") {
    pixelRect(context, -14, -7, 17, 7, outline);
    pixelRect(context, -12, -9, 16, 7, body);
    pixelRect(context, -13, -12, 8, 5, outline);
    pixelRect(context, -11, -11, 7, 4, bodyLight);
    pixelRect(context, 0 - recoil, -10, 24, 4, outline);
    pixelRect(context, 2 - recoil, -9, 22, 2, metalLight);
    pixelRect(context, 17 - recoil, -7, 2, 8, metal);
    pixelRect(context, 23 - recoil, -11, 5, 6, outline);
    pixelRect(context, -16, -4, 6, 3, bodyDark);
    pixelRect(context, 5, -4, 8, 3, bodyDark);
    context.restore();
    return;
  }

  const leftLeg = action === "walk" ? walkPhase * 2 : 0;
  const rightLeg = action === "walk" ? -walkPhase * 2 : 0;
  pixelRect(context, -5 + leftLeg, -4, 4, 8, outline);
  pixelRect(context, 1 + rightLeg, -4, 4, 8, outline);
  pixelRect(context, -4 + leftLeg, -3, 3, 6, bodyDark);
  pixelRect(context, 2 + rightLeg, -3, 3, 6, bodyDark);
  pixelRect(context, -6 + leftLeg, 2, 5, 3, outline);
  pixelRect(context, 1 + rightLeg, 2, 6, 3, outline);
  // A small rear pack and stepped shoulders make the body read from the same elevated angle as the vehicles.
  pixelRect(context, -10, -15, 5, 11, outline);
  pixelRect(context, -9, -14, 4, 9, unit.weapon === "medic" ? "#b8aa83" : bodyDark);
  pixelRect(context, -7, -16, 14, 14, outline);
  pixelRect(context, -5, -15, 10, 12, body);
  pixelRect(context, -4, -14, 8, 3, bodyLight);
  pixelRect(context, -6, -24, 12, 9, outline);
  pixelRect(context, -4, -23, 9, 6, bodyLight);
  pixelRect(context, 1, -20, 5, 4, skin);
  pixelRect(context, -5, -25, 10, 3, bodyDark);
  pixelRect(context, -7, -23, 14, 3, bodyDark);
  const gunLength = unit.weapon === "smg" ? 14 : unit.weapon === "hmg" ? 20 : 18;
  const gunY = action === "shoot" ? -13 : -11;
  pixelRect(context, 2 - recoil, gunY, gunLength, 3, outline);
  pixelRect(context, 1 - recoil, gunY + 1, unit.weapon === "smg" ? 7 : 10, 2, "#795238");
  pixelRect(context, 5 - recoil, gunY + 1, gunLength - 3, 1, metalLight);
  pixelRect(context, 3, -12, 4, 6, skin);
  if (unit.weapon === "smg") pixelRect(context, 8 - recoil, gunY + 3, 3, 5, metal);
  if (unit.weapon === "hmg") {
    pixelRect(context, 13 - recoil, gunY - 1, 7, 5, metal);
    pixelRect(context, -9, -12, 5, 8, "#a98445");
  }
  if (unit.weapon === "medic") {
    pixelRect(context, -4, -13, 8, 8, "#e2e0cf");
    pixelRect(context, -1, -12, 3, 6, "#a52f2c");
    pixelRect(context, -3, -10, 7, 2, "#a52f2c");
    pixelRect(context, -9, -11, 4, 7, "#d5c39a");
  }
  context.restore();
}

function drawPixelMuzzleFlash(context: CanvasRenderingContext2D, point: ScreenPoint, size: number, alpha: number, phase: number) {
  const unit = Math.max(2, Math.round(size / 4));
  context.save();
  context.globalAlpha = alpha;
  context.shadowColor = "#ff9c2f";
  context.shadowBlur = size;
  pixelRect(context, point.x - unit, point.y - unit, unit * 2, unit * 2, "#fff8c8");
  pixelRect(context, point.x - unit * 3, point.y - unit / 2, unit * 6, unit, "#ffbd45");
  pixelRect(context, point.x - unit / 2, point.y - unit * 3, unit, unit * 6, "#ffbd45");
  if (phase % 2 === 0) {
    pixelRect(context, point.x - unit * 2, point.y - unit * 2, unit, unit, "#ff6f2e");
    pixelRect(context, point.x + unit, point.y + unit, unit, unit, "#ff6f2e");
  } else {
    pixelRect(context, point.x + unit, point.y - unit * 2, unit, unit, "#ff6f2e");
    pixelRect(context, point.x - unit * 2, point.y + unit, unit, unit, "#ff6f2e");
  }
  context.restore();
}

function drawPixelExplosion(context: CanvasRenderingContext2D, point: ScreenPoint, progress: number, size: number, seed: number) {
  const fade = Math.max(0, 1 - progress);
  const radius = Math.max(5, Math.round(size * (0.35 + progress * 0.8)));
  context.save();
  context.globalAlpha = fade;
  context.shadowColor = "#ff762f";
  context.shadowBlur = Math.round(size * 0.65);
  const colors = ["#fff3b0", "#ffc34d", "#ef7134", "#7c4330", "#31332d"];
  for (let index = 0; index < 12; index++) {
    const angle = (index / 12) * Math.PI * 2 + seed * 0.001;
    const distance = radius * (0.25 + ((index * 37 + seed) % 70) / 100);
    const block = Math.max(3, Math.round(size * (index % 3 === 0 ? 0.22 : 0.14)));
    const colorIndex = Math.min(colors.length - 1, Math.floor(progress * 3) + index % 2);
    pixelRect(context, point.x + Math.cos(angle) * distance - block / 2, point.y + Math.sin(angle) * distance * 0.62 - block / 2, block, block, colors[colorIndex]);
  }
  pixelRect(context, point.x - radius * 0.3, point.y - radius * 0.25, radius * 0.6, radius * 0.5, progress < 0.45 ? "#fff0a0" : "#5a493b");
  context.restore();
}

function medicHealCapacity(unit: Unit) {
  return 1 + Math.max(1, unit.medicLevel ?? 1);
}

function isInfantryUnit(unit: Unit) {
  return (unit.armorClass ?? "infantry") === "infantry" && unit.weapon !== "artillery";
}

function applySkillToUnit(unit: Unit, skillId: SkillId): Unit {
  if (skillId === "field-command") {
    const nextMaxHp = Math.round(unit.maxHp * 1.08);
    return { ...unit, maxHp: nextMaxHp, hp: Math.min(nextMaxHp, unit.hp + (nextMaxHp - unit.maxHp)) };
  }
  if (skillId === "logistics-network") return { ...unit, attack: Math.round(unit.attack * 1.08) };
  if (skillId === "combined-arms") return { ...unit, range: Number((unit.range * 1.05).toFixed(2)) };
  if (skillId === "infantry-health" && isInfantryUnit(unit)) {
    const nextMaxHp = Math.round(unit.maxHp * 1.15);
    return { ...unit, maxHp: nextMaxHp, hp: Math.min(nextMaxHp, unit.hp + (nextMaxHp - unit.maxHp)) };
  }
  if (skillId === "infantry-fire" && isInfantryUnit(unit)) return { ...unit, attack: Math.round(unit.attack * 1.15) };
  if (skillId === "infantry-range" && isInfantryUnit(unit)) return { ...unit, range: Number((unit.range * 1.1).toFixed(2)) };
  if (skillId === "infantry-drill" && isInfantryUnit(unit)) return { ...unit, cooldownMultiplier: (unit.cooldownMultiplier ?? 1) * 0.88 };
  if (skillId === "artillery-range" && unit.weapon === "artillery") return { ...unit, range: Number((unit.range * 1.12).toFixed(2)) };
  if (skillId === "artillery-drill" && unit.weapon === "artillery") return { ...unit, cooldownMultiplier: (unit.cooldownMultiplier ?? 1) * 0.82 };
  if (skillId === "artillery-power" && unit.weapon === "artillery") return { ...unit, attack: Math.round(unit.attack * 1.2) };
  if (skillId === "artillery-fortification" && unit.weapon === "artillery") {
    const nextMaxHp = Math.round(unit.maxHp * 1.3);
    return { ...unit, maxHp: nextMaxHp, hp: Math.min(nextMaxHp, unit.hp + nextMaxHp - unit.maxHp) };
  }
  if (skillId === "medical-training" && unit.weapon === "medic") return { ...unit, medicLevel: (unit.medicLevel ?? 1) + 1 };
  if (skillId === "medical-range" && unit.weapon === "medic") return { ...unit, medicHealRange: (unit.medicHealRange ?? MEDIC_HEAL_RANGE) * 1.35 };
  if (skillId === "medical-vitality" && unit.weapon === "medic") {
    const nextMaxHp = Math.round(unit.maxHp * 1.25);
    return { ...unit, maxHp: nextMaxHp, hp: Math.min(nextMaxHp, unit.hp + nextMaxHp - unit.maxHp) };
  }
  if (skillId === "field-surgery" && unit.weapon === "medic") return { ...unit, medicHealAmount: Math.round((unit.medicHealAmount ?? MEDIC_HEAL_AMOUNT) * 1.5) };
  if (skillId === "armor-plating" && isArmoredVehicle(unit)) {
    const nextMaxHp = Math.round(unit.maxHp * 1.2);
    return { ...unit, maxHp: nextMaxHp, hp: Math.min(nextMaxHp, unit.hp + nextMaxHp - unit.maxHp) };
  }
  if (skillId === "tank-gunnery" && isArmoredVehicle(unit)) return { ...unit, attack: Math.round(unit.attack * 1.18) };
  return unit;
}

function applyRunSkills(unit: Unit, skills: SkillId[]) {
  return skills.reduce((current, skillId) => applySkillToUnit(current, skillId), unit);
}

function armorClassFor(unit: Unit): ArmorClass {
  return unit.armorClass ?? "infantry";
}

function attackClassFor(unit: Unit): AttackClass {
  if (unit.weapon === "hmg") return "heavyMachineGun";
  if (unit.weapon === "smallCannon") return "smallCannon";
  if (unit.weapon === "largeCannon" || unit.weapon === "artillery") return "largeCannon";
  return "rifle";
}

function isArmoredVehicle(unit: Unit) {
  return armorClassFor(unit) !== "infantry";
}

const UNIT_DAMAGE_MULTIPLIERS: Record<AttackClass, Record<ArmorClass, number>> = {
  rifle: { infantry: 1, armoredCar: 0.04, lightTank: 0.025, mediumTank: 0.015, heavyTank: 0.008 },
  heavyMachineGun: { infantry: 1.05, armoredCar: 0.9, lightTank: 0.45, mediumTank: 0.035, heavyTank: 0.018 },
  smallCannon: { infantry: 0.7, armoredCar: 1.35, lightTank: 0.78, mediumTank: 0, heavyTank: 0 },
  largeCannon: { infantry: 4, armoredCar: 1.5, lightTank: 1.4, mediumTank: 1, heavyTank: 0.68 },
};
const ARTILLERY_INFANTRY_DAMAGE_MULTIPLIER = 1.15;

const BUILDING_DAMAGE_MULTIPLIERS: Record<AttackClass, number> = {
  rifle: 0,
  heavyMachineGun: 0.2,
  smallCannon: 0.65,
  largeCannon: 1.35,
};

const ARMOR_CLASS_NAMES: Record<ArmorClass, string> = {
  infantry: "歩兵",
  armoredCar: "装甲車",
  lightTank: "軽戦車",
  mediumTank: "中戦車",
  heavyTank: "重戦車",
};

const ATTACK_CLASS_NAMES: Record<AttackClass, string> = {
  rifle: "小銃・軽機関銃",
  heavyMachineGun: "重機関銃",
  smallCannon: "小口径砲",
  largeCannon: "大口径砲",
};

function seededSpread(seed: number, attackerId: string, shot: number, axis: number) {
  let hash = Math.floor(seed) + shot * 374761393 + axis * 668265263;
  for (let index = 0; index < attackerId.length; index++) hash = Math.imul(hash ^ attackerId.charCodeAt(index), 2246822519);
  hash = Math.imul(hash ^ (hash >>> 13), 3266489917);
  return ((hash >>> 0) / 4294967295) * 2 - 1;
}

function contactReactionDelay(unitId: string) {
  let hash = 2166136261;
  for (let index = 0; index < unitId.length; index++) {
    hash = Math.imul(hash ^ unitId.charCodeAt(index), 16777619);
  }
  return 60 + ((hash >>> 0) % 640);
}

function isBattlefieldObject(target: CombatTarget): target is BattlefieldObject {
  return "kind" in target;
}

function canDamageTarget(unit: Unit, target: CombatTarget) {
  const attackClass = attackClassFor(unit);
  return isBattlefieldObject(target)
    ? BUILDING_DAMAGE_MULTIPLIERS[attackClass] > 0
    : UNIT_DAMAGE_MULTIPLIERS[attackClass][armorClassFor(target)] > 0;
}

function damageMultiplierFor(attacker: Unit, target: CombatTarget) {
  const attackClass = attackClassFor(attacker);
  if (isBattlefieldObject(target)) return BUILDING_DAMAGE_MULTIPLIERS[attackClass];
  if (attacker.weapon === "artillery" && isInfantryUnit(target)) return ARTILLERY_INFANTRY_DAMAGE_MULTIPLIER;
  const baseMultiplier = UNIT_DAMAGE_MULTIPLIERS[attackClass][armorClassFor(target)];
  const isTankDuel = isArmoredVehicle(attacker)
    && isArmoredVehicle(target)
    && (attackClass === "smallCannon" || attackClass === "largeCannon");
  return baseMultiplier * (isTankDuel ? 2 : 1);
}

function chooseAutomaticTarget(actor: Unit, opponents: Unit[]) {
  const damageableOpponents = opponents.filter((opponent) => canDamageTarget(actor, opponent));
  if (!damageableOpponents.length) return undefined;
  const nearbyInfantry = opponents.filter((opponent) =>
    isInfantryUnit(opponent) && Math.hypot(actor.x - opponent.x, actor.y - opponent.y) <= 2.4,
  );
  const surroundedByInfantry = nearbyInfantry.length >= 3;
  const armoredTargets = damageableOpponents.filter(isArmoredVehicle);
  const preferredTargets = isArmoredVehicle(actor) && !surroundedByInfantry && armoredTargets.length
    ? armoredTargets
    : damageableOpponents;
  return [...preferredTargets].sort((a, b) =>
    Math.hypot(actor.x - a.x, actor.y - a.y) - Math.hypot(actor.x - b.x, actor.y - b.y),
  )[0];
}

function lineBlockingHouse(attacker: GridPoint, target: GridPoint, objects: BattlefieldObject[], ignoredId?: string) {
  const dx = target.x - attacker.x;
  const dy = target.y - attacker.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared < 0.01) return undefined;
  return objects
    .filter((object) => object.kind === "house" && object.blocksBullets && object.id !== ignoredId)
    .map((object) => {
      const progress = ((object.x - attacker.x) * dx + (object.y - attacker.y) * dy) / lengthSquared;
      const closestX = attacker.x + dx * progress;
      const closestY = attacker.y + dy * progress;
      return { object, progress, distance: Math.hypot(object.x - closestX, object.y - closestY) };
    })
    .filter((candidate) => candidate.progress > 0.08 && candidate.progress < 0.92 && candidate.distance < 0.68)
    .sort((a, b) => a.progress - b.progress)[0]?.object;
}

function coverObjectFor(target: Unit, attackers: Unit[], objects: BattlefieldObject[]) {
  const attacker = [...attackers].sort((a, b) => Math.hypot(target.x - a.x, target.y - a.y) - Math.hypot(target.x - b.x, target.y - b.y))[0];
  if (!attacker) return undefined;
  const towardAttacker = { x: attacker.x - target.x, y: attacker.y - target.y };
  return objects
    .filter((object) => Math.hypot(target.x - object.x, target.y - object.y) <= 1.55)
    .filter((object) => (object.x - target.x) * towardAttacker.x + (object.y - target.y) * towardAttacker.y > 0)
    .sort((a, b) => (a.kind === "house" ? -1 : 1) - (b.kind === "house" ? -1 : 1))[0];
}

function calculateAttackImpacts(attackers: Unit[], target: CombatTarget, units: Unit[], objects: BattlefieldObject[]): AttackImpact[] {
  const eligibleAttackers = attackers.filter((unit) => canDamageTarget(unit, target));
  const directDamage = eligibleAttackers.reduce(
    (total, attacker) => total + attacker.attack * damageMultiplierFor(attacker, target),
    0,
  );
  const artilleryAttackers = attackers.filter((unit) => unit.weapon === "artillery");
  const blastRadius = attackers.some((unit) => unit.weapon === "artillery") ? 2.5 : 0;
  const unitImpacts: AttackImpact[] = units
    .filter((unit) => isBattlefieldObject(target)
      ? blastRadius > 0 && Math.hypot(unit.x - target.x, unit.y - target.y) <= blastRadius
      : unit.team === target.team && (unit.id === target.id || (blastRadius > 0 && Math.hypot(unit.x - target.x, unit.y - target.y) <= blastRadius)))
    .map((unit) => {
      const distance = Math.hypot(unit.x - target.x, unit.y - target.y);
      const cover = unit.id === target.id ? coverObjectFor(unit, eligibleAttackers, objects) : undefined;
      const heavyAttack = eligibleAttackers.some((attacker) => attackClassFor(attacker) === "smallCannon" || attackClassFor(attacker) === "largeCannon");
      const coverMultiplier = !cover ? 1 : heavyAttack ? 0.9 : cover.kind === "house" ? 0.5 : 0.72;
      const artilleryDamage = artilleryAttackers.reduce((total, attacker) =>
        total + attacker.attack * damageMultiplierFor(attacker, unit), 0);
      const damage = unit.id === target.id
        ? Math.max(1, Math.round(directDamage * coverMultiplier))
        : Math.round(artilleryDamage * Math.max(0.3, 0.72 - distance / (blastRadius * 5)));
      return { targetId: unit.id, targetName: unit.name, targetType: "unit" as const, damage, remainingHp: Math.max(0, unit.hp - damage) };
    });
  const objectImpacts: AttackImpact[] = objects
    .filter((object) => object.id === target.id || (blastRadius > 0 && Math.hypot(object.x - target.x, object.y - target.y) <= blastRadius))
    .map((object) => {
      const distance = Math.hypot(object.x - target.x, object.y - target.y);
      const artilleryDamage = artilleryAttackers.reduce((total, attacker) =>
        total + attacker.attack * damageMultiplierFor(attacker, object), 0);
      const damage = object.id === target.id
        ? Math.max(1, Math.round(directDamage))
        : Math.round(artilleryDamage * Math.max(0.25, 0.65 - distance / (blastRadius * 5)));
      return { targetId: object.id, targetName: object.name, targetType: "object" as const, damage, remainingHp: Math.max(0, object.hp - damage) };
    });
  return [...unitImpacts, ...objectImpacts].filter((impact) => impact.damage > 0);
}

function attackTiming(attackers: Unit[]) {
  const telegraphDelay = attackers.some((unit) => unit.weapon === "artillery") ? 1200 : 0;
  const impactDelay = Math.max(...attackers.map((unit, index) => {
    const profile = weaponProfile(unit);
    return telegraphDelay + index * 60 + (profile.burst - 1) * profile.shotGap + 28 + profile.flightDuration;
  })) + 20;
  return { impactDelay, duration: impactDelay + 230, telegraphDelay, areaRadius: telegraphDelay ? 2.5 : 0 };
}

function tileAt(x: number, y: number) {
  return MAP[y * MAP_W + x];
}

function elevationAtPosition(x: number, y: number) {
  const x0 = Math.max(0, Math.min(MAP_W - 1, Math.floor(x)));
  const y0 = Math.max(0, Math.min(MAP_H - 1, Math.floor(y)));
  const x1 = Math.min(MAP_W - 1, x0 + 1);
  const y1 = Math.min(MAP_H - 1, y0 + 1);
  const tx = Math.max(0, Math.min(1, x - x0));
  const ty = Math.max(0, Math.min(1, y - y0));
  const top = tileAt(x0, y0).elevation * (1 - tx) + tileAt(x1, y0).elevation * tx;
  const bottom = tileAt(x0, y1).elevation * (1 - tx) + tileAt(x1, y1).elevation * tx;
  return top * (1 - ty) + bottom * ty;
}

function positionCanBeOccupied(unit: Unit, x: number, y: number, blockedObjectCells: Map<string, BattlefieldObject[]>) {
  if (x < 0 || y < 0 || x > MAP_W - 1 || y > MAP_H - 1) return false;
  const tile = tileAt(Math.round(x), Math.round(y));
  if (!tile || tile.blocked) return false;
  const centerX = Math.round(x);
  const centerY = Math.round(y);
  for (let offsetY = -1; offsetY <= 1; offsetY++) {
    for (let offsetX = -1; offsetX <= 1; offsetX++) {
      const nearbyObjects = blockedObjectCells.get(key(centerX + offsetX, centerY + offsetY)) ?? [];
      if (nearbyObjects.some((object) => {
        const clearance = isArmoredVehicle(unit) && object.kind === "house" ? 0.82 : 0.56;
        return Math.hypot(x - object.x, y - object.y) < clearance;
      })) return false;
    }
  }
  return true;
}

const movementDirections = [
  { dx: 1, dy: 0, multiplier: 1 }, { dx: -1, dy: 0, multiplier: 1 }, { dx: 0, dy: 1, multiplier: 1 }, { dx: 0, dy: -1, multiplier: 1 },
  { dx: 1, dy: 1, multiplier: Math.SQRT2 }, { dx: -1, dy: 1, multiplier: Math.SQRT2 },
  { dx: 1, dy: -1, multiplier: Math.SQRT2 }, { dx: -1, dy: -1, multiplier: Math.SQRT2 },
];

function addObjectObstacles(occupied: Set<string>, objects: BattlefieldObject[]) {
  for (const object of objects) {
    if (!object.blocksMovement) continue;
    occupied.add(key(object.x, object.y));
  }
}

function tileCanBeEntered(x: number, y: number, fromX: number, fromY: number, occupied: Set<string>) {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return false;
  const next = tileAt(x, y);
  const current = tileAt(fromX, fromY);
  if (next.blocked || occupied.has(key(x, y)) || Math.abs(next.elevation - current.elevation) > 1) return false;
  const dx = x - fromX;
  const dy = y - fromY;
  if (dx !== 0 && dy !== 0) {
    const sideA = tileAt(fromX + dx, fromY);
    const sideB = tileAt(fromX, fromY + dy);
    if (sideA.blocked || sideB.blocked || occupied.has(key(fromX + dx, fromY)) || occupied.has(key(fromX, fromY + dy))) return false;
  }
  return true;
}

function reachableFrom(unit: Unit, units: Unit[], objects: BattlefieldObject[]) {
  const startX = Math.round(unit.x);
  const startY = Math.round(unit.y);
  const result = new Set<string>([key(startX, startY)]);
  const costs = new Map<string, number>([[key(startX, startY), 0]]);
  const queue = [{ x: startX, y: startY, cost: 0 }];
  const occupied = new Set(units.filter((candidate) => candidate.id !== unit.id).map((candidate) => key(Math.round(candidate.x), Math.round(candidate.y))));
  addObjectObstacles(occupied, objects);

  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const current = queue.shift()!;
    if (current.cost !== costs.get(key(current.x, current.y))) continue;
    for (const { dx, dy, multiplier } of movementDirections) {
      const x = current.x + dx;
      const y = current.y + dy;
      if (!tileCanBeEntered(x, y, current.x, current.y, occupied)) continue;
      const next = tileAt(x, y);
      const nextKey = key(x, y);
      const terrainCost = next.terrain === "mud" || next.terrain === "rubble" ? 2 : 1;
      const cost = current.cost + terrainCost * multiplier;
      if (cost > unit.move || cost >= (costs.get(nextKey) ?? Infinity)) continue;
      costs.set(nextKey, cost);
      result.add(nextKey);
      queue.push({ x, y, cost });
    }
  }
  return result;
}

function findPath(unit: Unit, destination: Tile, units: Unit[], objects: BattlefieldObject[], ignoredUnitIds = new Set<string>(), maxCost = unit.move): GridPoint[] {
  const start = { x: Math.round(unit.x), y: Math.round(unit.y) };
  const startKey = key(start.x, start.y);
  const destinationKey = key(destination.x, destination.y);
  const costs = new Map<string, number>([[startKey, 0]]);
  const previous = new Map<string, string>();
  const points = new Map<string, GridPoint>([[startKey, start]]);
  const queue: Array<GridPoint & { cost: number }> = [{ ...start, cost: 0 }];
  const occupied = new Set(units
    .filter((candidate) => candidate.id !== unit.id && !ignoredUnitIds.has(candidate.id))
    .map((candidate) => key(Math.round(candidate.x), Math.round(candidate.y))));
  addObjectObstacles(occupied, objects);

  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const current = queue.shift()!;
    const currentKey = key(current.x, current.y);
    if (currentKey === destinationKey) break;
    if (current.cost !== costs.get(currentKey)) continue;

    for (const { dx, dy, multiplier } of movementDirections) {
      const x = current.x + dx;
      const y = current.y + dy;
      if (!tileCanBeEntered(x, y, current.x, current.y, occupied)) continue;
      const next = tileAt(x, y);
      const nextKey = key(x, y);
      const terrainCost = next.terrain === "mud" || next.terrain === "rubble" ? 2 : 1;
      const nextCost = current.cost + terrainCost * multiplier;
      if (nextCost > maxCost || nextCost >= (costs.get(nextKey) ?? Infinity)) continue;
      costs.set(nextKey, nextCost);
      previous.set(nextKey, currentKey);
      points.set(nextKey, { x, y });
      queue.push({ x, y, cost: nextCost });
    }
  }

  if (!costs.has(destinationKey)) return [];
  const path: GridPoint[] = [];
  let cursor = destinationKey;
  while (cursor !== startKey) {
    path.unshift(points.get(cursor)!);
    cursor = previous.get(cursor)!;
  }
  return path;
}

function findAttackApproachRoute(unit: Unit, target: CombatTarget, units: Unit[], objects: BattlefieldObject[], ignoredUnitIds = new Set<string>()): GridPoint[] {
  const approachRadius = Math.max(1, Math.floor(unit.range));
  const candidates: Tile[] = [];
  for (let dy = -approachRadius; dy <= approachRadius; dy++) {
    for (let dx = -approachRadius; dx <= approachRadius; dx++) {
      const x = Math.round(target.x) + dx;
      const y = Math.round(target.y) + dy;
      if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) continue;
      const distanceToTarget = Math.hypot(x - target.x, y - target.y);
      if (distanceToTarget > unit.range - 0.35 || distanceToTarget < 1) continue;
      const tile = tileAt(x, y);
      if (!tile.blocked && (unit.weapon === "artillery" || !lineBlockingHouse({ x, y }, target, objects, isBattlefieldObject(target) ? target.id : undefined))) candidates.push(tile);
    }
  }
  candidates.sort((a, b) => Math.hypot(unit.x - a.x, unit.y - a.y) - Math.hypot(unit.x - b.x, unit.y - b.y));
  for (const destination of candidates) {
    const route = findPath(unit, destination, units, objects, ignoredUnitIds, MAP_W * MAP_H * 3);
    if (route.length) return route;
  }
  return [];
}

export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const aircraftImageRef = useRef<HTMLImageElement | null>(null);
  const grassTileImageRef = useRef<CanvasImageSource | null>(null);
  const dirtTileImageRef = useRef<HTMLImageElement | null>(null);
  const largeUnitSpriteImagesRef = useRef<Record<Unit["team"], Partial<Record<LargeUnitSpriteKey, HTMLImageElement>>>>({ ally: {}, enemy: {} });
  const dragStartRef = useRef<ScreenPoint | null>(null);
  const cameraDragRef = useRef<CameraDrag | null>(null);
  const activePointersRef = useRef(new Map<number, ScreenPoint>());
  const pinchGestureRef = useRef<PinchGesture | null>(null);
  const pinchConsumedRef = useRef(false);
  const skillTreePointersRef = useRef(new Map<number, ScreenPoint>());
  const skillTreeDragRef = useRef<CameraDrag | null>(null);
  const skillTreePinchRef = useRef<TreePinchGesture | null>(null);
  const unitsRef = useRef<Unit[]>(INITIAL_UNITS);
  const objectsRef = useRef<BattlefieldObject[]>(INITIAL_OBJECTS);
  const selectedUnitIdsRef = useRef<string[]>([]);
  const attackEffectRef = useRef<AttackEffect | null>(null);
  const attackQueueRef = useRef<AttackEffect[]>([]);
  const aiAttackEffectsRef = useRef<AttackEffect[]>([]);
  const appliedAiEffectsRef = useRef(new Set<number>());
  const aiEffectClockRef = useRef(0);
  const aiEffectSequenceRef = useRef(0);
  const reinforcementSequenceRef = useRef(0);
  const airStrikeRef = useRef<AirStrikeEffect[]>([]);
  const airStrikeAppliedRef = useRef(new Set<number>());
  const airStrikeSequenceRef = useRef(0);
  const terrainLayerRef = useRef<{ canvas: HTMLCanvasElement; cacheKey: string } | null>(null);
  const aiCooldownsRef = useRef(new Map<string, number>());
  const aiContactsRef = useRef(new Map<string, { targetId: string; readyAt: number }>());
  const fallenAlliesRef = useRef(new Map<string, Unit>());
  const supplyChosenRef = useRef(false);
  const purchasingSkillsRef = useRef(new Set<SkillId>());
  const transitioningDayRef = useRef(false);
  const commandPointsRef = useRef(0);
  const gamePhaseRef = useRef<GamePhase>("title");
  const trainingStepRef = useRef(0);
  const timeScaleRef = useRef(1);
  const gameTimeRef = useRef(0);
  const [units, setUnits] = useState(INITIAL_UNITS);
  const [objects, setObjects] = useState(INITIAL_OBJECTS);
  const [selectedUnitIds, setSelectedUnitIds] = useState<string[]>([]);
  const [lastCommandSelectionIds, setLastCommandSelectionIds] = useState<string[]>([]);
  const [selectedTile, setSelectedTile] = useState<Tile>(tileAt(Math.round(4 * MAP_X_SCALE), Math.round(38 * MAP_Y_SCALE)));
  const [showGrid, setShowGrid] = useState(true);
  const [selectionMode, setSelectionMode] = useState(false);
  const [dragRect, setDragRect] = useState<SelectionRect | null>(null);
  const [camera, setCamera] = useState<ScreenPoint>(INITIAL_CAMERA);
  const [zoom, setZoom] = useState(1);
  const [isPanning, setIsPanning] = useState(false);
  const [commandMode, setCommandMode] = useState<CommandMode>(null);
  const [attackEffect, setAttackEffect] = useState<AttackEffect | null>(null);
  const [aiAttackEffects, setAiAttackEffects] = useState<AttackEffect[]>([]);
  const [airStrikes, setAirStrikes] = useState<AirStrikeEffect[]>([]);
  const [airSupportCharges, setAirSupportCharges] = useState(AIR_SUPPORT_CHARGES);
  const [effectFrame, setEffectFrame] = useState(0);
  const [aiEffectFrame, setAiEffectFrame] = useState(0);
  const [gameRunId, setGameRunId] = useState(0);
  const [gamePhase, setGamePhase] = useState<GamePhase>("title");
  const [trainingStep, setTrainingStep] = useState(0);
  const [currentDay, setCurrentDay] = useState(1);
  const [currentWave, setCurrentWave] = useState(0);
  const [spawnCountdown, setSpawnCountdown] = useState(3);
  const [commandPoints, setCommandPoints] = useState(0);
  const [revivedUnitCount, setRevivedUnitCount] = useState(0);
  const [purchasedSkills, setPurchasedSkills] = useState<SkillId[]>([]);
  const [supplyChoices, setSupplyChoices] = useState<SupplyCardId[]>([]);
  const [supplyChosen, setSupplyChosen] = useState(false);
  const [selectedSupplyCard, setSelectedSupplyCard] = useState<SupplyCardId | null>(null);
  const [upgradeStage, setUpgradeStage] = useState<UpgradeStage>("supply");
  const [mobileCommandMenuOpen, setMobileCommandMenuOpen] = useState(false);
  const [mobileIntelOpen, setMobileIntelOpen] = useState(false);
  const [airUnlocked, setAirUnlocked] = useState(false);
  const [airStrikePower, setAirStrikePower] = useState(1);
  const [airStrikeWidth, setAirStrikeWidth] = useState(1);
  const [airSquadronSize, setAirSquadronSize] = useState(1);
  const [skillTreeZoom, setSkillTreeZoom] = useState(0.6);
  const [skillTreePan, setSkillTreePan] = useState<ScreenPoint>({ x: 34, y: 14 });
  const [aircraftSpriteReady, setAircraftSpriteReady] = useState(false);
  const [terrainSpritesReady, setTerrainSpritesReady] = useState(false);
  const [largeUnitSpritesReady, setLargeUnitSpritesReady] = useState(false);
  const [spriteFrame, setSpriteFrame] = useState(0);
  const [, setMessage] = useState("敵部隊を確認中… 接敵まで3秒");
  const [canvasSize, setCanvasSize] = useState({ width: 980, height: 620 });

  const selectedUnits = useMemo(() => units.filter((unit) => selectedUnitIds.includes(unit.id)), [selectedUnitIds, units]);
  const allyUnitCount = units.filter((unit) => unit.team === "ally").length;
  const enemyUnitCount = units.filter((unit) => unit.team === "enemy").length;
  const battleComplete = gamePhase === "victory";
  const selectedUnit = selectedUnits.length === 1 ? selectedUnits[0] : null;
  const selectedObject = objects.find((object) => object.x === selectedTile.x && object.y === selectedTile.y);
  const selectedUnitMoving = Boolean(selectedUnit?.route?.length) || Boolean(selectedUnit && (!Number.isInteger(selectedUnit.x) || !Number.isInteger(selectedUnit.y)));
  const reachable = useMemo(() => selectedUnit && !selectedUnitMoving ? reachableFrom(selectedUnit, units, objects) : new Set<string>(), [objects, selectedUnit, selectedUnitMoving, units]);

  const worldToScreen = useCallback((x: number, y: number, elevation: number): ScreenPoint => ({
    x: Math.round(canvasSize.width / 2 + (x - y) * (TILE_W / 2) + 10),
    y: Math.round(78 + (x + y) * (TILE_H / 2) - elevation * LEVEL_H),
  }), [canvasSize.width]);

  const screenPoint = useCallback((tile: Tile) => worldToScreen(tile.x, tile.y, tile.elevation), [worldToScreen]);
  const unitScreenPoint = useCallback((unit: Unit) => worldToScreen(unit.x, unit.y, elevationAtPosition(unit.x, unit.y)), [worldToScreen]);
  const objectScreenPoint = useCallback((object: BattlefieldObject) => worldToScreen(object.x, object.y, elevationAtPosition(object.x, object.y)), [worldToScreen]);

  const rememberFallenAlly = useCallback((unit: Unit) => {
    if (unit.team !== "ally" || gamePhaseRef.current !== "playing") return;
    fallenAlliesRef.current.set(unit.id, {
      ...unit,
      hp: unit.maxHp,
      route: [],
      manualOrder: false,
      manualAttackTargetId: undefined,
      holdPosition: false,
    });
  }, []);

  useEffect(() => {
    unitsRef.current = units;
  }, [units]);

  useEffect(() => {
    objectsRef.current = objects;
  }, [objects]);

  useEffect(() => {
    selectedUnitIdsRef.current = selectedUnitIds;
  }, [selectedUnitIds]);

  useEffect(() => {
    attackEffectRef.current = attackEffect;
  }, [attackEffect]);

  useEffect(() => {
    let frame = 0;
    let previousTime = performance.now();
    const applyParallelDamage = (effect: AttackEffect) => {
      setUnits((current) => current.flatMap((unit) => {
        const impact = effect.impacts.find((candidate) => candidate.targetType === "unit" && candidate.targetId === unit.id);
        const escapedArea = Boolean(impact && effect.areaRadius && Math.hypot(unit.x - effect.target.x, unit.y - effect.target.y) > effect.areaRadius);
        if (!impact || escapedArea) return [unit];
        const remainingHp = Math.max(0, unit.hp - impact.damage);
        if (remainingHp > 0) return [{ ...unit, hp: remainingHp }];
        rememberFallenAlly(unit);
        return [];
      }));
      setObjects((current) => current.flatMap((object) => {
        const impact = effect.impacts.find((candidate) => candidate.targetType === "object" && candidate.targetId === object.id);
        if (!impact) return [object];
        const remainingHp = Math.max(0, object.hp - impact.damage);
        return remainingHp > 0 ? [{ ...object, hp: remainingHp }] : [];
      }));
    };
    const animateParallelEffects = (time: number) => {
      aiEffectClockRef.current += Math.min(time - previousTime, 50) * timeScaleRef.current;
      previousTime = time;
      const clock = aiEffectClockRef.current;
      const active = aiAttackEffectsRef.current;
      const activeAirStrikes = airStrikeRef.current;
      if (active.length || activeAirStrikes.length) setAiEffectFrame(clock);
      for (const effect of active) {
        if (clock - effect.startedAt >= effect.impactDelay && !appliedAiEffectsRef.current.has(effect.spreadSeed)) {
          appliedAiEffectsRef.current.add(effect.spreadSeed);
          applyParallelDamage(effect);
        }
      }
      for (const activeAirStrike of activeAirStrikes) {
        if (clock - activeAirStrike.startedAt < activeAirStrike.impactDelay || airStrikeAppliedRef.current.has(activeAirStrike.id)) continue;
        airStrikeAppliedRef.current.add(activeAirStrike.id);
        setUnits((current) => current.flatMap((unit) => {
          if (unit.team !== "enemy") return [unit];
          const strikeStrength = carpetStrikeStrength(activeAirStrike, unit);
          if (strikeStrength <= 0) return [unit];
          const damage = Math.max(25, Math.round(AIRSTRIKE_CARPET_DAMAGE * activeAirStrike.damageMultiplier * strikeStrength));
          const remainingHp = Math.max(0, unit.hp - damage);
          return remainingHp > 0 ? [{ ...unit, hp: remainingHp }] : [];
        }));
        setObjects((current) => current.flatMap((object) => {
          const strikeStrength = carpetStrikeStrength(activeAirStrike, object);
          if (strikeStrength <= 0) return [object];
          const damage = Math.max(35, Math.round((AIRSTRIKE_CARPET_DAMAGE + 20) * activeAirStrike.damageMultiplier * strikeStrength));
          const remainingHp = Math.max(0, object.hp - damage);
          return remainingHp > 0 ? [{ ...object, hp: remainingHp }] : [];
        }));
      }
      const remainingAirStrikes = activeAirStrikes.filter((strike) => clock - strike.startedAt < strike.duration);
      if (remainingAirStrikes.length !== activeAirStrikes.length) {
        for (const strike of activeAirStrikes) {
          if (!remainingAirStrikes.includes(strike)) airStrikeAppliedRef.current.delete(strike.id);
        }
        airStrikeRef.current = remainingAirStrikes;
        setAirStrikes(remainingAirStrikes);
      }
      const expired = active.filter((effect) => clock - effect.startedAt >= effect.duration);
      if (expired.length) {
        for (const effect of expired) appliedAiEffectsRef.current.delete(effect.spreadSeed);
        setAiAttackEffects((current) => current.filter((effect) => clock - effect.startedAt < effect.duration));
      }
      frame = requestAnimationFrame(animateParallelEffects);
    };
    frame = requestAnimationFrame(animateParallelEffects);
    return () => cancelAnimationFrame(frame);
  }, [rememberFallenAlly]);

  useEffect(() => {
    aiAttackEffectsRef.current = aiAttackEffects;
  }, [aiAttackEffects]);

  useEffect(() => {
    airStrikeRef.current = airStrikes;
  }, [airStrikes]);

  useEffect(() => {
    gamePhaseRef.current = gamePhase;
    timeScaleRef.current = gamePhase === "playing" || gamePhase === "training" ? (selectionMode ? 0.25 : 1) : 0;
  }, [gamePhase, selectionMode]);

  useEffect(() => {
    if (gamePhase !== "playing" && gamePhase !== "training") return;
    const timer = window.setInterval(() => setSpriteFrame((current) => (current + 1) % 240), selectionMode ? 500 : 125);
    return () => window.clearInterval(timer);
  }, [gamePhase, selectionMode]);

  useEffect(() => {
    trainingStepRef.current = trainingStep;
  }, [trainingStep]);

  useEffect(() => {
    if (gamePhase !== "training") return;
    const drill = trainingDrillForStep(trainingStep);
    if (!drill || units.some((unit) => unit.id === drill.traineeId)) return;
    const timer = window.setTimeout(() => {
      setUnits(drill.units.map((unit) => ({ ...unit, route: [] })));
      setObjects([]);
      setSelectedUnitIds([]);
      setSelectionMode(false);
      setCommandMode(null);
      setAttackEffect(null);
      setAiAttackEffects([]);
      attackQueueRef.current = [];
      aiCooldownsRef.current.clear();
      aiContactsRef.current.clear();
      const trainee = drill.units.find((unit) => unit.id === drill.traineeId);
      if (trainee) setSelectedTile(tileAt(Math.round(trainee.x), Math.round(trainee.y)));
      setMessage(`${drill.stepTitle}：青い教導部隊を選択して演習を開始してください`);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [gamePhase, trainingStep, units]);

  useEffect(() => {
    if (gamePhase !== "training") return;
    const trainee = units.find((unit) => unit.id === "training-rifle");
    const targetAlive = units.some((unit) => unit.id === "training-dummy");
    const selectedTrainee = selectedUnitIds.includes("training-rifle");
    const reachedMoveTarget = Boolean(trainee
      && Math.hypot(trainee.x - TRAINING_MOVE_TARGET.x, trainee.y - TRAINING_MOVE_TARGET.y) < 0.65
      && !trainee.route?.length);
    const holdingPosition = Boolean(trainee?.holdPosition);
    const reachedCover = Boolean(trainee
      && Math.hypot(trainee.x - TRAINING_COVER.x, trainee.y - TRAINING_COVER.y) <= 1.8
      && !trainee.route?.length
      && !trainee.holdPosition);
    const airTargetsAlive = units.some((unit) => unit.id.startsWith("training-air-"));
    const drill = trainingDrillForStep(trainingStep);
    const drillLoaded = Boolean(drill && units.some((unit) => unit.id === drill.traineeId));
    const drillTargetAlive = Boolean(drill?.targetId && units.some((unit) => unit.id === drill.targetId));
    const drillPatient = drill?.patientId ? units.find((unit) => unit.id === drill.patientId) : undefined;
    const drillComplete = Boolean(drillLoaded && (
      drill?.goal === "attack" ? !drillTargetAlive : drillPatient && drillPatient.hp >= drillPatient.maxHp
    ));
    const nextStep = trainingStep === 0 && selectedTrainee
      ? 1
      : trainingStep === 1 && reachedMoveTarget
        ? 2
        : trainingStep === 2 && !targetAlive
          ? 3
          : trainingStep === 3 && holdingPosition
            ? 4
            : trainingStep === 4 && reachedCover
              ? 5
              : trainingStep === 5 && !airTargetsAlive
                ? 6
                : drillComplete
                  ? Math.min(TRAINING_COMPLETE_STEP, trainingStep + 1)
          : null;
    if (nextStep === null) return;
    const timer = window.setTimeout(() => {
      setTrainingStep(nextStep);
      if (nextStep !== 1) {
        setSelectionMode(false);
        setSelectedUnitIds([]);
      }
      setCommandMode(null);
      setMessage(`${TRAINING_STEPS[nextStep].title}：${TRAINING_STEPS[nextStep].description}`);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [gamePhase, selectedUnitIds, trainingStep, units]);

  useEffect(() => {
    commandPointsRef.current = commandPoints;
  }, [commandPoints]);

  useEffect(() => {
    if (gamePhase !== "playing" || allyUnitCount > 0) return;
    const timer = window.setTimeout(() => {
      setSelectionMode(false);
      setCommandMode(null);
      setSelectedUnitIds([]);
      setGamePhase("gameover");
      setMessage("味方部隊全滅。作戦は失敗しました");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [allyUnitCount, gamePhase]);

  useEffect(() => {
    const image = new Image();
    image.decoding = "sync";
    image.onload = () => {
      aircraftImageRef.current = image;
      setAircraftSpriteReady(true);
    };
    image.src = AIRCRAFT_SPRITE_PATH;
    return () => {
      image.onload = null;
    };
  }, []);

  useEffect(() => {
    let loadedCount = 0;
    let cancelled = false;
    const spriteEntries = (
      Object.entries(LARGE_UNIT_SPRITE_PATHS) as [Unit["team"], Record<LargeUnitSpriteKey, string>][]
    ).flatMap(([team, paths]) => (Object.entries(paths) as [LargeUnitSpriteKey, string][]).map(([spriteKey, path]) => ({ team, spriteKey, path })));
    const images = spriteEntries.map(({ team, spriteKey, path }) => {
      const image = new Image();
      image.decoding = "sync";
      image.onload = () => {
        largeUnitSpriteImagesRef.current[team][spriteKey] = image;
        loadedCount += 1;
        if (!cancelled && loadedCount === spriteEntries.length) setLargeUnitSpritesReady(true);
      };
      image.src = path;
      return image;
    });
    return () => {
      cancelled = true;
      images.forEach((image) => { image.onload = null; });
    };
  }, []);

  useEffect(() => {
    const grassImage = new Image();
    const dirtImage = new Image();
    let loadedCount = 0;
    let cancelled = false;
    const handleLoad = () => {
      loadedCount += 1;
      if (!cancelled && loadedCount === 2) setTerrainSpritesReady(true);
    };
    grassImage.decoding = "sync";
    dirtImage.decoding = "sync";
    grassImage.onload = () => {
      const mutedGrass = document.createElement("canvas");
      mutedGrass.width = TILE_W;
      mutedGrass.height = TILE_W;
      const mutedGrassContext = mutedGrass.getContext("2d");
      if (mutedGrassContext) {
        mutedGrassContext.imageSmoothingEnabled = false;
        mutedGrassContext.filter = GRASS_TILE_FILTER;
        mutedGrassContext.drawImage(grassImage, 0, 0, TILE_W, TILE_W);
        mutedGrassContext.filter = "none";
        grassTileImageRef.current = mutedGrass;
      } else {
        grassTileImageRef.current = grassImage;
      }
      handleLoad();
    };
    dirtImage.onload = handleLoad;
    dirtTileImageRef.current = dirtImage;
    grassImage.src = GRASS_TILE_PATH;
    dirtImage.src = DIRT_TILE_PATH;
    return () => {
      cancelled = true;
      grassImage.onload = null;
      dirtImage.onload = null;
    };
  }, []);

  useEffect(() => {
    if (gamePhase !== "playing" || allyUnitCount === 0) return;
    if (enemyUnitCount > 0) return;
    if (currentWave >= TOTAL_WAVES) {
      const timer = window.setTimeout(() => {
        setSpawnCountdown(0);
        if (currentDay >= TOTAL_DAYS) {
          setGamePhase("victory");
          setMessage("5日間の防衛に成功。作戦完了");
        } else {
          const fallenAllies = [...fallenAlliesRef.current.values()];
          const restoredRoster = [...new Map(
            [...unitsRef.current.filter((unit) => unit.team === "ally"), ...fallenAllies]
              .map((unit) => [unit.id, { ...unit, hp: unit.maxHp }]),
          ).values()];
          fallenAlliesRef.current.clear();
          unitsRef.current = restoredRoster;
          setUnits(restoredRoster);
          setRevivedUnitCount(fallenAllies.length);
          setSupplyChoices(drawSupplyCards(restoredRoster, airUnlocked));
          setSupplyChosen(false);
          setSelectedSupplyCard(null);
          setUpgradeStage("supply");
          setMobileCommandMenuOpen(false);
          setMobileIntelOpen(false);
          supplyChosenRef.current = false;
          transitioningDayRef.current = false;
          setCommandPoints((current) => current + COMMAND_POINTS_PER_DAY);
          setSkillTreeZoom(0.6);
          setSkillTreePan({ x: 34, y: 14 });
          setSelectedUnitIds([]);
          setLastCommandSelectionIds([]);
          setSelectionMode(false);
          setCommandMode(null);
          setGamePhase("upgrade");
          setMessage(fallenAllies.length > 0
            ? `${currentDay}日目を突破。撃破された${fallenAllies.length}部隊を再編しました`
            : `${currentDay}日目を突破。補給と作戦強化を選択してください`);
        }
      }, 0);
      return () => window.clearTimeout(timer);
    }
    const nextWaveIndex = currentWave;
    let elapsed = 0;
    let previousTime = performance.now();
    let spawned = false;
    const timer = window.setInterval(() => {
      const now = performance.now();
      elapsed += (now - previousTime) * timeScaleRef.current;
      previousTime = now;
      setSpawnCountdown(Math.max(0, Math.ceil((3200 - elapsed) / 1000)));
      if (spawned || elapsed < 3200) return;
      spawned = true;
      setSpawnCountdown(0);
      setUnits((current) => {
        if (current.some((unit) => unit.team === "enemy")) return current;
        const survivors = current.filter((unit) => unit.team !== "enemy");
        return [...survivors, ...placeWaveInOpenTiles(ENEMY_DAYS[currentDay - 1][nextWaveIndex], survivors, objectsRef.current)];
      });
      setCurrentWave(nextWaveIndex + 1);
      setMessage(`DAY ${currentDay} / WAVE ${nextWaveIndex + 1}: ${ENEMY_WAVE_NAMES[nextWaveIndex]} が北東方面に出現`);
    }, 100);
    return () => window.clearInterval(timer);
  }, [airUnlocked, allyUnitCount, currentDay, currentWave, enemyUnitCount, gamePhase, gameRunId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const parent = canvas.parentElement;
      const parentWidth = Math.round(parent?.clientWidth ?? 980);
      const compactViewport = window.matchMedia("(max-width: 680px), (max-width: 900px) and (pointer: coarse)").matches;
      // On phones the canvas backing store must follow the actual viewport width.
      // Keeping the desktop-only 720px minimum compressed a 720px scene into a
      // narrow CSS box while preserving the full screen height, making the map
      // and every unit look unnaturally tall.
      const width = compactViewport ? Math.max(280, parentWidth) : Math.max(720, parentWidth);
      // In compact layouts the canvas sits behind full-screen dialogs while on
      // the title/upgrade screen. Reading that wrapper's content-driven height
      // creates a resize feedback loop, so use the real visual viewport instead.
      const parentHeight = compactViewport
        ? Math.round(window.visualViewport?.height ?? window.innerHeight)
        : Math.round(parent?.clientHeight || width * 0.78);
      const height = compactViewport ? Math.max(280, parentHeight) : Math.max(480, parentHeight);
      setCanvasSize({ width, height });
    };
    resize();
    const observer = new ResizeObserver(resize);
    if (canvas.parentElement) observer.observe(canvas.parentElement);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!attackEffect) return;
    let frame = 0;
    let previousTime = performance.now();
    let virtualElapsed = 0;
    let damageApplied = false;
    const applyDamage = () => {
      setUnits((current) => current.flatMap((unit) => {
        const impact = attackEffect.impacts.find((candidate) => candidate.targetId === unit.id);
        const escapedArea = Boolean(impact && attackEffect.areaRadius && Math.hypot(unit.x - attackEffect.target.x, unit.y - attackEffect.target.y) > attackEffect.areaRadius);
        if (impact && !escapedArea) {
          const remainingHp = Math.max(0, unit.hp - impact.damage);
          if (remainingHp > 0) return [{ ...unit, hp: remainingHp }];
          rememberFallenAlly(unit);
          return [];
        }
        if (attackEffect.releaseManual && attackEffect.attackerIds.includes(unit.id)) {
          return [{ ...unit, manualOrder: false, manualAttackTargetId: undefined }];
        }
        return [unit];
      }));
      setObjects((current) => current.flatMap((object) => {
        const impact = attackEffect.impacts.find((candidate) => candidate.targetType === "object" && candidate.targetId === object.id);
        if (!impact) return [object];
        const remainingHp = Math.max(0, object.hp - impact.damage);
        return remainingHp > 0 ? [{ ...object, hp: remainingHp }] : [];
      }));
      setMessage(attackEffect.impacts.length > 1
        ? `火砲着弾：最大${attackEffect.impacts.length}部隊へ範囲ダメージ`
        : `${attackEffect.targetName}に${attackEffect.damage}ダメージ`);
    };
    const animateEffect = (time: number) => {
      virtualElapsed += Math.min(time - previousTime, 50) * timeScaleRef.current;
      previousTime = time;
      setEffectFrame(attackEffect.startedAt + virtualElapsed);
      if (!damageApplied && virtualElapsed >= attackEffect.impactDelay) {
        damageApplied = true;
        applyDamage();
      }
      if (virtualElapsed < attackEffect.duration) {
        frame = requestAnimationFrame(animateEffect);
      } else {
        const next = attackQueueRef.current.shift();
        if (next) {
          const startedAt = performance.now();
          setEffectFrame(startedAt);
          setAttackEffect({ ...next, startedAt });
        } else {
          setAttackEffect(null);
        }
      }
    };
    frame = requestAnimationFrame(animateEffect);
    return () => cancelAnimationFrame(frame);
  }, [attackEffect, rememberFallenAlly]);

  useEffect(() => {
    let frame = 0;
    let previousTime = performance.now();
    const moveSpeed = 1.35;
    const animate = (time: number) => {
      const delta = Math.min((time - previousTime) / 1000, 0.05) * timeScaleRef.current;
      previousTime = time;
      setUnits((current) => {
        const blockedObjectCells = new Map<string, BattlefieldObject[]>();
        for (const object of objectsRef.current) {
          if (!object.blocksMovement) continue;
          const cellKey = key(object.x, object.y);
          blockedObjectCells.set(cellKey, [...(blockedObjectCells.get(cellKey) ?? []), object]);
        }
        const separation = new Map<string, ScreenPoint>();
        const infantry = current.filter(isInfantryUnit);
        for (let leftIndex = 0; leftIndex < infantry.length; leftIndex++) {
          for (let rightIndex = leftIndex + 1; rightIndex < infantry.length; rightIndex++) {
            const left = infantry[leftIndex];
            const right = infantry[rightIndex];
            let dx = left.x - right.x;
            let dy = left.y - right.y;
            let distance = Math.hypot(dx, dy);
            if (distance >= INFANTRY_SOFT_COLLISION_DISTANCE) continue;
            if (distance < 0.001) {
              const angle = ((leftIndex * 37 + rightIndex * 71) % 360) * Math.PI / 180;
              dx = Math.cos(angle) * 0.001;
              dy = Math.sin(angle) * 0.001;
              distance = 0.001;
            }
            const strength = INFANTRY_SEPARATION_SPEED * (1 - distance / INFANTRY_SOFT_COLLISION_DISTANCE);
            const pushX = dx / distance * strength;
            const pushY = dy / distance * strength;
            const leftPush = separation.get(left.id) ?? { x: 0, y: 0 };
            const rightPush = separation.get(right.id) ?? { x: 0, y: 0 };
            separation.set(left.id, { x: leftPush.x + pushX, y: leftPush.y + pushY });
            separation.set(right.id, { x: rightPush.x - pushX, y: rightPush.y - pushY });
          }
        }

        let changed = false;
        const nextUnits = current.map((unit) => {
          if (unit.holdPosition) {
            if (unit.route?.length || unit.manualOrder) {
              changed = true;
              return { ...unit, route: [], manualOrder: false };
            }
            return unit;
          }
          const step = moveSpeed * (unit.speed ?? 1) * delta;
          let route = unit.route ?? [];
          let baseX = unit.x;
          let baseY = unit.y;
          let desiredX = 0;
          let desiredY = 0;
          let routeChanged = false;

          if (route.length) {
            const target = route[0];
            const dx = target.x - unit.x;
            const dy = target.y - unit.y;
            const distance = Math.hypot(dx, dy);
            const arrivalDistance = route.length > 1 ? 0.22 : Math.max(step, 0.001);
            if (distance <= arrivalDistance) {
              if (route.length === 1) {
                baseX = target.x;
                baseY = target.y;
              }
              route = route.slice(1);
              routeChanged = true;
            }

            if (route.length) {
              const steeringTarget = route[0];
              const steeringDx = steeringTarget.x - unit.x;
              const steeringDy = steeringTarget.y - unit.y;
              const steeringDistance = Math.hypot(steeringDx, steeringDy);
              if (steeringDistance > 0.001) {
                desiredX = steeringDx / steeringDistance;
                desiredY = steeringDy / steeringDistance;
                if (isInfantryUnit(unit) && route.length > 1 && steeringDistance < ROUTE_CORNER_BLEND_DISTANCE) {
                  const lookAheadDx = route[1].x - unit.x;
                  const lookAheadDy = route[1].y - unit.y;
                  const lookAheadDistance = Math.hypot(lookAheadDx, lookAheadDy);
                  if (lookAheadDistance > 0.001) {
                    const blend = (1 - steeringDistance / ROUTE_CORNER_BLEND_DISTANCE) * 0.65;
                    desiredX = desiredX * (1 - blend) + lookAheadDx / lookAheadDistance * blend;
                    desiredY = desiredY * (1 - blend) + lookAheadDy / lookAheadDistance * blend;
                    const blendedLength = Math.hypot(desiredX, desiredY);
                    desiredX /= blendedLength;
                    desiredY /= blendedLength;
                  }
                }
              }
            }
          }

          const push = separation.get(unit.id) ?? { x: 0, y: 0 };
          const pushLength = Math.hypot(push.x, push.y);
          const pushScale = pushLength > INFANTRY_SEPARATION_SPEED ? INFANTRY_SEPARATION_SPEED / pushLength : 1;
          const routeX = baseX + desiredX * step;
          const routeY = baseY + desiredY * step;
          let candidateX = routeX + push.x * pushScale * delta;
          let candidateY = routeY + push.y * pushScale * delta;
          if (!positionCanBeOccupied(unit, candidateX, candidateY, blockedObjectCells)) {
            candidateX = routeX;
            candidateY = routeY;
          }
          if (!positionCanBeOccupied(unit, candidateX, candidateY, blockedObjectCells)) {
            candidateX = unit.x;
            candidateY = unit.y;
          }

          const moved = Math.hypot(candidateX - unit.x, candidateY - unit.y) > 0.0001;
          if (!moved && !routeChanged) return unit;
          changed = true;
          return {
            ...unit,
            x: candidateX,
            y: candidateY,
            route,
            manualOrder: route.length ? unit.manualOrder : Boolean(unit.manualAttackTargetId),
          };
        });
        return changed ? nextUnits : current;
      });
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const runAllUnitsAiTick = () => {
      const trainingMode = gamePhaseRef.current === "training";
      if (trainingMode && trainingStepRef.current < 2) return;
      const snapshot = unitsRef.current;
      const objectSnapshot = objectsRef.current;
      const now = gameTimeRef.current;
      if (!snapshot.some((unit) => unit.team === "ally") || !snapshot.some((unit) => unit.team === "enemy")) return;

      const attackerIsBusy = (unitId: string) =>
        attackEffectRef.current?.attackerIds.includes(unitId)
        || attackQueueRef.current.some((effect) => effect.attackerIds.includes(unitId))
        || aiAttackEffectsRef.current.some((effect) => effect.attackerIds.includes(unitId));
      const attackGroups = new Map<string, { target: CombatTarget; attackers: Unit[] }>();
      const routeUpdates = new Map<string, { route: GridPoint[]; manualOrder: boolean }>();
      const clearedManualTargets = new Set<string>();
      const healingByTarget = new Map<string, number>();
      const healingMedics = new Set<string>();
      const alliedIds = new Set(snapshot.filter((unit) => unit.team === "ally").map((unit) => unit.id));
      const enemyIds = new Set(snapshot.filter((unit) => unit.team === "enemy").map((unit) => unit.id));

      for (const medic of snapshot.filter((unit) => unit.weapon === "medic")) {
        const trainingDrill = trainingMode ? trainingDrillForStep(trainingStepRef.current) : undefined;
        if (trainingDrill?.goal === "heal"
          && medic.id === trainingDrill.traineeId
          && !selectedUnitIdsRef.current.includes(medic.id)) continue;
        if (medic.manualAttackTargetId || (medic.manualOrder && medic.route?.length) || attackerIsBusy(medic.id)) continue;
        const patients = snapshot
          .filter((unit) => unit.id !== medic.id && unit.team === medic.team && isInfantryUnit(unit) && unit.hp < unit.maxHp)
          .filter((unit) => Math.hypot(medic.x - unit.x, medic.y - unit.y) <= (medic.medicHealRange ?? MEDIC_HEAL_RANGE))
          .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp
            || Math.hypot(medic.x - a.x, medic.y - a.y) - Math.hypot(medic.x - b.x, medic.y - b.y))
          .slice(0, medicHealCapacity(medic));
        if (!patients.length) continue;
        healingMedics.add(medic.id);
        if (medic.route?.length && !medic.manualOrder) routeUpdates.set(medic.id, { route: [], manualOrder: false });
        for (const patient of patients) {
          healingByTarget.set(patient.id, (healingByTarget.get(patient.id) ?? 0) + (medic.medicHealAmount ?? MEDIC_HEAL_AMOUNT));
        }
      }

      for (const actor of snapshot) {
        if (trainingMode && (actor.team === "enemy" || !actor.manualAttackTargetId)) continue;
        if (healingMedics.has(actor.id)) continue;
        const opponents = snapshot.filter((unit) => unit.team !== actor.team);
        if (!opponents.length) continue;

        const orderedTarget = actor.manualAttackTargetId
          ? snapshot.find((unit) => unit.id === actor.manualAttackTargetId) ?? objectSnapshot.find((object) => object.id === actor.manualAttackTargetId)
          : undefined;
        if (actor.manualAttackTargetId && !orderedTarget) {
          aiContactsRef.current.delete(actor.id);
          clearedManualTargets.add(actor.id);
          continue;
        }
        if (orderedTarget && !canDamageTarget(actor, orderedTarget)) {
          aiContactsRef.current.delete(actor.id);
          clearedManualTargets.add(actor.id);
          continue;
        }
        const automaticTarget = chooseAutomaticTarget(actor, opponents);
        const intendedTarget = orderedTarget ?? automaticTarget;
        if (!intendedTarget) {
          aiContactsRef.current.delete(actor.id);
          continue;
        }
        const intendedTargetDistance = Math.hypot(actor.x - intendedTarget.x, actor.y - intendedTarget.y);
        const engagementDistance = Math.max(5.5, actor.range + 2.5);
        const shouldInterruptAutoMovement = Boolean(
          actor.route?.length
          && !actor.manualOrder
          && intendedTargetDistance <= engagementDistance,
        );

        // Explicit movement/attack orders keep priority. Autonomous marching stops as soon as an enemy is nearby.
        if (actor.route?.length && !shouldInterruptAutoMovement) {
          aiContactsRef.current.delete(actor.id);
          continue;
        }
        if (shouldInterruptAutoMovement) {
          routeUpdates.set(actor.id, { route: [], manualOrder: false });
          aiCooldownsRef.current.delete(actor.id);
        }
        if (attackerIsBusy(actor.id) || (aiCooldownsRef.current.get(actor.id) ?? 0) > now) continue;

        const blockingHouse = actor.weapon === "artillery"
          ? undefined
          : lineBlockingHouse(actor, intendedTarget, objectSnapshot, isBattlefieldObject(intendedTarget) ? intendedTarget.id : undefined);
        // Houses block direct fire, but autonomous AI must never silently replace an enemy unit
        // with the blocking building. It moves to a clear firing position instead. Explicit player
        // attack orders against a building remain valid.
        const target: CombatTarget = intendedTarget;
        const targetDistance = Math.hypot(actor.x - target.x, actor.y - target.y);
        const hasClearShot = actor.weapon === "artillery" || !blockingHouse;

        if (targetDistance <= actor.range && hasClearShot && canDamageTarget(actor, target)) {
          const contact = aiContactsRef.current.get(actor.id);
          if (!contact || contact.targetId !== target.id) {
            aiContactsRef.current.set(actor.id, { targetId: target.id, readyAt: now + contactReactionDelay(actor.id) });
            continue;
          }
          if (now < contact.readyAt) continue;
          const groupKey = `${actor.team}:${target.id}`;
          const group = attackGroups.get(groupKey);
          if (group) group.attackers.push(actor);
          else attackGroups.set(groupKey, { target, attackers: [actor] });
          aiCooldownsRef.current.set(actor.id, now + weaponProfile(actor).cooldown);
          continue;
        }

        aiContactsRef.current.delete(actor.id);
        if (actor.holdPosition) continue;
        // Friendly formations are not static walls. Units may plan through their own line,
        // then the movement layer's soft separation keeps infantry from visually stacking.
        const friendlyIds = actor.team === "ally" ? alliedIds : enemyIds;
        const route = findAttackApproachRoute(actor, target, snapshot, objectSnapshot, friendlyIds);
        if (route.length) {
          routeUpdates.set(actor.id, { route, manualOrder: Boolean(actor.manualAttackTargetId) });
          aiCooldownsRef.current.set(actor.id, now + 900);
        } else if (actor.manualAttackTargetId) {
          clearedManualTargets.add(actor.id);
        } else {
          aiCooldownsRef.current.set(actor.id, now + 800);
        }
      }

      if (routeUpdates.size || clearedManualTargets.size || healingByTarget.size) {
        setUnits((current) => current.map((unit) => {
          const update = routeUpdates.get(unit.id);
          const healing = healingByTarget.get(unit.id);
          let nextUnit = update ? { ...unit, route: update.route, manualOrder: update.manualOrder } : unit;
          if (clearedManualTargets.has(unit.id)) nextUnit = { ...nextUnit, manualOrder: false, manualAttackTargetId: undefined };
          if (healing) nextUnit = { ...nextUnit, hp: Math.min(nextUnit.maxHp, nextUnit.hp + healing), lastHealedAt: now };
          return nextUnit;
        }));
      }

      const parallelEffects: AttackEffect[] = [];
      for (const { target, attackers } of attackGroups.values()) {
        const impacts = calculateAttackImpacts(attackers, target, snapshot, objectSnapshot);
        const primaryImpact = impacts.find((impact) => impact.targetId === target.id);
        if (!primaryImpact) continue;
        const timing = attackTiming(attackers);
        const startedAt = aiEffectClockRef.current;
        const effect: AttackEffect = {
          attackerIds: attackers.map((attacker) => attacker.id),
          target: { x: target.x, y: target.y },
          targetId: target.id,
          targetName: target.name,
          damage: primaryImpact.damage,
          remainingHp: primaryImpact.remainingHp,
          impacts,
          startedAt,
          impactDelay: timing.impactDelay,
          duration: timing.duration,
          telegraphDelay: timing.telegraphDelay,
          areaRadius: timing.areaRadius,
          parallel: true,
          spreadSeed: Date.now() + ++aiEffectSequenceRef.current * 997,
        };
        parallelEffects.push(effect);
      }
      if (parallelEffects.length) setAiAttackEffects((current) => [...current, ...parallelEffects]);
    };

    let previousTime = performance.now();
    let accumulator = 0;
    const timer = window.setInterval(() => {
      const now = performance.now();
      const virtualDelta = (now - previousTime) * timeScaleRef.current;
      previousTime = now;
      gameTimeRef.current += virtualDelta;
      accumulator += virtualDelta;
      if (accumulator < 200) return;
      accumulator -= 200;
      runAllUnitsAiTick();
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (gamePhase === "paused") {
        setGamePhase("playing");
        return;
      }
      if (gamePhase !== "playing" && gamePhase !== "training") return;
      if (!selectionMode && !commandMode && selectedUnitIds.length === 0) {
        if (gamePhase === "playing") setGamePhase("paused");
        return;
      }
      setSelectionMode(false);
      setCommandMode(null);
      setDragRect(null);
      dragStartRef.current = null;
      setSelectedUnitIds([]);
      setMessage("選択をすべて解除しました");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [commandMode, gamePhase, selectedUnitIds.length, selectionMode]);

  useEffect(() => {
    const pauseWhenHidden = () => {
      if (document.hidden && gamePhase === "playing") setGamePhase("paused");
    };
    document.addEventListener("visibilitychange", pauseWhenHidden);
    return () => document.removeEventListener("visibilitychange", pauseWhenHidden);
  }, [gamePhase]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvasSize.width * dpr;
    canvas.height = canvasSize.height * dpr;
    canvas.style.aspectRatio = `${canvasSize.width} / ${canvasSize.height}`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const zoomAnchor = { x: canvasSize.width / 2, y: canvasSize.height / 2 };
    const offsetX = Math.round((zoomAnchor.x * (1 - zoom) + zoom * camera.x) * dpr) / dpr;
    const offsetY = Math.round((zoomAnchor.y * (1 - zoom) + zoom * camera.y) * dpr) / dpr;
    const visibleLeft = -offsetX / zoom;
    const visibleRight = (canvasSize.width - offsetX) / zoom;
    const visibleTop = -offsetY / zoom;
    const visibleBottom = (canvasSize.height - offsetY) / zoom;
    const tileCullMargin = 96;
    const visibleTiles = SORTED_MAP.filter((tile) => {
      const point = screenPoint(tile);
      return point.x >= visibleLeft - tileCullMargin
        && point.x <= visibleRight + tileCullMargin
        && point.y >= visibleTop - tileCullMargin
        && point.y <= visibleBottom + tileCullMargin;
    });
    const terrainCacheKey = [canvasSize.width, canvasSize.height, dpr, zoom, offsetX, offsetY, terrainSpritesReady, showGrid].join(":");
    if (terrainLayerRef.current?.cacheKey !== terrainCacheKey) {
      const terrainCanvas = document.createElement("canvas");
      terrainCanvas.width = canvasSize.width * dpr;
      terrainCanvas.height = canvasSize.height * dpr;
      const terrainCtx = terrainCanvas.getContext("2d");
      if (terrainCtx) {
        terrainCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        terrainCtx.imageSmoothingEnabled = false;
        const sky = terrainCtx.createLinearGradient(0, 0, 0, canvasSize.height);
        sky.addColorStop(0, "#18201c");
        sky.addColorStop(1, "#0b100e");
        terrainCtx.fillStyle = sky;
        terrainCtx.fillRect(0, 0, canvasSize.width, canvasSize.height);
        terrainCtx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * offsetX, dpr * offsetY);
        terrainCtx.imageSmoothingEnabled = false;
        for (const tile of visibleTiles) {
          const point = screenPoint(tile);
          const bottom = point.y + tile.elevation * LEVEL_H;
          if (tile.elevation > 0) {
            terrainCtx.fillStyle = "#3b3b2d";
            terrainCtx.beginPath();
            terrainCtx.moveTo(point.x - 32, point.y);
            terrainCtx.lineTo(point.x, point.y + 16);
            terrainCtx.lineTo(point.x, bottom + 16);
            terrainCtx.lineTo(point.x - 32, bottom);
            terrainCtx.closePath();
            terrainCtx.fill();
            terrainCtx.fillStyle = "#2b3026";
            terrainCtx.beginPath();
            terrainCtx.moveTo(point.x + 32, point.y);
            terrainCtx.lineTo(point.x, point.y + 16);
            terrainCtx.lineTo(point.x, bottom + 16);
            terrainCtx.lineTo(point.x + 32, bottom);
            terrainCtx.closePath();
            terrainCtx.fill();
          }

          const grassTileImage = grassTileImageRef.current;
          const dirtTileImage = dirtTileImageRef.current;
          if (terrainSpritesReady && tile.terrain === "grass" && grassTileImage) {
            terrainCtx.drawImage(grassTileImage, Math.round(point.x - TILE_W / 2), Math.round(point.y - TERRAIN_TILE_MIDLINE), TILE_W, TILE_W);
          } else if (terrainSpritesReady && tile.terrain !== "water" && dirtTileImage) {
            terrainCtx.drawImage(dirtTileImage, Math.round(point.x - TILE_W / 2), Math.round(point.y - TERRAIN_TILE_MIDLINE), TILE_W, TILE_W);
          } else {
            terrainCtx.fillStyle = terrainColors[tile.terrain];
            terrainCtx.beginPath();
            terrainCtx.moveTo(point.x, point.y - 16);
            terrainCtx.lineTo(point.x + 32, point.y);
            terrainCtx.lineTo(point.x, point.y + 16);
            terrainCtx.lineTo(point.x - 32, point.y);
            terrainCtx.closePath();
            terrainCtx.fill();
          }
          if (tile.terrain === "road") {
            terrainCtx.strokeStyle = "rgba(219, 207, 171, .28)";
            terrainCtx.lineWidth = 3;
            terrainCtx.beginPath();
            terrainCtx.moveTo(point.x - 22, point.y);
            terrainCtx.lineTo(point.x + 22, point.y);
            terrainCtx.stroke();
          }
          if (tile.terrain === "water") {
            terrainCtx.strokeStyle = "rgba(174, 220, 222, .35)";
            terrainCtx.lineWidth = 1;
            terrainCtx.beginPath();
            terrainCtx.moveTo(point.x - 17, point.y - 2);
            terrainCtx.lineTo(point.x + 10, point.y - 2);
            terrainCtx.stroke();
          }
          if (tile.terrain === "rubble") {
            terrainCtx.fillStyle = "#4b4b46";
            terrainCtx.fillRect(point.x - 8, point.y - 5, 7, 5);
            terrainCtx.fillRect(point.x + 4, point.y + 1, 9, 4);
          }
          if (showGrid) {
            terrainCtx.strokeStyle = "rgba(222, 230, 205, .14)";
            terrainCtx.lineWidth = 1;
            terrainCtx.beginPath();
            terrainCtx.moveTo(point.x, point.y - 15);
            terrainCtx.lineTo(point.x + 31, point.y);
            terrainCtx.lineTo(point.x, point.y + 15);
            terrainCtx.lineTo(point.x - 31, point.y);
            terrainCtx.closePath();
            terrainCtx.stroke();
          }
        }
      }
      terrainLayerRef.current = { canvas: terrainCanvas, cacheKey: terrainCacheKey };
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (terrainLayerRef.current) ctx.drawImage(terrainLayerRef.current.canvas, 0, 0);
    ctx.save();
    ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * offsetX, dpr * offsetY);
    ctx.imageSmoothingEnabled = false;
    for (const tile of visibleTiles) {
      const point = screenPoint(tile);
      if (reachable.has(key(tile.x, tile.y)) && selectedUnit && !(tile.x === selectedUnit.x && tile.y === selectedUnit.y)) {
        ctx.fillStyle = "rgba(126, 210, 133, .28)";
        ctx.beginPath();
        ctx.moveTo(point.x, point.y - 14);
        ctx.lineTo(point.x + 29, point.y);
        ctx.lineTo(point.x, point.y + 14);
        ctx.lineTo(point.x - 29, point.y);
        ctx.closePath();
        ctx.fill();
      }
      if (selectedTile.x === tile.x && selectedTile.y === tile.y) {
        ctx.strokeStyle = "#f1c75b";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(point.x, point.y - 15);
        ctx.lineTo(point.x + 31, point.y);
        ctx.lineTo(point.x, point.y + 15);
        ctx.lineTo(point.x - 31, point.y);
        ctx.closePath();
        ctx.stroke();
      }
    }

    const sortedObjects = [...objects].sort((a, b) => (a.x + a.y) - (b.x + b.y));
    for (const object of sortedObjects) {
      const point = objectScreenPoint(object);
      if (
        point.x < visibleLeft - tileCullMargin
        || point.x > visibleRight + tileCullMargin
        || point.y < visibleTop - tileCullMargin
        || point.y > visibleBottom + tileCullMargin
      ) continue;
      ctx.fillStyle = "rgba(0,0,0,.38)";
      ctx.beginPath();
      ctx.ellipse(point.x, point.y + 7, object.kind === "house" ? 25 : 15, object.kind === "house" ? 10 : 7, 0, 0, Math.PI * 2);
      ctx.fill();
      if (object.kind === "house") {
        ctx.fillStyle = "#756554";
        ctx.fillRect(point.x - 20, point.y - 28, 40, 29);
        ctx.fillStyle = "#392f2a";
        ctx.beginPath();
        ctx.moveTo(point.x - 25, point.y - 28);
        ctx.lineTo(point.x, point.y - 49);
        ctx.lineTo(point.x + 25, point.y - 28);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#232522";
        ctx.fillRect(point.x - 5, point.y - 15, 10, 16);
        ctx.fillStyle = "#b7a568";
        ctx.fillRect(point.x - 15, point.y - 21, 8, 8);
        ctx.fillRect(point.x + 8, point.y - 21, 8, 8);
      } else {
        ctx.fillStyle = "#4b3928";
        ctx.fillRect(point.x - 3, point.y - 24, 7, 26);
        ctx.fillStyle = "#375a36";
        ctx.beginPath();
        ctx.arc(point.x, point.y - 34, 15, 0, Math.PI * 2);
        ctx.arc(point.x - 9, point.y - 25, 11, 0, Math.PI * 2);
        ctx.arc(point.x + 10, point.y - 25, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#4b7042";
        ctx.beginPath();
        ctx.arc(point.x - 4, point.y - 38, 9, 0, Math.PI * 2);
        ctx.fill();
      }
      if (object.kind === "house" || object.hp < object.maxHp || selectedObject?.id === object.id) {
        const healthWidth = object.kind === "house" ? 38 : 28;
        const healthY = point.y - (object.kind === "house" ? 56 : 52);
        ctx.fillStyle = "rgba(4, 7, 5, .88)";
        ctx.fillRect(point.x - healthWidth / 2 - 1, healthY - 1, healthWidth + 2, 5);
        ctx.fillStyle = "#d5a85b";
        ctx.fillRect(point.x - healthWidth / 2, healthY, healthWidth * object.hp / object.maxHp, 3);
      }
    }

    const visibleAttackEffects = [...(attackEffect ? [attackEffect] : []), ...aiAttackEffects];
    const sortedUnits = [...units].sort((a, b) => (a.x + a.y) - (b.x + b.y));
    for (const unit of sortedUnits) {
      const point = unitScreenPoint(unit);
      const armorClass = armorClassFor(unit);
      const largeSpriteKey = largeUnitSpriteKey(unit);
      const largeSpriteLayout = largeSpriteKey ? largeUnitSpriteLayout(unit, largeSpriteKey) : undefined;
      const vehicleShadowWidth = unit.weapon === "artillery"
        ? 34
        : armorClass === "armoredCar"
          ? 30
          : armorClass === "lightTank"
            ? 34
            : armorClass === "mediumTank"
              ? 40
              : armorClass === "heavyTank"
                ? 48
                : 16;
      ctx.fillStyle = "rgba(0,0,0,.45)";
      ctx.beginPath();
      const groundContactY = point.y + (largeSpriteLayout ? 0 : 7);
      ctx.ellipse(point.x, groundContactY, vehicleShadowWidth, largeSpriteLayout ? 6 : 7, 0, 0, Math.PI * 2);
      ctx.fill();
      if (selectedUnitIds.includes(unit.id)) {
        const selectionWidth = largeSpriteKey ? vehicleShadowWidth + 7 : 24;
        ctx.save();
        ctx.fillStyle = "rgba(121, 238, 153, .42)";
        ctx.shadowColor = "#82f0a2";
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.ellipse(point.x, groundContactY, selectionWidth, largeSpriteLayout ? 10 : 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = "#f6dc83";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(point.x, groundContactY, selectionWidth - 5, largeSpriteLayout ? 8 : 10, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      const activeEffect = visibleAttackEffects.find((effect) => effect.attackerIds.includes(unit.id));
      const currentEffectClock = activeEffect?.parallel ? aiEffectFrame : effectFrame;
      const shotElapsed = activeEffect ? currentEffectClock - activeEffect.startedAt - (activeEffect.telegraphDelay ?? 0) : -1;
      const firingIndex = activeEffect?.attackerIds.indexOf(unit.id) ?? -1;
      const firingProfile = activeEffect ? weaponProfile(unit) : null;
      const individualShotElapsed = shotElapsed - Math.max(0, firingIndex) * 60;
      const firingVisualDuration = firingProfile ? (firingProfile.burst - 1) * firingProfile.shotGap + 86 : 0;
      const isFiring = Boolean(activeEffect && individualShotElapsed >= 0 && individualShotElapsed < firingVisualDuration);
      const isWalking = Boolean(unit.route?.length) || !Number.isInteger(unit.x) || !Number.isInteger(unit.y);
      const action: SpriteAction = isFiring ? "shoot" : isWalking ? "walk" : "idle";
      const facingTarget = activeEffect
        ? worldToScreen(activeEffect.target.x, activeEffect.target.y, elevationAtPosition(activeEffect.target.x, activeEffect.target.y))
        : unit.route?.[0]
          ? worldToScreen(unit.route[0].x, unit.route[0].y, elevationAtPosition(unit.route[0].x, unit.route[0].y))
          : null;
      // Allies advance toward the screen's upper-right; enemies default to the opposite bearing.
      const defaultFacing = unit.team === "ally" ? 1 : -1;
      const facing = facingTarget
        ? facingTarget.x > point.x
          ? 1
          : facingTarget.x < point.x
            ? -1
            : defaultFacing
        : defaultFacing;
      drawPixelUnitSprite(ctx, unit, point, action, spriteFrame, facing, largeSpriteKey ? largeUnitSpriteImagesRef.current[unit.team][largeSpriteKey] : undefined);
      const healthWidth = unit.weapon === "artillery"
        ? 44
        : armorClass === "heavyTank"
          ? 54
          : armorClass === "mediumTank"
            ? 48
            : isArmoredVehicle(unit)
              ? 42
              : 28;
      const healthY = largeSpriteKey && unit.team === "ally" ? point.y - 88 : point.y - (unit.weapon === "artillery"
        ? 68
        : armorClass === "heavyTank"
          ? 75
          : armorClass === "mediumTank"
            ? 65
            : armorClass === "lightTank"
              ? 63
              : armorClass === "armoredCar"
                ? 59
                : 31);
      ctx.fillStyle = "rgba(4, 7, 5, .88)";
      ctx.fillRect(point.x - healthWidth / 2 - 1, healthY - 1, healthWidth + 2, 5);
      ctx.fillStyle = unit.team === "ally" ? "#76c58b" : "#d56858";
      ctx.fillRect(point.x - healthWidth / 2, healthY, Math.max(0, healthWidth * unit.hp / unit.maxHp), 3);
      if (unit.holdPosition) {
        ctx.fillStyle = "rgba(17, 25, 19, .9)";
        ctx.fillRect(point.x - 13, healthY - 12, 26, 9);
        ctx.fillStyle = "#f1d27b";
        ctx.textAlign = "center";
        ctx.font = "800 7px system-ui, sans-serif";
        ctx.fillText("HOLD", point.x, healthY - 5);
      }
      if (unit.lastHealedAt !== undefined && gameTimeRef.current - unit.lastHealedAt < 1250) {
        ctx.save();
        ctx.fillStyle = "rgba(77, 205, 118, .9)";
        ctx.shadowColor = "#75ee9d";
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(point.x + 18, point.y - 20, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f2fff1";
        ctx.fillRect(point.x + 16, point.y - 25, 4, 10);
        ctx.fillRect(point.x + 13, point.y - 22, 10, 4);
        ctx.restore();
      }
      const nearbyCover = objects.find((object) => Math.hypot(unit.x - object.x, unit.y - object.y) <= 1.55);
      if (nearbyCover) {
        ctx.fillStyle = "rgba(10, 24, 16, .9)";
        ctx.fillRect(point.x - 19, healthY - 13, 38, 10);
        ctx.fillStyle = nearbyCover.kind === "house" ? "#9fe6b0" : "#c8d99c";
        ctx.textAlign = "center";
        ctx.font = "800 8px system-ui, sans-serif";
        ctx.fillText("COVER", point.x, healthY - 5);
      }
    }

    for (const renderedAttackEffect of visibleAttackEffects) {
      const attackEffect = renderedAttackEffect;
      const currentEffectFrame = attackEffect.parallel ? aiEffectFrame : effectFrame;
      const target = worldToScreen(attackEffect.target.x, attackEffect.target.y, elevationAtPosition(attackEffect.target.x, attackEffect.target.y));
      const effectElapsed = currentEffectFrame - attackEffect.startedAt;
      // State cleanup can land one frame after its clock expires; never paint that stale frame.
      if (effectElapsed < 0 || effectElapsed >= attackEffect.duration) continue;
      if (attackEffect.areaRadius && effectElapsed < attackEffect.impactDelay) {
        const pulse = 0.55 + Math.sin(effectElapsed / 85) * 0.18;
        ctx.save();
        ctx.globalAlpha = pulse;
        ctx.fillStyle = "rgba(202, 45, 37, .2)";
        ctx.strokeStyle = "#ff6255";
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 5]);
        ctx.beginPath();
        ctx.ellipse(target.x, target.y, 32 * attackEffect.areaRadius, 16 * attackEffect.areaRadius, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#fff0dc";
        ctx.textAlign = "center";
        ctx.font = "800 12px system-ui, sans-serif";
        ctx.fillText("砲撃予告・退避せよ", target.x, target.y - 24);
        ctx.restore();
      }
      for (const [index, attackerId] of attackEffect.attackerIds.entries()) {
        const attacker = units.find((unit) => unit.id === attackerId);
        if (!attacker) continue;
        const from = unitScreenPoint(attacker);
        const profile = weaponProfile(attacker);
        const attackerArmor = armorClassFor(attacker);
        const effectFacing = target.x > from.x ? 1 : target.x < from.x ? -1 : attacker.team === "ally" ? 1 : -1;
        const attackerSpriteKey = largeUnitSpriteKey(attacker);
        const detailedMuzzle = attackerSpriteKey && largeUnitSpriteImagesRef.current[attacker.team][attackerSpriteKey]
          ? largeUnitMuzzlePoint(attacker, from, effectFacing)
          : undefined;
        const originHeight = attacker.weapon === "artillery"
          ? 25
          : attackerArmor === "heavyTank"
            ? 31
            : attackerArmor === "mediumTank"
              ? 28
              : attackerArmor === "lightTank"
                ? 25
                : attackerArmor === "armoredCar"
                  ? 22
                  : attacker.weapon === "hmg"
                    ? 9
                    : 13;
        const origin = detailedMuzzle ?? { x: from.x, y: from.y - originHeight };
        const aim = { x: target.x, y: target.y - 8 };
        const dx = aim.x - origin.x;
        const dy = aim.y - origin.y;
        const distance = Math.max(1, Math.hypot(dx, dy));
        const muzzleExtension = attacker.weapon === "artillery"
          ? 46
          : attackerArmor === "heavyTank"
            ? 50
            : attackerArmor === "mediumTank"
              ? 48
              : attackerArmor === "lightTank"
                ? 42
                : attackerArmor === "armoredCar"
                  ? 38
                : attacker.weapon === "hmg"
                  ? 28
                  : 18;
        const muzzle = detailedMuzzle ?? { x: origin.x + dx / distance * muzzleExtension, y: origin.y + dy / distance * muzzleExtension };
        const burstElapsed = currentEffectFrame - attackEffect.startedAt - (attackEffect.telegraphDelay ?? 0) - index * 60;
        const shotVisualLifetime = 28 + profile.flightDuration + 100;
        const firstVisibleShot = profile.shotGap > 0
          ? Math.max(0, Math.ceil((burstElapsed - shotVisualLifetime) / profile.shotGap))
          : 0;
        const lastVisibleShot = profile.shotGap > 0
          ? Math.min(profile.burst - 1, Math.floor(burstElapsed / profile.shotGap))
          : profile.burst - 1;
        if (burstElapsed < 0 || firstVisibleShot > lastVisibleShot || (profile.shotGap === 0 && burstElapsed > shotVisualLifetime)) continue;
        for (let shot = firstVisibleShot; shot <= lastVisibleShot; shot++) {
          const elapsed = burstElapsed - shot * profile.shotGap;
          const impact = {
            x: aim.x + seededSpread(attackEffect.spreadSeed, attackerId, shot, 0) * profile.spread,
            y: aim.y + seededSpread(attackEffect.spreadSeed, attackerId, shot, 1) * profile.spread * 0.62,
          };

          if (elapsed < 58) {
            const flashAlpha = 1 - elapsed / 58;
            const flashSize = attacker.weapon === "artillery" || attackClassFor(attacker) === "largeCannon"
              ? 17
              : attackClassFor(attacker) === "smallCannon"
                ? 13
                : attacker.weapon === "hmg"
                  ? 10
                  : 8;
            drawPixelMuzzleFlash(ctx, muzzle, flashSize, flashAlpha, shot + spriteFrame);
          }

          const projectileElapsed = elapsed - 28;
          const flightDuration = profile.flightDuration;
          if (projectileElapsed >= 0 && projectileElapsed <= flightDuration) {
            const attackClass = attackClassFor(attacker);
            const progress = Math.min(1, projectileElapsed / flightDuration);
            const trailProgress = Math.max(0, progress - 0.2);
            const arcHeight = attacker.weapon === "artillery" ? Math.min(165, distance * 0.5 + 58) : 0;
            const bulletX = muzzle.x + (impact.x - muzzle.x) * progress;
            const bulletY = muzzle.y + (impact.y - muzzle.y) * progress - Math.sin(progress * Math.PI) * arcHeight;
            const trailX = muzzle.x + (impact.x - muzzle.x) * trailProgress;
            const trailY = muzzle.y + (impact.y - muzzle.y) * trailProgress - Math.sin(trailProgress * Math.PI) * arcHeight;
            ctx.save();
            ctx.strokeStyle = attacker.weapon === "artillery" ? "rgba(231, 217, 177, .7)" : "rgba(255, 199, 83, .78)";
            ctx.lineWidth = attacker.weapon === "smg"
              ? 1.5
              : attacker.weapon === "artillery" || attackClass === "largeCannon"
                ? 3
                : attackClass === "smallCannon" || attackClass === "heavyMachineGun"
                  ? 2.2
                  : 2;
            ctx.shadowColor = "#ffc13e";
            ctx.shadowBlur = 8;
            ctx.beginPath();
            ctx.moveTo(trailX, trailY);
            ctx.lineTo(bulletX, bulletY);
            ctx.stroke();
            const projectileSize = attacker.weapon === "smg"
              ? 2
              : attacker.weapon === "artillery" || attackClass === "largeCannon"
                ? 7
                : attackClass === "smallCannon"
                  ? 5
                  : attackClass === "heavyMachineGun"
                    ? 3
                    : 3;
            pixelRect(ctx, bulletX - projectileSize / 2, bulletY - projectileSize / 2, projectileSize, projectileSize, "#fff8c9");
            if (attacker.weapon === "artillery" || attackClass === "largeCannon") {
              pixelRect(ctx, bulletX - 2, bulletY - 2, 3, 3, "#fff");
            }
            ctx.restore();
          }

          const impactElapsed = projectileElapsed - flightDuration;
          if (impactElapsed >= 0 && impactElapsed < 100) {
            const attackClass = attackClassFor(attacker);
            const impactSize = attacker.weapon === "artillery"
              ? 34
              : attackClass === "largeCannon"
                ? 28
                : attackClass === "smallCannon"
                  ? 19
                  : attackClass === "heavyMachineGun"
                    ? 11
                    : 8;
            drawPixelExplosion(ctx, impact, impactElapsed / 100, impactSize, attackEffect.spreadSeed + shot * 17);
          }
        }
      }
    }

    for (const airStrike of airStrikes) {
      const target = worldToScreen(airStrike.target.x, airStrike.target.y, elevationAtPosition(airStrike.target.x, airStrike.target.y));
      const elapsed = aiEffectFrame - airStrike.startedAt;
      const flightProgress = Math.max(0, Math.min(
        1,
        (elapsed - airStrike.flightDelay) / AIRCRAFT_FLIGHT_DURATION,
      ));
      const aircraftElevation = elevationAtPosition(airStrike.target.x, airStrike.target.y) + AIRCRAFT_ALTITUDE_LEVELS;
      const flightPath = airStrikeFlightPath(airStrike.target);
      const projectedFlightStart = worldToScreen(flightPath.start.x, flightPath.start.y, aircraftElevation);
      const projectedFlightEnd = worldToScreen(flightPath.end.x, flightPath.end.y, aircraftElevation);
      const flightAngle = Math.atan2(projectedFlightEnd.y - projectedFlightStart.y, projectedFlightEnd.x - projectedFlightStart.x);
      const carpetPoint = (along: number, across: number) => {
        const worldX = airStrike.target.x + AIRCRAFT_MAP_DIRECTION.x * along - AIRCRAFT_MAP_DIRECTION.y * across;
        const worldY = airStrike.target.y + AIRCRAFT_MAP_DIRECTION.y * along + AIRCRAFT_MAP_DIRECTION.x * across;
        return worldToScreen(worldX, worldY, elevationAtPosition(worldX, worldY));
      };
      if (elapsed < airStrike.impactDelay) {
        const carpetCorners = [
          carpetPoint(-airStrike.carpetLength / 2, -airStrike.carpetWidth / 2),
          carpetPoint(-airStrike.carpetLength / 2, airStrike.carpetWidth / 2),
          carpetPoint(airStrike.carpetLength / 2, airStrike.carpetWidth / 2),
          carpetPoint(airStrike.carpetLength / 2, -airStrike.carpetWidth / 2),
        ];
        ctx.save();
        ctx.globalAlpha = 0.6 + Math.sin(elapsed / 90) * 0.18;
        ctx.fillStyle = "rgba(215, 47, 38, .2)";
        ctx.strokeStyle = "#ff6b55";
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 5]);
        ctx.beginPath();
        carpetCorners.forEach((corner, index) => index === 0 ? ctx.moveTo(corner.x, corner.y) : ctx.lineTo(corner.x, corner.y));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#fff1d2";
        ctx.textAlign = "center";
        ctx.font = "900 12px system-ui, sans-serif";
        ctx.fillText("AIR STRIKE INBOUND", target.x, target.y - 42);
        ctx.restore();
      }
      if (elapsed >= airStrike.flightDelay && elapsed < airStrike.flightDelay + AIRCRAFT_FLIGHT_DURATION) {
        const formationColumns = Math.ceil(Math.sqrt(airStrike.aircraftCount));
        for (let planeIndex = 0; planeIndex < airStrike.aircraftCount; planeIndex++) {
          const formationColumn = planeIndex % formationColumns;
          const formationRow = Math.floor(planeIndex / formationColumns);
          const formationPosition = formationColumn - (formationColumns - 1) / 2;
          const planeProgress = flightProgress;
          const trailingDistance = formationRow * AIRCRAFT_FORMATION_TRAIL + Math.abs(formationPosition) * 0.12;
          const planeWorld = {
            x: flightPath.start.x + (flightPath.end.x - flightPath.start.x) * planeProgress
              - AIRCRAFT_MAP_DIRECTION.y * formationPosition * AIRCRAFT_FORMATION_SPACING
              - AIRCRAFT_MAP_DIRECTION.x * trailingDistance,
            y: flightPath.start.y + (flightPath.end.y - flightPath.start.y) * planeProgress
              + AIRCRAFT_MAP_DIRECTION.x * formationPosition * AIRCRAFT_FORMATION_SPACING
              - AIRCRAFT_MAP_DIRECTION.y * trailingDistance,
          };
          if (planeWorld.x < MAP_FLIGHT_BOUNDS.left - AIRCRAFT_EDGE_OVERSHOOT
            || planeWorld.x > MAP_FLIGHT_BOUNDS.right + AIRCRAFT_EDGE_OVERSHOOT
            || planeWorld.y < MAP_FLIGHT_BOUNDS.top - AIRCRAFT_EDGE_OVERSHOOT
            || planeWorld.y > MAP_FLIGHT_BOUNDS.bottom + AIRCRAFT_EDGE_OVERSHOOT) continue;
          const plane = worldToScreen(planeWorld.x, planeWorld.y, aircraftElevation);
          ctx.imageSmoothingEnabled = false;
          const aircraftImage = aircraftImageRef.current;
          if (aircraftSpriteReady && aircraftImage) {
            const halfSprite = AIRCRAFT_SPRITE_SIZE / 2;
            ctx.drawImage(
              aircraftImage,
              Math.round(plane.x - halfSprite),
              Math.round(plane.y - halfSprite),
              AIRCRAFT_SPRITE_SIZE,
              AIRCRAFT_SPRITE_SIZE,
            );
          } else {
            ctx.save();
            ctx.translate(Math.round(plane.x), Math.round(plane.y));
            ctx.rotate(flightAngle);
            ctx.fillStyle = planeIndex === 0 ? "#eee8cf" : "#cbc8b7";
            ctx.beginPath();
            ctx.moveTo(31, 0);
            ctx.lineTo(4, -5);
            ctx.lineTo(-13, -22);
            ctx.lineTo(-22, -20);
            ctx.lineTo(-12, -3);
            ctx.lineTo(-29, 2);
            ctx.lineTo(-11, 6);
            ctx.lineTo(-18, 18);
            ctx.lineTo(-9, 18);
            ctx.lineTo(5, 6);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }
        }
      }
      const blastElapsed = elapsed - airStrike.impactDelay;
      if (blastElapsed >= 0 && blastElapsed < AIRSTRIKE_BLAST_DURATION) {
        const blastColumns = Math.ceil(Math.sqrt(AIRSTRIKE_BLAST_COUNT));
        const blastRows = Math.ceil(AIRSTRIKE_BLAST_COUNT / blastColumns);
        for (let blast = 0; blast < AIRSTRIKE_BLAST_COUNT; blast++) {
          const column = blast % blastColumns;
          const row = Math.floor(blast / blastColumns);
          const waveStart = row / Math.max(1, blastRows - 1) * 820 + (column % 2) * 45;
          const localElapsed = blastElapsed - waveStart;
          if (localElapsed < 0 || localElapsed > 540) continue;
          const blastProgress = localElapsed / 540;
          const along = ((row + 0.5) / blastRows - 0.5) * airStrike.carpetLength;
          const across = ((column + 0.5) / blastColumns - 0.5) * airStrike.carpetWidth;
          const blastPoint = carpetPoint(along, across);
          drawPixelExplosion(ctx, blastPoint, blastProgress, 44, airStrike.id * 97 + blast * 31);
        }
      }
    }

    if (selectionMode) {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "rgba(2, 5, 3, .48)";
      ctx.fillRect(0, 0, canvasSize.width, canvasSize.height);
      ctx.fillStyle = "rgba(15, 21, 17, .92)";
      ctx.fillRect(canvasSize.width / 2 - 170, 18, 340, 42);
      ctx.strokeStyle = "#d7ae55";
      ctx.lineWidth = 1;
      ctx.strokeRect(canvasSize.width / 2 - 170, 18, 340, 42);
      ctx.fillStyle = "#f0e6c7";
      ctx.textAlign = "center";
      ctx.font = "700 13px system-ui, sans-serif";
      ctx.fillText("タップ／ドラッグで選択 · 選択完了で戻る", canvasSize.width / 2, 44);
      ctx.restore();

      for (const unit of selectedUnits) {
        const point = unitScreenPoint(unit);
        ctx.save();
        ctx.fillStyle = "rgba(132, 255, 166, .48)";
        ctx.strokeStyle = "#b8ffc9";
        ctx.lineWidth = 2;
        ctx.shadowColor = "#82f0a2";
        ctx.shadowBlur = 20;
        ctx.beginPath();
        ctx.ellipse(point.x, point.y + 7, 24, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      if (dragRect) {
        const left = Math.min(dragRect.x1, dragRect.x2);
        const top = Math.min(dragRect.y1, dragRect.y2);
        const width = Math.abs(dragRect.x2 - dragRect.x1);
        const height = Math.abs(dragRect.y2 - dragRect.y1);
        ctx.fillStyle = "rgba(116, 197, 139, .18)";
        ctx.fillRect(left, top, width, height);
        ctx.strokeStyle = "#8ed19f";
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 4]);
        ctx.strokeRect(left, top, width, height);
        ctx.setLineDash([]);
      }
    }
    if (gamePhase === "training") {
      const drill = trainingDrillForStep(trainingStep);
      const markers: { point: ScreenPoint; label: string; attack?: boolean; support?: boolean }[] = [];
      if (trainingStep === 0 || trainingStep === 3 || trainingStep === 4) {
        const trainee = units.find((unit) => unit.id === "training-rifle");
        if (trainee) markers.push({ point: unitScreenPoint(trainee), label: "選択する部隊" });
      }
      if (trainingStep === 1) markers.push({ point: screenPoint(tileAt(TRAINING_MOVE_TARGET.x, TRAINING_MOVE_TARGET.y)), label: "移動目標" });
      if (trainingStep === 2) {
        const dummy = units.find((unit) => unit.id === "training-dummy");
        if (dummy) markers.push({ point: unitScreenPoint(dummy), label: "攻撃目標", attack: true });
      }
      if (trainingStep === 4) markers.push({ point: objectScreenPoint(TRAINING_COVER), label: "退避先" });
      if (trainingStep === 5) markers.push({ point: worldToScreen(TRAINING_AIR_TARGET.x, TRAINING_AIR_TARGET.y, elevationAtPosition(TRAINING_AIR_TARGET.x, TRAINING_AIR_TARGET.y)), label: "航空支援目標", support: true });
      if (drill) {
        const drillUnit = units.find((unit) => unit.id === drill.traineeId);
        const drillTarget = units.find((unit) => unit.id === (drill.targetId ?? drill.patientId));
        if (drillUnit) markers.push({ point: unitScreenPoint(drillUnit), label: "教導部隊" });
        if (drillTarget) markers.push({ point: unitScreenPoint(drillTarget), label: drill.goal === "heal" ? "負傷者" : "攻撃目標", attack: drill.goal === "attack", support: drill.goal === "heal" });
      }
      for (const marker of markers) {
        const isAttackMarker = marker.attack;
        ctx.save();
        ctx.strokeStyle = isAttackMarker ? "#ff7a67" : marker.support ? "#73c8ff" : "#8effa8";
        ctx.fillStyle = isAttackMarker ? "rgba(211,66,52,.22)" : marker.support ? "rgba(68,150,214,.2)" : "rgba(91,220,126,.2)";
        ctx.lineWidth = 3;
        ctx.shadowColor = isAttackMarker ? "#ff4f3d" : marker.support ? "#55baff" : "#76f598";
        ctx.shadowBlur = 22;
        ctx.beginPath();
        ctx.ellipse(marker.point.x, marker.point.y + 7, 30, 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#f4f0dd";
        ctx.textAlign = "center";
        ctx.font = "800 11px system-ui, sans-serif";
        ctx.fillText(marker.label, marker.point.x, marker.point.y - 22);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [aiAttackEffects, aiEffectFrame, airStrikes, aircraftSpriteReady, attackEffect, camera, canvasSize, dragRect, effectFrame, gamePhase, largeUnitSpritesReady, objectScreenPoint, objects, reachable, screenPoint, selectedObject?.id, selectedTile, selectedUnit, selectedUnitIds, selectedUnits, selectionMode, showGrid, spriteFrame, terrainSpritesReady, trainingStep, unitScreenPoint, units, worldToScreen, zoom]);

  const canvasPoint = (event: PointerEvent<HTMLCanvasElement>): ScreenPoint | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * canvasSize.width / bounds.width,
      y: (event.clientY - bounds.top) * canvasSize.height / bounds.height,
    };
  };

  const scenePointFromCanvas = (point: ScreenPoint, atZoom = zoom, atCamera = camera): ScreenPoint => {
    const anchor = { x: canvasSize.width / 2, y: canvasSize.height / 2 };
    return {
      x: anchor.x + (point.x - anchor.x) / atZoom - atCamera.x,
      y: anchor.y + (point.y - anchor.y) / atZoom - atCamera.y,
    };
  };

  const tileFromPoint = (point: ScreenPoint) => [...MAP]
    .sort((a, b) => (b.x + b.y) - (a.x + a.y) || b.x - a.x)
    .find((tile) => {
      const screen = screenPoint(tile);
      return Math.abs(point.x - screen.x) / 32 + Math.abs(point.y - screen.y) / 16 <= 1;
    });

  const cancelQueuedAttacksFor = (unitIds: Set<string>) => {
    attackQueueRef.current = attackQueueRef.current.filter((effect) =>
      !effect.attackerIds.some((attackerId) => unitIds.has(attackerId)),
    );
  };

  const rememberCommandSelection = (unitIds: string[]) => {
    const alliedIds = new Set(unitsRef.current.filter((unit) => unit.team === "ally").map((unit) => unit.id));
    setLastCommandSelectionIds([...new Set(unitIds.filter((id) => alliedIds.has(id)))]);
  };

  const recallLastCommandSelection = () => {
    const alliedIds = new Set(units.filter((unit) => unit.team === "ally").map((unit) => unit.id));
    const availableIds = lastCommandSelectionIds.filter((id) => alliedIds.has(id));
    setLastCommandSelectionIds(availableIds);
    if (!availableIds.length) {
      setMessage("再選択できる直前の部隊が残っていません");
      return;
    }
    setSelectedUnitIds(availableIds);
    setSelectionMode(false);
    setCommandMode(null);
    setDragRect(null);
    dragStartRef.current = null;
    setMessage(`${availableIds.length}個部隊を再選択しました`);
  };

  const handleMapTap = (point: ScreenPoint) => {
    const tappedUnit = [...units]
      .map((unit) => {
        const anchor = unitScreenPoint(unit);
        const spriteKey = largeUnitSpriteKey(unit);
        if (!spriteKey) {
          const distance = Math.hypot(point.x - anchor.x, point.y - (anchor.y - 7));
          return { unit, hitScore: distance < 27 ? distance / 27 : Number.POSITIVE_INFINITY };
        }
        const layout = largeUnitSpriteLayout(unit, spriteKey);
        const visualHeight = Math.max(24, layout.groundY - 6);
        const visualCenter = {
          x: anchor.x,
          y: anchor.y + 3 - visualHeight / 2,
        };
        const normalizedX = (point.x - visualCenter.x) / (layout.width / 2);
        const normalizedY = (point.y - visualCenter.y) / (visualHeight / 2);
        const hitScore = Math.max(Math.abs(normalizedX), Math.abs(normalizedY));
        return { unit, hitScore: hitScore <= 1 ? hitScore : Number.POSITIVE_INFINITY };
      })
      .sort((a, b) => a.hitScore - b.hitScore)
      .find((candidate) => Number.isFinite(candidate.hitScore))?.unit;
    const tappedObject = [...objects]
      .map((object) => ({ object, distance: Math.hypot(point.x - objectScreenPoint(object).x, point.y - (objectScreenPoint(object).y - 20)) }))
      .sort((a, b) => a.distance - b.distance)
      .find((candidate) => candidate.distance < (candidate.object.kind === "house" ? 35 : 27))?.object;
    const hit = tileFromPoint(point)
      ?? (tappedUnit ? tileAt(Math.round(tappedUnit.x), Math.round(tappedUnit.y)) : undefined)
      ?? (tappedObject ? tileAt(tappedObject.x, tappedObject.y) : undefined);
    if (!hit) return;
    setSelectedTile(hit);
    const occupant = tappedUnit ?? units.find((unit) => Math.hypot(unit.x - hit.x, unit.y - hit.y) < 0.45);
    if (commandMode === "airstrike") {
      if (airSupportCharges <= 0) {
        setCommandMode(null);
        return;
      }
      const flightPath = airStrikeFlightPath(hit);
      const strike: AirStrikeEffect = {
        id: ++airStrikeSequenceRef.current,
        target: { x: hit.x, y: hit.y },
        startedAt: aiEffectClockRef.current,
        flightDelay: AIRCRAFT_FLIGHT_DELAY,
        impactDelay: AIRCRAFT_FLIGHT_DELAY + AIRCRAFT_FLIGHT_DURATION * flightPath.impactProgress,
        duration: AIRCRAFT_FLIGHT_DELAY + AIRCRAFT_FLIGHT_DURATION + AIRSTRIKE_BLAST_DURATION,
        radius: Math.max(AIRSTRIKE_CARPET_LENGTH, AIRSTRIKE_CARPET_WIDTH * airStrikeWidth) / 2,
        carpetLength: AIRSTRIKE_CARPET_LENGTH,
        carpetWidth: AIRSTRIKE_CARPET_WIDTH * airStrikeWidth,
        aircraftCount: airSquadronSize,
        damageMultiplier: airStrikePower,
      };
      const nextAirStrikes = [...airStrikeRef.current, strike];
      airStrikeRef.current = nextAirStrikes;
      setAirStrikes(nextAirStrikes);
      setAirSupportCharges((current) => Math.max(0, current - 1));
      setCommandMode(null);
      setSelectedUnitIds([]);
      setMessage(`航空支援要請：(${hit.x}, ${hit.y})へ攻撃隊進入中`);
      return;
    }
    if (selectedUnits.length === 0) {
      setMessage("先に「部隊選択」から味方を選択してください");
      return;
    }
    if (!commandMode) {
      setMessage("先に「移動」または「攻撃」を選んでください");
      return;
    }
    if (commandMode === "attack") {
      const attackTarget: CombatTarget | undefined = tappedObject ?? (occupant?.team === "enemy" ? occupant : undefined);
      if (!attackTarget) {
        setMessage("攻撃対象の敵ユニットをタップしてください");
        return;
      }
      const attackers = selectedUnits.filter((unit) =>
        canDamageTarget(unit, attackTarget)
        && Math.hypot(unit.x - attackTarget.x, unit.y - attackTarget.y) <= unit.range
        && (unit.weapon === "artillery" || !lineBlockingHouse(unit, attackTarget, objects, isBattlefieldObject(attackTarget) ? attackTarget.id : undefined)),
      );
      const attackerIds = new Set(attackers.map((unit) => unit.id));
      const selectedIds = new Set(selectedUnitIds);
      const approachRoutes = new Map<string, GridPoint[]>();
      for (const unit of selectedUnits) {
        if (attackerIds.has(unit.id)) continue;
        if (!canDamageTarget(unit, attackTarget)) continue;
        const route = findAttackApproachRoute(unit, attackTarget, units, objects, selectedIds);
        if (route.length) approachRoutes.set(unit.id, route);
      }
      if (!attackers.length && !approachRoutes.size) {
        const hasDamageCapableUnit = selectedUnits.some((unit) => canDamageTarget(unit, attackTarget));
        setMessage(!hasDamageCapableUnit
          ? `選択中の兵器クラスでは${attackTarget.name}にダメージを与えられません`
          : `${attackTarget.name}へ到達できる攻撃位置がありません`);
        return;
      }
      cancelQueuedAttacksFor(selectedIds);
      setUnits((current) => current.map((unit) => {
        if (!selectedIds.has(unit.id)) return unit;
        if (attackerIds.has(unit.id)) return { ...unit, route: [], manualOrder: true, manualAttackTargetId: attackTarget.id, holdPosition: false };
        const route = approachRoutes.get(unit.id);
        return route
          ? { ...unit, route, manualOrder: true, manualAttackTargetId: attackTarget.id, holdPosition: false }
          : { ...unit, route: [], manualOrder: false, manualAttackTargetId: undefined, holdPosition: false };
      }));
      if (attackers.length) {
        const impacts = calculateAttackImpacts(attackers, attackTarget, units, objects);
        const primaryImpact = impacts.find((impact) => impact.targetId === attackTarget.id)!;
        const timing = attackTiming(attackers);
        const startedAt = performance.now();
        setEffectFrame(startedAt);
        const nextAttack: AttackEffect = {
          attackerIds: attackers.map((unit) => unit.id),
          target: { x: attackTarget.x, y: attackTarget.y },
          targetId: attackTarget.id,
          targetName: attackTarget.name,
          damage: primaryImpact.damage,
          remainingHp: primaryImpact.remainingHp,
          impacts,
          startedAt,
          impactDelay: timing.impactDelay,
          duration: timing.duration,
          telegraphDelay: timing.telegraphDelay,
          areaRadius: timing.areaRadius,
          spreadSeed: Date.now() + attackers.length * 97,
        };
        for (const attacker of attackers) {
          aiCooldownsRef.current.set(attacker.id, gameTimeRef.current + weaponProfile(attacker).cooldown);
        }
        if (attackEffectRef.current) {
          attackQueueRef.current.push(nextAttack);
        } else {
          setAttackEffect(nextAttack);
        }
      }
      setCommandMode(null);
      rememberCommandSelection(selectedUnitIds);
      setSelectedUnitIds([]);
      setMessage(attackers.length
        ? `${attackers.length}個部隊が${attackTarget.name}を撃破まで継続攻撃、${approachRoutes.size}個部隊が接近`
        : `${approachRoutes.size}個部隊が${attackTarget.name}を追跡・継続攻撃`);
      return;
    }
    if (occupant?.team === "enemy") {
      setMessage("敵には移動できません。「攻撃」を選んでください");
      return;
    }
    if (hit.blocked) {
      setMessage("水面には進入できません");
      return;
    }
    if (objects.some((object) => object.blocksMovement && object.x === hit.x && object.y === hit.y)) {
      setMessage("このタイルはオブジェクトに塞がれています");
      return;
    }
    if (selectedUnits.length > 1) {
      const selectedIds = new Set(selectedUnitIds);
      const unavailable = new Set(units
        .filter((unit) => !selectedIds.has(unit.id))
        .map((unit) => key(Math.round(unit.x), Math.round(unit.y))));
      objects.filter((object) => object.blocksMovement).forEach((object) => unavailable.add(key(object.x, object.y)));
      const candidates = formationOffsets
        .map((offset) => ({ x: hit.x + offset.x, y: hit.y + offset.y }))
        .filter((position) => position.x >= 0 && position.y >= 0 && position.x < MAP_W && position.y < MAP_H)
        .map((position) => tileAt(position.x, position.y))
        .filter((tile) => !tile.blocked && !unavailable.has(key(tile.x, tile.y)));
      const reserved = new Set<string>();
      const commands = new Map<string, GridPoint[]>();
      const orderedUnits = [...selectedUnits].sort((a, b) =>
        Math.hypot(a.x - hit.x, a.y - hit.y) - Math.hypot(b.x - hit.x, b.y - hit.y),
      );

      for (const unit of orderedUnits) {
        const choices = candidates
          .filter((tile) => !reserved.has(key(tile.x, tile.y)))
          .sort((a, b) => Math.hypot(unit.x - a.x, unit.y - a.y) - Math.hypot(unit.x - b.x, unit.y - b.y));
        for (const destination of choices) {
          const route = findPath(unit, destination, units, objects, selectedIds, MAP_W * MAP_H * 2);
          const alreadyThere = Math.hypot(unit.x - destination.x, unit.y - destination.y) < 0.01;
          if (!route.length && !alreadyThere) continue;
          commands.set(unit.id, route);
          reserved.add(key(destination.x, destination.y));
          break;
        }
      }

      if (!commands.size) {
        setMessage("目的地周辺へ到達できる部隊がありません");
        return;
      }
      cancelQueuedAttacksFor(selectedIds);
      setUnits((current) => current.map((unit) => {
        if (!selectedIds.has(unit.id)) return unit;
        const route = commands.get(unit.id);
        return route
          ? { ...unit, route, manualOrder: Boolean(route.length), manualAttackTargetId: undefined, holdPosition: false }
          : { ...unit, route: [], manualOrder: false, manualAttackTargetId: undefined, holdPosition: false };
      }));
      setCommandMode(null);
      rememberCommandSelection(selectedUnitIds);
      setSelectedUnitIds([]);
      setMessage(`${commands.size}個部隊へ隊形移動を指示：(${hit.x}, ${hit.y}) 周辺`);
      return;
    }
    if (occupant?.team === "ally") {
      setMessage("ユニットを選び直すには「部隊選択」を押してください");
      return;
    }
    if (selectedUnit) {
      const route = findPath(selectedUnit, hit, units, objects, new Set([selectedUnit.id]), MAP_W * MAP_H * 3);
      if (!route.length) {
        setMessage(Math.hypot(selectedUnit.x - hit.x, selectedUnit.y - hit.y) < 0.01
          ? "現在地が選択されています"
          : "この目的地へ到達できません");
        return;
      }
      cancelQueuedAttacksFor(new Set([selectedUnit.id]));
      setUnits((current) => current.map((unit) => unit.id === selectedUnit.id
        ? { ...unit, route, manualOrder: true, manualAttackTargetId: undefined, holdPosition: false }
        : unit));
      setCommandMode(null);
      rememberCommandSelection(selectedUnitIds);
      setSelectedUnitIds([]);
      setMessage(`${selectedUnit.name}が (${hit.x}, ${hit.y}) へ移動中`);
    }
  };

  const onMapPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvasPosition = canvasPoint(event);
    if (!canvasPosition) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    if (event.pointerType === "touch") {
      activePointersRef.current.set(event.pointerId, canvasPosition);
      if (activePointersRef.current.size >= 2) {
        const [first, second] = [...activePointersRef.current.values()];
        const midpoint = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
        pinchGestureRef.current = {
          startDistance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
          startZoom: zoom,
          sceneAnchor: scenePointFromCanvas(midpoint),
        };
        pinchConsumedRef.current = true;
        dragStartRef.current = null;
        cameraDragRef.current = null;
        setDragRect(null);
        setIsPanning(true);
        return;
      }
      if (pinchConsumedRef.current) return;
    }
    const point = scenePointFromCanvas(canvasPosition);
    if (selectionMode) {
      dragStartRef.current = point;
      setDragRect({ x1: point.x, y1: point.y, x2: point.x, y2: point.y });
      return;
    }
    cameraDragRef.current = { pointer: canvasPosition, camera };
    setIsPanning(false);
  };

  const onMapPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvasPosition = canvasPoint(event);
    if (!canvasPosition) return;
    if (event.pointerType === "touch" && activePointersRef.current.has(event.pointerId)) {
      activePointersRef.current.set(event.pointerId, canvasPosition);
      if (pinchGestureRef.current && activePointersRef.current.size >= 2) {
        const [first, second] = [...activePointersRef.current.values()];
        const midpoint = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
        const distance = Math.max(1, Math.hypot(second.x - first.x, second.y - first.y));
        const nextZoom = Math.max(0.55, Math.min(2, pinchGestureRef.current.startZoom * distance / pinchGestureRef.current.startDistance));
        const anchor = { x: canvasSize.width / 2, y: canvasSize.height / 2 };
        const nextCamera = {
          x: anchor.x + (midpoint.x - anchor.x) / nextZoom - pinchGestureRef.current.sceneAnchor.x,
          y: anchor.y + (midpoint.y - anchor.y) / nextZoom - pinchGestureRef.current.sceneAnchor.y,
        };
        const maxX = Math.max(canvasSize.width * 0.65, (MAP_W + MAP_H) * TILE_W / 4) / nextZoom;
        const maxY = Math.max(canvasSize.height * 0.55, (MAP_W + MAP_H) * TILE_H / 4) / nextZoom;
        setZoom(nextZoom);
        setCamera({
          x: Math.max(-maxX, Math.min(maxX, nextCamera.x)),
          y: Math.max(-maxY, Math.min(maxY, nextCamera.y)),
        });
        return;
      }
      if (pinchConsumedRef.current) return;
    }
    const point = scenePointFromCanvas(canvasPosition);
    if (selectionMode && dragStartRef.current) {
      setDragRect({ x1: dragStartRef.current.x, y1: dragStartRef.current.y, x2: point.x, y2: point.y });
      return;
    }
    if (!cameraDragRef.current) return;
    const dx = (canvasPosition.x - cameraDragRef.current.pointer.x) / zoom;
    const dy = (canvasPosition.y - cameraDragRef.current.pointer.y) / zoom;
    if (Math.hypot(dx, dy) < 4 && !isPanning) return;
    setIsPanning(true);
    const maxX = Math.max(canvasSize.width * 0.65, (MAP_W + MAP_H) * TILE_W / 4) / zoom;
    const maxY = Math.max(canvasSize.height * 0.55, (MAP_W + MAP_H) * TILE_H / 4) / zoom;
    setCamera({
      x: Math.max(-maxX, Math.min(maxX, cameraDragRef.current.camera.x + dx)),
      y: Math.max(-maxY, Math.min(maxY, cameraDragRef.current.camera.y + dy)),
    });
  };

  const onMapPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvasPosition = canvasPoint(event);
    if (!canvasPosition) return;
    if (event.pointerType === "touch") {
      const completedPinch = pinchConsumedRef.current;
      const hadPinch = Boolean(pinchGestureRef.current);
      activePointersRef.current.delete(event.pointerId);
      if (activePointersRef.current.size < 2) pinchGestureRef.current = null;
      if (completedPinch) {
        cameraDragRef.current = null;
        dragStartRef.current = null;
        setDragRect(null);
        setIsPanning(false);
        if (hadPinch) setMessage(`ピンチズーム：${Math.round(zoom * 100)}%`);
        if (activePointersRef.current.size === 0) pinchConsumedRef.current = false;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        return;
      }
    }
    const point = scenePointFromCanvas(canvasPosition);
    if (!selectionMode) {
      const cameraDrag = cameraDragRef.current;
      if (!cameraDrag) return;
      const distance = Math.hypot(canvasPosition.x - cameraDrag.pointer.x, canvasPosition.y - cameraDrag.pointer.y);
      if (distance < 6) handleMapTap(point);
      else setMessage("視点を移動しました（描画位置は整数ピクセルに固定）");
      cameraDragRef.current = null;
      setIsPanning(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      return;
    }
    if (!dragStartRef.current) return;
    const start = dragStartRef.current;
    const distance = Math.hypot(point.x - start.x, point.y - start.y);
    let matches: Unit[] = [];

    if (distance < 8) {
      matches = units
        .filter((unit) => unit.team === "ally")
        .filter((unit) => {
          const unitPoint = unitScreenPoint(unit);
          return Math.hypot(point.x - unitPoint.x, point.y - (unitPoint.y - 7)) < 27;
        })
        .slice(0, 1);
    } else {
      const left = Math.min(start.x, point.x);
      const right = Math.max(start.x, point.x);
      const top = Math.min(start.y, point.y);
      const bottom = Math.max(start.y, point.y);
      matches = units.filter((unit) => {
        if (unit.team !== "ally") return false;
        const unitPoint = unitScreenPoint(unit);
        return unitPoint.x >= left && unitPoint.x <= right && unitPoint.y - 12 >= top && unitPoint.y - 12 <= bottom;
      });
    }

    if (distance < 8 && matches[0]) {
      const tapped = matches[0];
      const wasSelected = selectedUnitIds.includes(tapped.id);
      setSelectedUnitIds((current) => wasSelected ? current.filter((id) => id !== tapped.id) : [...current, tapped.id]);
      setSelectedTile(tileAt(Math.round(tapped.x), Math.round(tapped.y)));
      setMessage(wasSelected ? `${tapped.name}の選択を解除（選択モード継続中）` : `${tapped.name}を追加選択（続けて選択できます）`);
    } else if (distance < 8) {
      setMessage("味方ユニットをタップしてください（選択モード継続中）");
    } else {
      setSelectedUnitIds(matches.map((unit) => unit.id));
      if (matches[0]) setSelectedTile(tileAt(Math.round(matches[0].x), Math.round(matches[0].y)));
      setMessage(matches.length ? `${matches.length}個部隊を範囲選択（続けて選択できます）` : "範囲内に味方ユニットはいません");
    }
    setDragRect(null);
    dragStartRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const onMapPointerCancel = (event: PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(event.pointerId);
    if (activePointersRef.current.size < 2) pinchGestureRef.current = null;
    if (activePointersRef.current.size === 0) pinchConsumedRef.current = false;
    dragStartRef.current = null;
    cameraDragRef.current = null;
    setDragRect(null);
    setIsPanning(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const onMapWheel = (event: WheelEvent<HTMLCanvasElement>) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const bounds = canvas.getBoundingClientRect();
    const midpoint = {
      x: (event.clientX - bounds.left) * canvasSize.width / bounds.width,
      y: (event.clientY - bounds.top) * canvasSize.height / bounds.height,
    };
    const sceneAnchor = scenePointFromCanvas(midpoint);
    const nextZoom = Math.max(0.55, Math.min(2, zoom * Math.exp(-event.deltaY * 0.01)));
    const anchor = { x: canvasSize.width / 2, y: canvasSize.height / 2 };
    setZoom(nextZoom);
    setCamera({
      x: anchor.x + (midpoint.x - anchor.x) / nextZoom - sceneAnchor.x,
      y: anchor.y + (midpoint.y - anchor.y) / nextZoom - sceneAnchor.y,
    });
    setMessage(`トラックパッドズーム：${Math.round(nextZoom * 100)}%`);
  };

  const clearSelection = () => {
    setSelectedUnitIds([]);
    setMobileIntelOpen(false);
    setSelectionMode(false);
    setCommandMode(null);
    setDragRect(null);
    cameraDragRef.current = null;
    dragStartRef.current = null;
    setMessage("選択をすべて解除しました");
  };

  const toggleSelectionMode = () => {
    if (selectionMode) {
      setSelectionMode(false);
      setDragRect(null);
      dragStartRef.current = null;
      setMessage(selectedUnitIds.length ? `${selectedUnitIds.length}個部隊を選択中：「移動」「攻撃」「待機」から指令を選択` : "選択モードを終了しました");
      return;
    }
    setSelectionMode(true);
    setCommandMode(null);
    setDragRect(null);
    dragStartRef.current = null;
    setMessage("選択モード：味方をタップ、またはドラッグで囲んでください");
  };

  const retreatToCover = () => {
    if (!selectedUnits.length || selectionMode) return;
    const selectedIds = new Set(selectedUnitIds);
    const enemies = units.filter((unit) => unit.team === "enemy");
    const reserved = new Set<string>();
    const routes = new Map<string, GridPoint[]>();

    for (const unit of selectedUnits) {
      const nearestEnemy = [...enemies].sort((a, b) => Math.hypot(unit.x - a.x, unit.y - a.y) - Math.hypot(unit.x - b.x, unit.y - b.y))[0];
      const candidates = objects.flatMap((object) => movementDirections.map(({ dx, dy }) => ({
        object,
        tile: object.x + dx >= 0 && object.y + dy >= 0 && object.x + dx < MAP_W && object.y + dy < MAP_H
          ? tileAt(object.x + dx, object.y + dy)
          : undefined,
      })))
        .filter((candidate): candidate is { object: BattlefieldObject; tile: Tile } => Boolean(candidate.tile && !candidate.tile.blocked))
        .filter(({ object, tile }) => !nearestEnemy || (tile.x - object.x) * (nearestEnemy.x - object.x) + (tile.y - object.y) * (nearestEnemy.y - object.y) <= 0)
        .filter(({ tile }) => !reserved.has(key(tile.x, tile.y)))
        .sort((a, b) => Math.hypot(unit.x - a.tile.x, unit.y - a.tile.y) - Math.hypot(unit.x - b.tile.x, unit.y - b.tile.y))
        .slice(0, 28);

      for (const { tile } of candidates) {
        const route = findPath(unit, tile, units, objects, selectedIds, MAP_W * MAP_H * 3);
        const alreadyThere = Math.hypot(unit.x - tile.x, unit.y - tile.y) < 0.01;
        if (!route.length && !alreadyThere) continue;
        routes.set(unit.id, route);
        reserved.add(key(tile.x, tile.y));
        break;
      }
    }

    if (!routes.size) {
      setMessage("退避可能な遮蔽地点が見つかりません");
      return;
    }
    cancelQueuedAttacksFor(selectedIds);
    setUnits((current) => current.map((unit) => {
      const route = routes.get(unit.id);
      return route ? { ...unit, route, manualOrder: Boolean(route.length), manualAttackTargetId: undefined, holdPosition: false } : unit;
    }));
    setCommandMode(null);
    rememberCommandSelection(selectedUnitIds);
    setSelectedUnitIds([]);
    setMessage(`${routes.size}個部隊へ退避指令：最寄りの遮蔽物へ移動`);
  };

  const holdSelectedUnits = () => {
    if (!selectedUnits.length || selectionMode) return;
    const selectedIds = new Set(selectedUnitIds);
    setUnits((current) => current.map((unit) => selectedIds.has(unit.id)
      ? { ...unit, route: [], manualOrder: false, manualAttackTargetId: undefined, holdPosition: true }
      : unit));
    setCommandMode(null);
    rememberCommandSelection(selectedUnitIds);
    setSelectedUnitIds([]);
    setMessage(`${selectedIds.size}個部隊へ待機指令：その場を維持し、射程内の敵のみ攻撃`);
  };

  const chooseCommand = (mode: "move" | "attack") => {
    if (!selectedUnits.length || selectionMode) return;
    setCommandMode(mode);
    setMessage(mode === "move"
      ? "移動先をタップしてください（対象指定まではAI行動を継続）"
      : "攻撃対象をタップしてください（対象指定まではAI行動を継続）");
  };

  const chooseAirSupport = () => {
    if (selectionMode || !airUnlocked || airSupportCharges <= 0) return;
    setCommandMode("airstrike");
    setMessage("航空支援：攻撃地点をタップしてください");
  };

  const skillTreePoint = (event: PointerEvent<HTMLDivElement>): ScreenPoint => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const onSkillTreePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const point = skillTreePoint(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    skillTreePointersRef.current.set(event.pointerId, point);
    const points = [...skillTreePointersRef.current.values()];
    if (points.length >= 2) {
      const midpoint = { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 };
      skillTreePinchRef.current = {
        startDistance: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y),
        startZoom: skillTreeZoom,
        contentAnchor: { x: (midpoint.x - skillTreePan.x) / skillTreeZoom, y: (midpoint.y - skillTreePan.y) / skillTreeZoom },
      };
      skillTreeDragRef.current = null;
    } else {
      skillTreeDragRef.current = { pointer: point, camera: skillTreePan };
    }
  };

  const onSkillTreePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!skillTreePointersRef.current.has(event.pointerId)) return;
    const point = skillTreePoint(event);
    skillTreePointersRef.current.set(event.pointerId, point);
    const points = [...skillTreePointersRef.current.values()];
    if (points.length >= 2 && skillTreePinchRef.current) {
      const gesture = skillTreePinchRef.current;
      const distance = Math.max(1, Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y));
      const midpoint = { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 };
      const nextZoom = Math.max(0.42, Math.min(1.5, gesture.startZoom * distance / Math.max(1, gesture.startDistance)));
      setSkillTreeZoom(nextZoom);
      setSkillTreePan({ x: midpoint.x - gesture.contentAnchor.x * nextZoom, y: midpoint.y - gesture.contentAnchor.y * nextZoom });
      return;
    }
    const drag = skillTreeDragRef.current;
    if (drag) setSkillTreePan({ x: drag.camera.x + point.x - drag.pointer.x, y: drag.camera.y + point.y - drag.pointer.y });
  };

  const onSkillTreePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    skillTreePointersRef.current.delete(event.pointerId);
    skillTreePinchRef.current = null;
    const remaining = [...skillTreePointersRef.current.values()][0];
    skillTreeDragRef.current = remaining ? { pointer: remaining, camera: skillTreePan } : null;
  };

  const onSkillTreeWheel = (event: WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const nextZoom = Math.max(0.42, Math.min(1.5, skillTreeZoom * Math.exp(-event.deltaY * 0.0015)));
    const anchor = { x: (pointer.x - skillTreePan.x) / skillTreeZoom, y: (pointer.y - skillTreePan.y) / skillTreeZoom };
    setSkillTreeZoom(nextZoom);
    setSkillTreePan({ x: pointer.x - anchor.x * nextZoom, y: pointer.y - anchor.y * nextZoom });
  };

  const addReinforcements = (current: Unit[], source: Unit | undefined, count: number, skills = purchasedSkills) => {
    if (!source) return current;
    const additions = Array.from({ length: count }, (_, index) => applyRunSkills({
      ...source,
      id: `reinforcement-${++reinforcementSequenceRef.current}`,
      name: `${source.name.replace(/第\d+/, "増援")} ${index + 1}`,
      hp: source.maxHp,
      route: [],
      manualOrder: false,
      manualAttackTargetId: undefined,
      holdPosition: false,
    }, skills));
    return [...current, ...placeWaveInOpenTiles(additions, current, objectsRef.current)];
  };

  const chooseSupplyCard = (cardId: SupplyCardId) => {
    if (gamePhase !== "upgrade" || supplyChosen || supplyChosenRef.current) return;
    supplyChosenRef.current = true;
    setUnits((current) => {
      if (cardId === "rifle-reinforce") return addReinforcements(current, ALLY_UNIT_TEMPLATES.find((unit) => unit.weapon === "rifle"), 5);
      if (cardId === "artillery-reinforce") return addReinforcements(current, ALLY_UNIT_TEMPLATES.find((unit) => unit.weapon === "artillery"), 2);
      if (cardId === "medic-reinforce") return addReinforcements(current, ALLY_UNIT_TEMPLATES.find((unit) => unit.weapon === "medic"), 2);
      if (cardId === "vehicle-reinforce") {
        const ownedVehicle = current.find((unit) => unit.team === "ally" && isArmoredVehicle(unit));
        const vehicleTemplate = ALLY_UNIT_TEMPLATES.find((unit) => unit.armorClass === ownedVehicle?.armorClass);
        return addReinforcements(current, vehicleTemplate, 2);
      }
      if (cardId === "field-hospital") return current.map((unit) => unit.team === "ally" ? { ...unit, hp: Math.min(unit.maxHp, unit.hp + Math.round(unit.maxHp * 0.4)) } : unit);
      if (cardId === "ammunition") return current.map((unit) => unit.team === "ally" ? { ...unit, attack: Math.round(unit.attack * 1.1) } : unit);
      if (cardId === "entrenchment") return current.map((unit) => {
        if (unit.team !== "ally" || !isInfantryUnit(unit)) return unit;
        const nextMaxHp = Math.round(unit.maxHp * 1.12);
        return { ...unit, maxHp: nextMaxHp, hp: Math.min(nextMaxHp, unit.hp + nextMaxHp - unit.maxHp) };
      });
      return current;
    });
    if (cardId === "air-sortie") setAirSupportCharges((current) => current + 2);
    setSupplyChosen(true);
    setSelectedSupplyCard(cardId);
    setUpgradeStage("skills");
    setMessage(`補給「${SUPPLY_CARDS[cardId].title}」を受領しました`);
  };

  const purchaseSkill = (node: SkillNode) => {
    if (gamePhase !== "upgrade" || purchasedSkills.includes(node.id) || purchasingSkillsRef.current.has(node.id) || commandPointsRef.current < node.cost) return;
    if (node.requires && !purchasedSkills.includes(node.requires)) return;
    purchasingSkillsRef.current.add(node.id);
    commandPointsRef.current -= node.cost;
    const nextSkills = [...purchasedSkills, node.id];
    setPurchasedSkills(nextSkills);
    setCommandPoints((current) => current - node.cost);
    setUnits((current) => {
      const strengthened = current.map((unit) => unit.team === "ally" ? applySkillToUnit(unit, node.id) : unit);
      if (node.id === "hmg-team") return addReinforcements(strengthened, ALLY_UNIT_TEMPLATES.find((unit) => unit.weapon === "hmg"), 3, nextSkills);
      if (node.id === "artillery-battery") return addReinforcements(strengthened, ALLY_UNIT_TEMPLATES.find((unit) => unit.weapon === "artillery"), 2, nextSkills);
      if (node.id === "medical-reserve") return addReinforcements(strengthened, ALLY_UNIT_TEMPLATES.find((unit) => unit.weapon === "medic"), 2, nextSkills);
      if (node.id === "armored-car") return addReinforcements(strengthened, ALLY_UNIT_TEMPLATES.find((unit) => unit.armorClass === "armoredCar"), 2, nextSkills);
      if (node.id === "light-tank") return addReinforcements(strengthened, ALLY_UNIT_TEMPLATES.find((unit) => unit.armorClass === "lightTank"), 2, nextSkills);
      if (node.id === "medium-tank") return addReinforcements(strengthened, ALLY_UNIT_TEMPLATES.find((unit) => unit.armorClass === "mediumTank"), 2, nextSkills);
      return strengthened;
    });
    if (node.id === "air-support") {
      setAirUnlocked(true);
      setAirSupportCharges((current) => current + 2);
    }
    if (node.id === "air-reserve") setAirSupportCharges((current) => current + 3);
    if (node.id === "air-strike-power") setAirStrikePower(1.25);
    if (node.id === "air-strike-width") setAirStrikeWidth(1.4);
    if (node.id === "air-squadron") {
      setAirSquadronSize(3);
      setAirSupportCharges((current) => current + 5);
    }
    setMessage(`作戦強化「${node.title}」を取得しました`);
  };

  const beginNextDay = () => {
    if (gamePhase !== "upgrade" || !supplyChosen || transitioningDayRef.current) return;
    transitioningDayRef.current = true;
    setUnits((current) => {
      const rearFormation = current.filter((unit) => unit.team === "ally").map((unit, index) => ({
        ...unit,
        x: 2 + (index % 10) * 1.35,
        y: MAP_H - 2 - Math.floor(index / 10) * 1.45,
        route: [],
        manualOrder: false,
        manualAttackTargetId: undefined,
        holdPosition: false,
      }));
      return placeWaveInOpenTiles(rearFormation, [], objectsRef.current);
    });
    setCurrentDay((current) => Math.min(TOTAL_DAYS, current + 1));
    setCurrentWave(0);
    setSpawnCountdown(3);
    setAttackEffect(null);
    setAiAttackEffects([]);
    setRevivedUnitCount(0);
    setGamePhase("playing");
    setGameRunId((current) => current + 1);
    setMessage(`${currentDay + 1}日目を開始。敵部隊を確認中…`);
  };

  const reset = () => {
    setUnits(INITIAL_UNITS.map((unit) => ({ ...unit })));
    setObjects(INITIAL_OBJECTS.map((object) => ({ ...object })));
    setSelectedUnitIds([]);
    setLastCommandSelectionIds([]);
    setSelectionMode(false);
    setCommandMode(null);
    setAttackEffect(null);
    setAiAttackEffects([]);
    setAirStrikes([]);
    airStrikeRef.current = [];
    airStrikeAppliedRef.current.clear();
    airStrikeSequenceRef.current = 0;
    setAirSupportCharges(AIR_SUPPORT_CHARGES);
    setAirUnlocked(false);
    setAirStrikePower(1);
    setAirStrikeWidth(1);
    setAirSquadronSize(1);
    setSkillTreeZoom(0.6);
    setSkillTreePan({ x: 34, y: 14 });
    appliedAiEffectsRef.current.clear();
    aiEffectClockRef.current = 0;
    aiEffectSequenceRef.current = 0;
    reinforcementSequenceRef.current = 0;
    attackQueueRef.current = [];
    setDragRect(null);
    setCamera(INITIAL_CAMERA);
    setZoom(1);
    setIsPanning(false);
    cameraDragRef.current = null;
    setSelectedTile(tileAt(Math.round(4 * MAP_X_SCALE), Math.round(38 * MAP_Y_SCALE)));
    aiCooldownsRef.current.clear();
    aiContactsRef.current.clear();
    fallenAlliesRef.current.clear();
    gameTimeRef.current = 0;
    setCurrentWave(0);
    setCurrentDay(1);
    setTrainingStep(0);
    setCommandPoints(0);
    setRevivedUnitCount(0);
    commandPointsRef.current = 0;
    setPurchasedSkills([]);
    purchasingSkillsRef.current.clear();
    setSupplyChoices([]);
    setSupplyChosen(false);
    setSelectedSupplyCard(null);
    setUpgradeStage("supply");
    setMobileCommandMenuOpen(false);
    setMobileIntelOpen(false);
    supplyChosenRef.current = false;
    transitioningDayRef.current = false;
    setSpawnCountdown(3);
    setGamePhase("playing");
    setGameRunId((current) => current + 1);
    setMessage("戦場をリセット。敵部隊を確認中…");
  };

  const returnToTitle = () => {
    reset();
    setGamePhase("title");
  };

  const confirmReset = () => {
    if (window.confirm("現在の5日間作戦を最初からやり直します。よろしいですか？")) reset();
  };

  const startTraining = () => {
    reset();
    setUnits(TRAINING_UNITS.map((unit) => ({ ...unit, route: [] })));
    setObjects([{ ...TRAINING_COVER }]);
    setTrainingStep(0);
    setSelectionMode(false);
    setCommandMode(null);
    setSelectedUnitIds([]);
    setSelectedTile(tileAt(TRAINING_START.x, TRAINING_START.y));
    setSpawnCountdown(0);
    setAirUnlocked(true);
    setAirSupportCharges(3);
    setAirSquadronSize(1);
    setAirStrikePower(1);
    setAirStrikeWidth(1);
    setGamePhase("training");
    setMessage("実戦訓練：部隊選択を押し、青い小銃分隊を選択してください");
  };

  const skipTrainingStep = () => {
    if (gamePhase !== "training" || trainingStep >= TRAINING_COMPLETE_STEP) return;
    const nextStep = Math.min(TRAINING_COMPLETE_STEP, trainingStep + 1);
    setTrainingStep(nextStep);
    setSelectedUnitIds([]);
    setSelectionMode(false);
    setCommandMode(null);
    setDragRect(null);
    dragStartRef.current = null;
    setMessage(`項目をスキップ：${TRAINING_STEPS[nextStep].title}`);
  };

  const resetCamera = () => {
    setCamera(INITIAL_CAMERA);
    setZoom(1);
    cameraDragRef.current = null;
    setIsPanning(false);
    setMessage("視点とズームを初期状態へ戻しました");
  };

  const activeTrainingStep = TRAINING_STEPS[trainingStep];
  const activeTrainingDrill = trainingDrillForStep(trainingStep);
  const trainingAllowsAttack = trainingStep === 2 || activeTrainingDrill?.goal === "attack";

  return (
    <main className={gamePhase === "title" || gamePhase === "upgrade" ? "app-shell" : "app-shell battle-shell"}>
      {gamePhase === "title" && (
        <section className="game-screen-overlay title-screen" role="dialog" aria-modal="true" aria-labelledby="game-title">
          <div className="screen-frame title-frame">
            <div className="title-classification"><span>ALLIED FIELD COMMAND</span><b>OPERATION ORDER / 05</b><span>16 AUG 1944 · 0530</span></div>
            <div className="title-layout">
              <section className="title-copy">
                <p className="screen-kicker">WWII QUARTER-VIEW RTS</p>
                <h2 id="game-title"><span>丘陵</span>通過点</h2>
                <p className="screen-subtitle">FIVE DAYS AT THE FRONT</p>
                <div className="title-objective">
                  <small>PRIMARY OBJECTIVE</small>
                  <p>少数の守備隊を補給と作戦強化で育て、5日間・全15ウェーブの攻勢を阻止せよ。</p>
                </div>
                <div className="screen-actions title-actions">
                  <button type="button" className="primary-screen-button" onClick={reset} autoFocus><span>01</span>作戦開始</button>
                  <button type="button" className="secondary-screen-button" onClick={startTraining}><span>02</span>実戦チュートリアル</button>
                </div>
                <p className="screen-note">初期戦力：小銃5個分隊・QF 25-pounder型火砲2門・衛生兵2個分隊</p>
              </section>
              <section className="title-dossier" aria-label="作戦概要">
                <div className="title-tactical-map" aria-hidden="true">
                  <span className="title-map-route" />
                  <span className="title-map-objective">OBJ. HILL PASS</span>
                  {/* Native images keep these pixel-art sprites on exact nearest-neighbor scaling. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="title-unit-heavy" src={LARGE_UNIT_SPRITE_PATHS.ally.heavyTank} alt="" />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="title-unit-medium" src={LARGE_UNIT_SPRITE_PATHS.ally.mediumTank} alt="" />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="title-unit-artillery" src={LARGE_UNIT_SPRITE_PATHS.ally.artillery} alt="" />
                </div>
                <div className="title-dossier-heading"><span>ENEMY ORDER OF BATTLE</span><b>3 WAVES / DAY</b></div>
                <div className="wave-preview" aria-label="敵ウェーブ構成">
                  <article><b>01</b><span>RECON</span><small>装甲車・軽戦車</small></article>
                  <article><b>02</b><span>MAIN FORCE</span><small>中戦車・歩兵・火砲</small></article>
                  <article><b>03</b><span>HEAVY</span><small>重戦車・重機関銃</small></article>
                </div>
              </section>
            </div>
            <div className="screen-meta title-footer">
              <span><b>MAP</b> 32 × 64 BATTLEFIELD</span>
              <span><b>CAMPAIGN</b> 5 DAYS / 15 WAVES</span>
              <span><b>DOCTRINE</b> RUN-BASED SKILL TREE</span>
              <em>FIELD MANUAL FM-RTS-45</em>
            </div>
          </div>
        </section>
      )}

      {gamePhase === "upgrade" && (
        <section className="game-screen-overlay upgrade-screen" role="dialog" aria-modal="true" aria-labelledby="upgrade-title">
          <div className="screen-frame upgrade-frame">
            <div className="upgrade-heading">
              <div><p className="screen-kicker">DAY {currentDay} COMPLETE</p><h2 id="upgrade-title">補給・作戦強化</h2></div>
              <div className="command-points"><small>戦功</small><strong>{commandPoints}</strong><span>CP</span></div>
            </div>
            <div className="upgrade-progress" aria-label={`強化フェーズ ${upgradeStage === "supply" ? "1" : "2"} / 2`}>
              <span className={upgradeStage === "supply" ? "active" : "done"}><b>01</b>補給を選択</span>
              <i aria-hidden="true" />
              <span className={upgradeStage === "skills" ? "active" : ""}><b>02</b>技術ツリー</span>
            </div>
            <p className="upgrade-instruction">
              {revivedUnitCount > 0
                ? `戦力再編で撃破された${revivedUnitCount}部隊が最大体力で復帰しました。`
                : "全生存部隊が次の戦闘へ続投します。"}
              {upgradeStage === "supply"
                ? " まず3枚から補給を1枚選択してください。選択後に技術ツリーへ進みます。"
                : ` 毎日獲得する${COMMAND_POINTS_PER_DAY} CPの戦功で任意のスキルを取得してください。`}
            </p>
            {upgradeStage === "supply" ? (
              <div className="supply-grid" aria-label="補給カード">
                {supplyChoices.map((cardId) => {
                  const card = SUPPLY_CARDS[cardId];
                  return <button type="button" key={cardId} onClick={() => chooseSupplyCard(cardId)}>
                    <small>{card.tag}</small><strong>{card.title}</strong><span>{card.description}</span><b>この補給を選ぶ</b>
                  </button>;
                })}
              </div>
            ) : (
              <div className="skill-stage">
                {selectedSupplyCard && <div className="selected-supply-summary"><span>受領した補給</span><strong>{SUPPLY_CARDS[selectedSupplyCard].title}</strong><small>{SUPPLY_CARDS[selectedSupplyCard].description}</small></div>}
                <div className="skill-tree-toolbar">
                  <span>ドラッグ移動／二本指ピンチで拡大縮小</span>
                  <div><button type="button" onClick={() => setSkillTreeZoom((value) => Math.max(0.42, value - 0.12))} aria-label="技術ツリーを縮小">−</button><b>{Math.round(skillTreeZoom * 100)}%</b><button type="button" onClick={() => setSkillTreeZoom((value) => Math.min(1.5, value + 0.12))} aria-label="技術ツリーを拡大">＋</button></div>
                </div>
                <div
                  className="skill-tree-viewport"
                  aria-label="作戦内スキルツリー"
                  onPointerDown={onSkillTreePointerDown}
                  onPointerMove={onSkillTreePointerMove}
                  onPointerUp={onSkillTreePointerUp}
                  onPointerCancel={onSkillTreePointerUp}
                  onWheel={onSkillTreeWheel}
                >
                  <div className="skill-tree-board" style={{ transform: `translate(${skillTreePan.x}px, ${skillTreePan.y}px) scale(${skillTreeZoom})` }}>
                    <section className="skill-trunk" aria-label="統合司令部の共通技術">
                      <h3>統合司令部</h3>
                      {SKILL_TRUNK.map((node, index) => {
                        const learned = purchasedSkills.includes(node.id);
                        const prerequisiteMet = !node.requires || purchasedSkills.includes(node.requires);
                        return <div className="skill-node-wrap" key={node.id}>
                          {index > 0 && <i aria-hidden="true" />}
                          <button type="button" className={learned ? "learned" : ""} onClick={() => purchaseSkill(node)} disabled={learned || !prerequisiteMet || commandPoints < node.cost}>
                            <small>TIER {index + 1}</small><strong>{node.title}</strong><span>{node.description}</span><b>{learned ? "取得済み" : `${node.cost} CP`}</b>
                          </button>
                        </div>;
                      })}
                    </section>
                    <div className="skill-branch-fork" aria-hidden="true">
                      {SKILL_BRANCHES.map((branch) => <i key={branch} />)}
                    </div>
                    <div className="skill-branch-grid">
                      {SKILL_BRANCHES.map((branch) => <section className="skill-branch" key={branch} data-branch={branch}>
                        <h3>{branch}ドクトリン</h3>
                        {SKILL_NODES.filter((node) => node.branch === branch).map((node, index) => {
                          const learned = purchasedSkills.includes(node.id);
                          const prerequisiteMet = !node.requires || purchasedSkills.includes(node.requires);
                          const prerequisite = node.requires ? SKILL_NODES.find((candidate) => candidate.id === node.requires) : undefined;
                          return <div className="skill-node-wrap" key={node.id}>
                            {index > 0 && <i aria-hidden="true" />}
                            <button type="button" className={learned ? "learned" : ""} onClick={() => purchaseSkill(node)} disabled={learned || !prerequisiteMet || commandPoints < node.cost}>
                              <small>TIER {index + SKILL_TRUNK.length + 1}</small><strong>{node.title}</strong><span>{node.description}</span><b>{learned ? "取得済み" : !prerequisiteMet ? `${prerequisite?.title ?? "前提技術"} 必須` : `${node.cost} CP`}</b>
                            </button>
                          </div>;
                        })}
                      </section>)}
                    </div>
                  </div>
                </div>
                <button type="button" className="primary-screen-button next-day-button" onClick={beginNextDay}>{currentDay + 1}日目へ進む</button>
              </div>
            )}
          </div>
        </section>
      )}

      {gamePhase === "paused" && (
        <section className="game-screen-overlay pause-screen" role="dialog" aria-modal="true" aria-labelledby="pause-title">
          <div className="screen-frame result-frame">
            <p className="screen-kicker">OPERATION PAUSED</p>
            <h2 id="pause-title">一時停止</h2>
            <p className="screen-subtitle">THE BATTLEFIELD IS FROZEN</p>
            <div className="result-stats pause-stats">
              <div><span>現在日</span><strong>{currentDay} / {TOTAL_DAYS}</strong></div>
              <div><span>ウェーブ</span><strong>{Math.max(1, currentWave)} / {TOTAL_WAVES}</strong></div>
              <div><span>味方残存</span><strong>{allyUnitCount}</strong></div>
            </div>
            <div className="screen-actions">
              <button type="button" className="primary-screen-button" onClick={() => setGamePhase("playing")} autoFocus>戦闘へ戻る</button>
              <button type="button" className="secondary-screen-button" onClick={returnToTitle}>タイトルへ戻る</button>
            </div>
            <p className="screen-note">Escキーでも戦闘へ戻れます</p>
          </div>
        </section>
      )}

      {gamePhase === "gameover" && (
        <section className="game-screen-overlay gameover-screen" role="dialog" aria-modal="true" aria-labelledby="gameover-title">
          <div className="screen-frame result-frame">
            <p className="screen-kicker danger">MISSION FAILED</p>
            <h2 id="gameover-title">部隊全滅</h2>
            <p className="screen-subtitle">THE LINE HAS FALLEN</p>
            <div className="result-stats">
              <div><span>到達日</span><strong>{currentDay} / {TOTAL_DAYS}</strong></div>
              <div><span>到達ウェーブ</span><strong>{Math.max(1, currentWave)} / {TOTAL_WAVES}</strong></div>
              <div><span>敵残存部隊</span><strong>{enemyUnitCount}</strong></div>
            </div>
            <div className="screen-actions">
              <button type="button" className="primary-screen-button" onClick={reset} autoFocus>リトライ</button>
              <button type="button" className="secondary-screen-button" onClick={returnToTitle}>タイトルへ戻る</button>
            </div>
          </div>
        </section>
      )}

      {gamePhase === "victory" && (
        <section className="game-screen-overlay victory-screen" role="dialog" aria-modal="true" aria-labelledby="victory-title">
          <div className="screen-frame result-frame">
            <p className="screen-kicker">OPERATION COMPLETE</p>
            <h2 id="victory-title">5日間防衛成功</h2>
            <p className="screen-subtitle">THE LINE HOLDS</p>
            <div className="result-stats">
              <div><span>生存部隊</span><strong>{allyUnitCount}</strong></div>
              <div><span>取得スキル</span><strong>{purchasedSkills.length}</strong></div>
              <div><span>未使用戦功</span><strong>{commandPoints}</strong></div>
            </div>
            <div className="screen-actions">
              <button type="button" className="primary-screen-button" onClick={reset} autoFocus>新しい作戦</button>
              <button type="button" className="secondary-screen-button" onClick={returnToTitle}>タイトルへ戻る</button>
            </div>
          </div>
        </section>
      )}

      {gamePhase === "training" && (
        <section className={`training-coach ${trainingStep === TRAINING_COMPLETE_STEP ? "complete" : ""}`} role="status" aria-live="polite">
          <div className="training-coach-progress" aria-label={`訓練進行 ${trainingStep + 1} / ${TRAINING_STEPS.length}`}>
            {TRAINING_STEPS.map((step, index) => <i key={step.label} className={index <= trainingStep ? "active" : ""} />)}
          </div>
          <small>{activeTrainingStep.label}</small>
          <h2>{activeTrainingStep.title}</h2>
          <p>{activeTrainingStep.description}</p>
          {activeTrainingStep.tips && <div className="training-facts">{activeTrainingStep.tips.map((tip) => <span key={tip}>{tip}</span>)}</div>}
          {trainingStep < TRAINING_COMPLETE_STEP
            ? <b className="training-objective">OBJECTIVE IN PROGRESS</b>
            : <div className="training-complete-actions"><button type="button" onClick={reset}>本作戦を開始</button><button type="button" onClick={returnToTitle}>タイトルへ戻る</button></div>}
          {trainingStep < TRAINING_COMPLETE_STEP && <div className="training-skip-actions">
            <button type="button" onClick={skipTrainingStep}>この項目をスキップ</button>
            <button type="button" onClick={reset}>本作戦へスキップ</button>
            <button type="button" className="training-exit" onClick={returnToTitle}>訓練を終了</button>
          </div>}
        </section>
      )}

      <header className="topbar">
        <div>
          <p className="eyebrow">WWII RTS / FIVE-DAY DEFENSE</p>
          <h1>丘陵通過点 <span>OPERATION</span></h1>
        </div>
        <div className="day-chip">
          <small>{gamePhase === "training"
            ? "FIELD TRAINING"
            : selectionMode
            ? "TACTICAL SLOW"
            : battleComplete
              ? "SECTOR SECURED"
              : spawnCountdown > 0
                ? `WAVE ${currentWave + 1} INCOMING`
                : ENEMY_WAVE_NAMES[Math.max(0, currentWave - 1)]}</small>
          <strong>{gamePhase === "training"
            ? trainingStep === TRAINING_COMPLETE_STEP ? "TRAINING CLEAR" : `STEP ${trainingStep + 1} / ${TRAINING_COMPLETE_STEP}`
            : selectionMode
            ? "TIME ×0.25"
            : battleComplete
              ? `DAY ${TOTAL_DAYS} CLEAR`
              : spawnCountdown > 0
                ? `00:0${spawnCountdown}`
                : `DAY ${currentDay} · ${currentWave} / ${TOTAL_WAVES}`}</strong>
        </div>
      </header>

      <section className="game-layout" aria-label="戦場マップと情報パネル">
        <div className="map-panel">
          <div className="map-toolbar">
            <div className="toolbar-heading"><small>FIELD COMMAND</small><strong>戦術指令</strong></div>
            <div className="toolbar-section selection-tools">
              <span>01 / SELECT</span>
              <button type="button" className={`select-button ${selectionMode ? "active" : ""}`} onClick={toggleSelectionMode} aria-pressed={selectionMode}><i aria-hidden="true">⌖</i>{selectionMode ? "選択完了" : "部隊選択"}</button>
              <button type="button" className="recall-button" onClick={recallLastCommandSelection} disabled={!lastCommandSelectionIds.some((id) => units.some((unit) => unit.team === "ally" && unit.id === id))}><i aria-hidden="true">↶</i>直前部隊</button>
              <button type="button" className="clear-button" onClick={clearSelection} disabled={!selectionMode && selectedUnitIds.length === 0}><i aria-hidden="true">×</i>選択解除 <kbd>Esc</kbd></button>
            </div>
            <div className="toolbar-section order-tools">
              <span>02 / ORDERS</span>
              <button type="button" className={`command-button move-command ${commandMode === "move" ? "active" : ""}`} onClick={() => chooseCommand("move")} disabled={!selectedUnits.length || selectionMode || (gamePhase === "training" && trainingStep !== 1)} aria-pressed={commandMode === "move"}><i aria-hidden="true">➜</i>移動</button>
              <button type="button" className={`command-button attack-command ${commandMode === "attack" ? "active" : ""}`} onClick={() => chooseCommand("attack")} disabled={!selectedUnits.length || selectionMode || (gamePhase === "training" && !trainingAllowsAttack)} aria-pressed={commandMode === "attack"}><i aria-hidden="true">◎</i>攻撃</button>
              <button type="button" className="command-button" onClick={holdSelectedUnits} disabled={!selectedUnits.length || selectionMode || (gamePhase === "training" && trainingStep !== 3)}><i aria-hidden="true">▣</i>待機</button>
              <button type="button" className="command-button" onClick={retreatToCover} disabled={!selectedUnits.length || selectionMode || (gamePhase === "training" && trainingStep !== 4)}><i aria-hidden="true">◢</i>退避</button>
            </div>
            <div className="toolbar-section support-tools">
              <span>03 / SUPPORT</span>
              <button type="button" className={`command-button air-command ${commandMode === "airstrike" ? "active" : ""}`} onClick={chooseAirSupport} disabled={selectionMode || !airUnlocked || airSupportCharges <= 0 || (gamePhase === "training" && trainingStep !== 5)} aria-pressed={commandMode === "airstrike"}><i aria-hidden="true">✦</i>{airUnlocked ? `航空 ${airSquadronSize}機 ×${airSupportCharges}` : "航空支援 未解禁"}</button>
            </div>
            <div className="toolbar-section utility-tools">
              <span>VIEW</span>
              <button type="button" onClick={() => setShowGrid((value) => !value)}><i aria-hidden="true">#</i>{showGrid ? "グリッド非表示" : "グリッド表示"}</button>
              <button type="button" onClick={resetCamera}><i aria-hidden="true">◇</i>視点中央</button>
              {gamePhase === "training"
                ? <button type="button" onClick={returnToTitle}><i aria-hidden="true">←</i>訓練終了</button>
                : <><button type="button" onClick={() => setGamePhase("paused")}><i aria-hidden="true">Ⅱ</i>一時停止</button><button type="button" className="reset-operation" onClick={confirmReset}><i aria-hidden="true">↻</i>作戦リセット</button></>}
            </div>
          </div>
          <nav className="mobile-command-bar" aria-label="スマートフォン用戦術指令">
            <button type="button" className={selectionMode ? "active select" : "select"} onClick={toggleSelectionMode} aria-pressed={selectionMode}><i aria-hidden="true">⌖</i><span>{selectionMode ? "完了" : "選択"}</span></button>
            <button type="button" className={commandMode === "move" ? "active move" : "move"} onClick={() => chooseCommand("move")} disabled={!selectedUnits.length || selectionMode || (gamePhase === "training" && trainingStep !== 1)} aria-pressed={commandMode === "move"}><i aria-hidden="true">➜</i><span>移動</span></button>
            <button type="button" className={commandMode === "attack" ? "active attack" : "attack"} onClick={() => chooseCommand("attack")} disabled={!selectedUnits.length || selectionMode || (gamePhase === "training" && !trainingAllowsAttack)} aria-pressed={commandMode === "attack"}><i aria-hidden="true">◎</i><span>攻撃</span></button>
            <button type="button" onClick={holdSelectedUnits} disabled={!selectedUnits.length || selectionMode || (gamePhase === "training" && trainingStep !== 3)}><i aria-hidden="true">▣</i><span>待機</span></button>
            <button type="button" onClick={retreatToCover} disabled={!selectedUnits.length || selectionMode || (gamePhase === "training" && trainingStep !== 4)}><i aria-hidden="true">◢</i><span>退避</span></button>
            <button type="button" className={mobileCommandMenuOpen ? "active more" : "more"} onClick={() => { setMobileIntelOpen(false); setMobileCommandMenuOpen((open) => !open); }} aria-expanded={mobileCommandMenuOpen}><i aria-hidden="true">•••</i><span>その他</span></button>
          </nav>
          {mobileCommandMenuOpen && <div className="mobile-command-menu" role="menu" aria-label="その他の戦術操作">
            <button type="button" onClick={() => { recallLastCommandSelection(); setMobileCommandMenuOpen(false); }} disabled={!lastCommandSelectionIds.some((id) => units.some((unit) => unit.team === "ally" && unit.id === id))}>↶ 直前部隊</button>
            <button type="button" onClick={() => { clearSelection(); setMobileCommandMenuOpen(false); }} disabled={!selectionMode && selectedUnitIds.length === 0}>× 選択解除</button>
            <button type="button" className={commandMode === "airstrike" ? "active" : ""} onClick={() => { chooseAirSupport(); setMobileCommandMenuOpen(false); }} disabled={selectionMode || !airUnlocked || airSupportCharges <= 0 || (gamePhase === "training" && trainingStep !== 5)}>✦ {airUnlocked ? `航空 ×${airSupportCharges}` : "航空 未解禁"}</button>
            <button type="button" onClick={() => { setShowGrid((value) => !value); setMobileCommandMenuOpen(false); }}># {showGrid ? "グリッド非表示" : "グリッド表示"}</button>
            <button type="button" onClick={() => { resetCamera(); setMobileCommandMenuOpen(false); }}>◇ 視点中央</button>
            {gamePhase === "training"
              ? <button type="button" onClick={returnToTitle}>← 訓練終了</button>
              : <button type="button" onClick={() => { setMobileCommandMenuOpen(false); setGamePhase("paused"); }}>Ⅱ 一時停止</button>}
            {gamePhase !== "training" && <button type="button" className="danger" onClick={confirmReset}>↻ 作戦リセット</button>}
          </div>}
          <div className="canvas-wrap">
            <canvas
              ref={canvasRef}
              className={selectionMode ? "selecting" : commandMode ? "commanding" : isPanning ? "panning" : ""}
              onPointerDown={onMapPointerDown}
              onPointerMove={onMapPointerMove}
              onPointerUp={onMapPointerUp}
              onPointerCancel={onMapPointerCancel}
              onWheel={onMapWheel}
              aria-label="64×32ピクセルのクォータービュー戦場マップ。通常時はドラッグで視点移動、二本指のピンチ操作で拡大縮小、選択モードではタップまたはドラッグで味方を選択できます。"
            />
          </div>
          {(selectedUnits.length > 0 || selectedObject) && <button type="button" className={`mobile-selection-chip ${mobileIntelOpen ? "active" : ""}`} onClick={() => { setMobileCommandMenuOpen(false); setMobileIntelOpen((open) => !open); }} aria-expanded={mobileIntelOpen}>
            <strong>{selectedUnits.length > 1 ? selectedUnits.length : selectedUnit ? unitToken(selectedUnit) : "OBJ"}</strong>
            <span>{selectedUnits.length > 1 ? `${selectedUnits.length}個部隊を選択中` : selectedUnit ? selectedUnit.name : selectedObject?.name}</span>
            <small>{selectedUnit ? `HP ${selectedUnit.hp}/${selectedUnit.maxHp}` : selectedObject ? `HP ${selectedObject.hp}/${selectedObject.maxHp}` : "詳細"}</small>
            <i aria-hidden="true">{mobileIntelOpen ? "▼" : "▲"}</i>
          </button>}
          <div className="map-footer">
            <span>🏠 家屋：射線遮蔽</span>
            <span>🌲 木：{TOTAL_TREE_COUNT}本・移動障害</span>
            <span>北部森林迂回路：車両通行可</span>
            <span>H：重機関銃兵</span>
            <span>自由方向移動</span>
            <span><i className="ally" /> 味方</span>
            <span><i className="enemy" /> 敵</span>
            <span><i className="move" /> 移動可能</span>
            <span>通常ドラッグ：視点移動</span>
            <span>二本指：ズーム {Math.round(zoom * 100)}%</span>
            <span>{gamePhase === "training" ? `実戦訓練 STEP ${Math.min(trainingStep + 1, TRAINING_STEPS.length)} / ${TRAINING_STEPS.length}` : battleComplete ? "5日間防衛成功" : `DAY ${currentDay}・WAVE ${Math.max(1, currentWave)} / ${TOTAL_WAVES}・敵残存 ${enemyUnitCount}`}</span>
            <span>移動・攻撃 → 対象タップ／待機 → 即時</span>
            <b>{MAP_W}×{MAP_H} BATTLEFIELD · {selectionMode ? "TACTICAL TIME 25%" : "MANUAL ORDER PRIORITY"}</b>
          </div>
        </div>

        <aside className={`${selectedUnits.length ? "has-unit-selection" : ""} ${selectedObject ? "has-object-selection" : ""} ${mobileIntelOpen ? "mobile-info-open" : ""}`.trim()}>
          <button type="button" className="mobile-info-close" onClick={() => setMobileIntelOpen(false)}>情報を閉じる ×</button>
          <section className="intel-card">
            <p className="card-label">SELECTED TILE</p>
            <div className="coordinate"><strong>{String(selectedTile.x).padStart(2, "0")}</strong><em>:</em><strong>{String(selectedTile.y).padStart(2, "0")}</strong></div>
            <dl>
              {selectedObject && <div><dt>オブジェクト</dt><dd>{selectedObject.name}　HP {selectedObject.hp}/{selectedObject.maxHp}</dd></div>}
              {selectedObject?.kind === "house" && <div><dt>特性</dt><dd>銃弾を遮蔽／戦車砲・火砲で破壊</dd></div>}
              {selectedObject?.kind === "tree" && <div><dt>特性</dt><dd>移動を妨げる破壊可能物</dd></div>}
              <div><dt>地形</dt><dd>{terrainNames[selectedTile.terrain]}</dd></div>
              <div><dt>高度</dt><dd>LEVEL {selectedTile.elevation} <small>({selectedTile.elevation * LEVEL_H}px)</small></dd></div>
              <div><dt>移動</dt><dd>{selectedTile.blocked ? "不可" : selectedTile.terrain === "mud" || selectedTile.terrain === "rubble" ? "コスト 2" : "コスト 1"}</dd></div>
            </dl>
          </section>

          <section className="unit-card">
            <p className="card-label">SELECTED UNITS <span>{selectedUnits.length}</span></p>
            {selectedUnits.length > 1 ? (
              <>
                <div className="selection-summary"><strong>{selectedUnits.length}</strong><div><h2>複数部隊</h2><p>GROUP SELECTED</p></div></div>
                <ul className="unit-list">{selectedUnits.map((unit) => <li key={unit.id}><span>{unitToken(unit)}</span>{unit.name}</li>)}</ul>
                <p className="hint">攻撃命令は対象撃破まで継続。「待機」中は移動せず射程内の敵のみ攻撃します。</p>
              </>
            ) : selectedUnit ? (
              <>
                <div className="unit-title"><span className="unit-token">{unitToken(selectedUnit)}</span><div><h2>{selectedUnit.name}</h2><p>ALLIED UNIT</p></div></div>
                <div className="stat"><span>移動力</span><div>{Array.from({ length: 5 }, (_, index) => <i className={index < selectedUnit.move ? "filled" : ""} key={index} />)}</div><b>{selectedUnit.move}</b></div>
                <p className="logical-coordinate">HP {selectedUnit.hp} / {selectedUnit.maxHp} · X {selectedUnit.x.toFixed(2)} / Y {selectedUnit.y.toFixed(2)} <em>{selectedUnit.holdPosition ? "HOLD" : selectedUnit.manualAttackTargetId ? "FOCUS" : selectedUnit.manualOrder ? "MANUAL" : selectedUnitMoving ? "AI MOVE" : "AUTO"}</em></p>
                {isArmoredVehicle(selectedUnit) && (
                  <p className="hint">
                    {ARMOR_CLASS_NAMES[armorClassFor(selectedUnit)]} ／ 外観 {LARGE_UNIT_REFERENCE_NAMES[largeUnitSpriteKey(selectedUnit)!]} ／ {ATTACK_CLASS_NAMES[attackClassFor(selectedUnit)]} ／ 速度倍率 {(selectedUnit.speed ?? 1).toFixed(2)}
                  </p>
                )}
                <p className="hint">{selectedUnit.weapon === "medic"
                  ? `衛生兵：回復範囲 ${(selectedUnit.medicHealRange ?? MEDIC_HEAL_RANGE).toFixed(1)} / 回復量 ${selectedUnit.medicHealAmount ?? MEDIC_HEAL_AMOUNT} / 同時回復 ${medicHealCapacity(selectedUnit)}部隊`
                  : selectedUnit.weapon === "smg"
                  ? `短機関銃：短射程 ${selectedUnit.range.toFixed(2)} / 5発高速連射 / 着弾が散開`
                  : selectedUnit.weapon === "rifle"
                    ? `小銃：長射程 ${selectedUnit.range.toFixed(2)} / 安定した単発射撃`
                    : selectedUnit.weapon === "hmg" && !isArmoredVehicle(selectedUnit)
                      ? `重機関銃兵：ライフル同等射程 ${selectedUnit.range.toFixed(2)} / 攻撃時に伏せて二脚を展開 / 14発連射`
                    : selectedUnit.weapon === "largeCannon"
                      ? `大口径砲：射程 ${selectedUnit.range.toFixed(2)} / 歩兵を一撃で撃破 / 装填8秒 / 装甲目標を優先`
                    : selectedUnit.weapon === "artillery"
                      ? `${LARGE_UNIT_REFERENCE_NAMES.artillery}：長射程 ${selectedUnit.range.toFixed(2)} / 対装甲・建造物は大口径砲判定 / 対歩兵威力は抑制 / 半径2.5タイル範囲攻撃`
                      : `${ATTACK_CLASS_NAMES[attackClassFor(selectedUnit)]}：射程 ${selectedUnit.range.toFixed(2)} / 装甲目標を優先`}</p>
              </>
            ) : <p className="hint">「部隊選択」を押し、青い味方をタップまたはドラッグで囲んでください。</p>}
          </section>

          <section className="controls-card">
            <p className="card-label">HOW TO PLAY</p>
            <ol>
              <li><b>01</b><span>「部隊選択」を押す</span></li>
              <li><b>02</b><span>1日3ウェーブ、全滅後3秒で次が出現</span></li>
              <li><b>03</b><span>「選択完了」で終了／Escで全解除</span></li>
              <li><b>04</b><span>通常時のドラッグで視点を移動</span></li>
              <li><b>05</b><span>移動／攻撃は対象をタップ、待機はその場を維持</span></li>
            </ol>
          </section>
        </aside>
      </section>
    </main>
  );
}
