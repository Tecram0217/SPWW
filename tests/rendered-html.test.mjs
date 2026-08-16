import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the complete game entry screen", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<html lang="ja">/i);
  assert.match(html, /丘陵通過点/);
  assert.match(html, /5日間防衛 WWII RTS/);
  assert.match(html, /FIVE DAYS AT THE FRONT/);
  assert.match(html, /5 DAYS \/ 15 WAVES/);
  assert.match(html, /作戦開始/);
  assert.match(html, /実戦チュートリアル/);
  assert.match(html, /航空支援 未解禁/);
  assert.match(html, /直前部隊/);
  assert.match(html, /OPERATION ORDER \/ 05/);
  assert.match(html, /FIELD COMMAND/);
  assert.match(html, /戦術指令/);
  assert.doesNotMatch(html, /Building your site|Your site is taking shape|codex-preview/i);
  assert.doesNotMatch(html, /react-loading-skeleton/i);
});

test("keeps the five-day campaign, safety controls, and responsive input wired", async () => {
  const [page, css, layout, errorScreen, packageJson, nextConfig, pagesWorkflow] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/error.tsx", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../next.config.ts", import.meta.url), "utf8"),
    readFile(new URL("../.github/workflows/deploy-pages.yml", import.meta.url), "utf8"),
  ]);

  assert.match(page, /const TOTAL_DAYS = 5/);
  assert.match(page, /const publicAsset = \(path: string\) => `\$\{PUBLIC_BASE_PATH\}\$\{path\}`/);
  assert.match(page, /const TOTAL_WAVES = 3/);
  assert.match(page, /const COMMAND_POINTS_PER_DAY = 4/);
  assert.match(page, /type GamePhase = [^;]*"training"[^;]*"paused"[^;]*"upgrade"[^;]*"victory"/);
  assert.match(page, /const TRAINING_UNITS: Unit\[] = \[/);
  assert.match(page, /const TRAINING_STEPS: TrainingStep\[\] = \[/);
  assert.match(page, /const TRAINING_DRILLS: TrainingDrill\[] = \[/);
  assert.match(page, /const TRAINING_COMPLETE_STEP = TRAINING_STEPS\.length - 1/);
  assert.match(page, /trainingStepRef\.current < 2/);
  assert.match(page, /訓練小銃分隊/);
  assert.match(page, /訓練標的/);
  assert.match(page, /待機命令/);
  assert.match(page, /退避命令/);
  assert.match(page, /航空支援/);
  assert.match(page, /教導QF 25-pounder/);
  assert.match(page, /教導Daimler装甲車/);
  assert.match(page, /教導M3 Stuart/);
  assert.match(page, /教導M4 Sherman/);
  assert.match(page, /教導Churchill Mk IV/);
  assert.match(page, /const skipTrainingStep = \(\) =>/);
  assert.match(page, /この項目をスキップ/);
  assert.match(page, /本作戦へスキップ/);
  assert.match(page, /const friendlyIds = actor\.team === "ally" \? alliedIds : enemyIds/);
  assert.match(page, /const target: CombatTarget = intendedTarget/);
  assert.match(page, /drawPixelUnitSprite\(ctx, unit, point, action, spriteFrame, facing,/);
  assert.match(page, /const defaultFacing = unit\.team === "ally" \? 1 : -1/);
  assert.match(page, /context\.scale\(facing >= 0 \? 1 : -1, 1\)/);
  assert.match(page, /const ALLY_LARGE_UNIT_SPRITE_LAYOUTS/);
  assert.match(page, /const ENEMY_LARGE_UNIT_SPRITE_LAYOUTS/);
  assert.match(page, /largeUnitSpriteImagesRef\.current\[unit\.team\]\[largeSpriteKey\]/);
  assert.match(page, /const groundContactY = point\.y \+ \(largeSpriteLayout \? 0 : 7\)/);
  assert.match(page, /artillery: \{ width: 96, height: 96, groundY: 78/);
  assert.match(page, /const TRAINING_START: GridPoint = \{ x: 4, y: 57 \}/);
  assert.match(page, /const TRAINING_DRILL_TARGET: GridPoint = \{ x: 14, y: 43 \}/);
  assert.match(page, /左下→右上へ前進/);
  assert.match(page, /const normalizedX = \(point\.x - visualCenter\.x\) \/ \(layout\.width \/ 2\)/);
  assert.match(page, /const visualHeight = Math\.max\(24, layout\.groundY - 6\)/);
  assert.match(page, /const hitScore = Math\.max\(Math\.abs\(normalizedX\), Math\.abs\(normalizedY\)\)/);
  assert.match(page, /largeUnitMuzzlePoint\(attacker, from, effectFacing\)/);
  assert.doesNotMatch(page, /const dustColor = phase/);
  assert.match(page, /drawPixelMuzzleFlash/);
  assert.match(page, /drawPixelExplosion/);
  assert.match(page, /rememberCommandSelection\(selectedUnitIds\)/);
  assert.match(page, /LARGE_UNIT_SPRITE_PATHS/);
  assert.match(page, /largeUnitSpriteImagesRef/);
  assert.match(page, /Math\.max\(MAP_W, MAP_H\) && !destination/);
  assert.match(page, /document\.addEventListener\("visibilitychange"/);
  assert.match(page, /window\.confirm\("現在の5日間作戦を最初からやり直します/);
  assert.match(page, /onSkillTreePointerMove/);
  assert.match(page, /drawSupplyCards/);
  assert.match(page, /supplyChosenRef/);
  assert.match(page, /purchasingSkillsRef/);
  assert.match(css, /\.skill-tree-viewport[^{]*\{[^}]*touch-action:\s*none/s);
  assert.match(css, /canvas[^{]*\{[^}]*image-rendering:\s*pixelated/s);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(css, /\.training-facts/);
  assert.match(css, /\.training-skip-actions/);
  assert.match(layout, /applicationName:\s*"丘陵通過点"/);
  assert.match(layout, /5日間・全15ウェーブ/);
  assert.doesNotMatch(layout, /テスト|試作|プロトタイプ/);
  assert.match(errorScreen, /直前の画面を再試行/);
  assert.match(errorScreen, /window\.location\.reload/);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
  assert.match(packageJson, /"build:pages": "node scripts\/build-pages\.mjs"/);
  assert.match(nextConfig, /output: "export"/);
  assert.match(nextConfig, /GITHUB_PAGES_BUILD === "true"/);
  assert.match(nextConfig, /basePath/);
  assert.match(pagesWorkflow, /actions\/configure-pages@v5/);
  assert.match(pagesWorkflow, /npm run build:pages/);
  assert.match(pagesWorkflow, /path: \.\/out/);
});

test("ships optimized quarter-view sprites for every large weapon class", async () => {
  const spriteNames = [
    "qf-25-pounder.png",
    "daimler-armored-car.png",
    "m3-stuart.png",
    "m4-sherman.png",
    "churchill-heavy.png",
  ];
  for (const spriteName of spriteNames) {
    const sprite = await stat(new URL(`../public/assets/units/${spriteName}`, import.meta.url));
    assert.ok(sprite.size > 3_000, `${spriteName} should contain the detailed sprite`);
    assert.ok(sprite.size < 40_000, `${spriteName} should stay lightweight`);
  }

  const alliedUpperRightSprites = [
    "qf-25-pounder-ne.png",
    "daimler-armored-car-ne.png",
    "m3-stuart-ne.png",
    "m4-sherman-ne.png",
    "churchill-heavy-ne.png",
  ];
  for (const spriteName of alliedUpperRightSprites) {
    const sprite = await readFile(new URL(`../public/assets/units/${spriteName}`, import.meta.url));
    assert.equal(sprite.readUInt32BE(16), 96, `${spriteName} should use a 96px canvas width`);
    assert.equal(sprite.readUInt32BE(20), 96, `${spriteName} should use a 96px canvas height`);
    assert.ok(sprite.length > 1_000, `${spriteName} should contain the detailed upper-right sprite`);
    assert.ok(sprite.length < 25_000, `${spriteName} should stay lightweight while retaining smooth RGBA edges`);
  }
});
