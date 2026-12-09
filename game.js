"use strict";

// Jump tuning. Distances use the game's artwork pixels.
const MIN_TAKEOFF_SPEED = 140; // px/s upward for the shortest tap.
const TAKEOFF_SPEED = 223; // px/s upward at full charge.
const FULL_HOLD_MS = 150;  // Automatically take off after this many milliseconds.
const GRAVITY = 510;       // px/s² downward. Increase for a quicker return.
// Version A reads these height fractions at equally spaced points in a jump.
// The last segment continues below launch level when the ground slopes away.
const PRESET_JUMP_HEIGHTS = [0, 0.56, 0.88, 1, 1, 1, 0.88, 0.56, 0];

// Stamina tuning. Costs are points per takeoff.
const SMALL_JUMP_COST = 8;
const FULL_JUMP_COST = 24;
const RECOVERY_DELAY_SECONDS = 0.4;
const RECOVERY_PER_SECOND = 30; // Points restored per second on the ground.

// Surface tuning. Acceleration and braking use artwork pixels per second squared.
const SURFACES = {
  grass: { label: "Grass", speedScale: 1,    acceleration: 240, braking: 240, recoveryScale: 1 },
  sand:  { label: "Sand",  speedScale: 0.78, acceleration: 170, braking: 130, recoveryScale: 0.5 },
  snow:  { label: "Snow",  speedScale: 1,    acceleration: 65,  braking: 240, recoveryScale: 1 },
  ice:   { label: "Ice",   speedScale: 1,    acceleration: 34,  braking: 18,  recoveryScale: 1 }
};
// The main trail opens on a flat meadow, then each surface gets one hill loop.
// Obstacle positions are the world coordinates of their central crystal.
const TILE_WIDTH = HillTrail.length / 2;
const MEADOW_LENGTH = TILE_WIDTH * 3;
const MEADOW_OBSTACLES = [[248, "pebble"], [496, "shards"], [768, "shards"], [1096, "spire"]];
const COURSE_SECTIONS = [
  { surface: "sand",  obstacles: [[204, "pebble"], [397, "cluster"]] },
  { surface: "snow",  obstacles: [[394, "spire"], [755, "cluster"]] },
  { surface: "ice",   obstacles: [[95, "spire"], [422, "spire"]] },
  { surface: "grass", obstacles: [[373, "spire"], [759, "shards"]] }
];
const LOOP_OBSTACLES = COURSE_SECTIONS.flatMap((section, index) =>
  section.obstacles.map(([x, variant]) => [index * HillTrail.length + x, variant])
);
const OBSTACLE_NAMES = { pebble: "Low crystals", shards: "Low crystals", cluster: "Crystal cluster", spire: "Tall spire" };
const PREVIEW_SECONDS = 2.5;
const FOOT_OFFSET = 25;
const EASED_PACE_SCALE = 0.8;
const MAX_GRADE_EFFECT = 0.12; // At most a 12% change to the surface's target pace.
const MAX_GRASS_PACE = 197;
const MAX_PREVIEW_DISTANCE = MAX_GRASS_PACE * (1 + MAX_GRADE_EFFECT) * PREVIEW_SECONDS;

const MAX_STAMINA = 100;
const PHYSICS_HZ = 120;
const STEP_SECONDS = 1 / PHYSICS_HZ;
const pixelsPerMetre = 8;
const recordKey = "my-dino.ember-valley.best-metres";

console.log("[my-dino] Game script loaded");
const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
const stage = document.getElementById("stage");
const overlay = document.getElementById("overlay");
const openingTip = document.getElementById("result").textContent;
const action = document.getElementById("action");
const statusLabel = document.getElementById("status");
const trailSelector = document.getElementById("trail-mode");
const paceToggle = document.getElementById("ease-pace");
const lookahead = document.getElementById("lookahead");
const nextName = document.getElementById("next-name");
const nextCrystal = document.getElementById("next-crystal").getContext("2d");
const surfaceLabel = document.getElementById("surface-name");
const speedLabel = document.getElementById("run-speed");
const distanceLabel = document.getElementById("distance");
const bestLabel = document.getElementById("best");
const staminaBar = document.getElementById("stamina");
const staminaValue = document.getElementById("stamina-value");
const staminaMessage = document.getElementById("stamina-message");
const announcement = document.getElementById("announcement");
const art = ValleyArt;
document.querySelectorAll("[data-icon]").forEach(art.icon);

let state = "ready";
let travelled = 0;
let runSpeed = 0;
let trailMode = trailSelector.value;
let easedPace = paceToggle.checked;
let groundSample = HillTrail.sample(0);
let elevation = 0;   // Foot height above the course datum, positive upwards.
let grounded = true;
let upwardSpeed = 0;
let jumpVersion = "B";
let presetJump = null;
let stamina = MAX_STAMINA;
let landedAtTick = 0;
let tiredMessageTimer;
let charge = null; // The input and start time of a grounded crouch.
let spaceDown = false;
let obstacles = [];
let nextObstacleIndex = 0;
let scene;
let playerX = 0;
let clockStart = 0;
let completedTicks = 0;
let pausedAt = null;
let animation = 0;
let best = 0;
let inPlaytest = false;
let trialBest = 0;
let freeTrail;
let freeEase;

try {
  const saved = Number(localStorage.getItem(recordKey));
  if (Number.isSafeInteger(saved) && saved >= 0) best = saved;
} catch { /* The game can still run when browser storage is unavailable. */ }

function formatScore(score) {
  return String(score).padStart(4, "0");
}
bestLabel.textContent = formatScore(best);

function surfaceAt(distance) {
  if (trailMode === "hills") return "grass";
  if (trailMode !== "mixed") return trailMode;
  if (distance < MEADOW_LENGTH) return "grass";
  const section = Math.floor((distance - MEADOW_LENGTH) / HillTrail.length);
  return COURSE_SECTIONS[section % COURSE_SECTIONS.length].surface;
}

function hillDistance(distance) {
  return trailMode === "hills" ? distance : distance - MEADOW_LENGTH;
}

function grassPace(distance) {
  return Math.min(MAX_GRASS_PACE, 122 + distance * .004);
}

function advanceRunner(surface) {
  const previousSpeed = runSpeed;
  if (grounded) {
    const paceScale = easedPace ? EASED_PACE_SCALE : 1;
    const gradeEffect = Math.max(-MAX_GRADE_EFFECT, Math.min(MAX_GRADE_EFFECT, groundSample.grade * 0.5));
    const target = grassPace(travelled) * surface.speedScale * paceScale * (1 - gradeEffect);
    const difference = target - runSpeed;
    const rate = difference >= 0 ? surface.acceleration : surface.braking;
    runSpeed += Math.sign(difference) * Math.min(Math.abs(difference), rate * STEP_SECONDS);
  }
  // The feet, crystals, score and scrolling trail share one world distance.
  travelled += (previousSpeed + runSpeed) * 0.5 * STEP_SECONDS;
}

function resetTrail() {
  charge = null;
  presetJump = null;
  travelled = 0;
  runSpeed = 0;
  groundSample = HillTrail.sample(hillDistance(0));
  elevation = groundSample.height;
  grounded = true;
  upwardSpeed = 0;
  stamina = MAX_STAMINA;
  landedAtTick = 0;
  clearTiredMessage();
  obstacles = [];
  nextObstacleIndex = 0;
  fillTrail();
  distanceLabel.textContent = formatScore(0);
}

function courseObstacle(index) {
  if (index < MEADOW_OBSTACLES.length) {
    const [position, variant] = MEADOW_OBSTACLES[index];
    return { position, variant };
  }
  const n = index - MEADOW_OBSTACLES.length;
  const lap = Math.floor(n / LOOP_OBSTACLES.length);
  const [offset, variant] = LOOP_OBSTACLES[n % LOOP_OBSTACLES.length];
  return { position: MEADOW_LENGTH + lap * COURSE_SECTIONS.length * HillTrail.length + offset, variant };
}

function warningDistance() {
  // The fastest possible approach includes downhill speed from the previous surface.
  return grassPace(travelled + MAX_PREVIEW_DISTANCE) * (1 + MAX_GRADE_EFFECT) * PREVIEW_SECONDS;
}

function fillTrail() {
  if (trailMode === "hills") return;
  const horizon = travelled + Math.max(canvas.width + 60, warningDistance());
  while (!obstacles.length || obstacles.at(-1).position < horizon) {
    obstacles.push(courseObstacle(nextObstacleIndex++));
  }
}

function showLookahead() {
  // Once a whole crystal is visible, the indicator can preview the one beyond it.
  const visibleEdge = travelled + canvas.width - playerX - FOOT_OFFSET - 16;
  const next = obstacles.find(item => item.position > visibleEdge);
  lookahead.hidden = state !== "running" || !next || next.position - travelled > warningDistance();
  if (lookahead.hidden || lookahead.dataset.variant === next.variant) return;
  lookahead.dataset.variant = next.variant;
  nextName.textContent = OBSTACLE_NAMES[next.variant] + " ahead";
  nextCrystal.clearRect(0, 0, 34, 40);
  art.obstacle(nextCrystal, 17, next.variant, () => 37);
}

function resize() {
  const width = Math.max(220, Math.round(stage.clientWidth / stage.clientHeight * art.height));
  canvas.width = width;
  canvas.height = art.height;
  playerX = Math.round(width * .13);
  ctx.imageSmoothingEnabled = false;
  scene = art.scenery(width, TILE_WIDTH, HillTrail.maxHeight);
  if (state === "ready") resetTrail();
  draw();
}

function draw() {
  showLookahead();
  const surface = surfaceAt(travelled);
  if (surfaceLabel.dataset.surface !== surface) {
    surfaceLabel.dataset.surface = surface;
    surfaceLabel.textContent = SURFACES[surface].label;
  }
  const speedText = (runSpeed / pixelsPerMetre).toFixed(1);
  if (speedLabel.textContent !== speedText) speedLabel.textContent = speedText;
  const wholePoints = Math.floor(stamina);
  if (staminaBar.value !== wholePoints) {
    staminaBar.value = wholePoints;
    staminaValue.textContent = String(wholePoints);
  }
  art.background(ctx, scene, travelled);
  // Course distance zero lies beneath the dinosaur's feet, even after a resize.
  const leftEdge = Math.round(travelled) - playerX - FOOT_OFFSET;
  const groundY = x => art.ground - HillTrail.pixelHeight(hillDistance(leftEdge + x));
  for (let x = 0; x < canvas.width;) {
    const worldX = leftEdge + x;
    const tile = scene.tiles[surfaceAt(worldX)];
    const sourceX = worldX - Math.floor(worldX / TILE_WIDTH) * TILE_WIDTH;
    const limit = Math.min(canvas.width - x, TILE_WIDTH - sourceX);
    const top = groundY(x);
    let width = 1;
    while (width < limit && groundY(x + width) === top) width++;
    ctx.drawImage(tile, sourceX, 0, width, tile.height, x, top, width, tile.height);
    x += width;
  }
  if (trailMode === "hills") {
    const lap = Math.max(0, Math.floor(leftEdge / HillTrail.length));
    for (let d = lap * HillTrail.length + HillTrail.flagPosition; d < leftEdge + canvas.width; d += HillTrail.length) {
      const x = d - leftEdge;
      if (x >= -12) art.pennant(ctx, x, groundY(x));
    }
  }
  for (const item of obstacles) {
    const x = Math.round(item.position) - leftEdge;
    if (x > -20 && x < canvas.width + 20) art.obstacle(ctx, x, item.variant, groundY);
  }
  const clearance = Math.max(0, elevation - groundSample.height);
  const shadowWidth = Math.max(2, Math.round(34 - clearance * .36));
  ctx.fillStyle = "rgba(70,55,60,0.28)";
  const shadowLeft = playerX + FOOT_OFFSET - Math.floor(shadowWidth / 2);
  for (let x = shadowLeft; x < shadowLeft + shadowWidth; x++) ctx.fillRect(x, groundY(x) + 1, 1, 2);
  const pose = state === "ready" ? 0 : Math.floor(travelled / 12);
  const feetY = grounded ? groundY(playerX + FOOT_OFFSET) : art.ground - Math.ceil(elevation);
  art.runner(ctx, playerX, feetY, pose, !grounded, state === "over", charge !== null, groundY, groundSample.grade, FOOT_OFFSET);
}

function hitsObstacle(item) {
  // Separate head, body and foot boxes leave empty space around the tail safe.
  if (Math.abs(item.position - travelled) > 65) return false;
  const left = item.position - travelled + FOOT_OFFSET;
  const drop = charge ? art.crouchDrop : 0;
  const playerBoxes = [
    [11, 30, 9 - drop, 17 - drop],
    [27, 37, 13 - drop, 24 - drop],
    [34, 48, 19 - drop, 29 - drop],
    charge ? [23, 30, 1, 7] : [21, 27, 1, 10]
  ];
  for (const [offset, tall, lean] of art.clusters[item.variant]) {
    const centre = left + offset;
    const base = HillTrail.sample(hillDistance(item.position + offset)).height;
    const half = Math.round(tall * .27);
    const crystalBoxes = [[centre-half, centre+half, 0, tall*.61], [centre+lean-1, centre+lean+2, tall*.6, tall-1]];
    for (const [px1,px2,py1,py2] of playerBoxes) {
      for (const [cx1,cx2,cy1,cy2] of crystalBoxes) {
        if (px2 > cx1 && px1 < cx2 && elevation+py2 > base+cy1 && elevation+py1 < base+cy2) return true;
      }
    }
  }
  return false;
}

function finish() {
  state = "over";
  charge = null;
  runSpeed = 0;
  const score = Math.floor(travelled / pixelsPerMetre);
  if (!inPlaytest && score > best) {
    best = score;
    bestLabel.textContent = formatScore(best);
    try { localStorage.setItem(recordKey, String(best)); } catch { /* Session best still works. */ }
  }
  statusLabel.textContent = "Game over";
  statusLabel.dataset.state = state;
  document.getElementById("prompt").textContent = "Game over";
  const result = document.getElementById("result");
  result.textContent = "Distance " + score + " m";
  result.hidden = false;
  document.getElementById("action-label").textContent = "Run again";
  overlay.hidden = false;
  announcement.textContent = "Game over. You ran " + score + " metres. Press Space or R to restart.";
  draw();
}

function updateJump(surface) {
  let nextSpeed, freeHeight;
  if (presetJump) {
    const elapsed = ++presetJump.ticks * STEP_SECONDS;
    const position = elapsed / presetJump.duration * (PRESET_JUMP_HEIGHTS.length - 1);
    const segment = Math.min(Math.floor(position), PRESET_JUMP_HEIGHTS.length - 2);
    const from = PRESET_JUMP_HEIGHTS[segment], to = PRESET_JUMP_HEIGHTS[segment + 1];
    const heightFraction = from + (to - from) * (position - segment);
    freeHeight = presetJump.origin + presetJump.slopeSpeed * elapsed + presetJump.height * heightFraction;
    nextSpeed = (freeHeight - elevation) / STEP_SECONDS;
  } else {
    // Shared gravity also controls unassisted falls off the trail in either version.
    nextSpeed = upwardSpeed - GRAVITY * STEP_SECONDS;
    freeHeight = elevation + (upwardSpeed + nextSpeed) * 0.5 * STEP_SECONDS;
  }
  if (freeHeight > groundSample.height) {
    elevation = freeHeight;
    upwardSpeed = nextSpeed;
    grounded = false;
    charge = null;
    return;
  }

  if (!grounded) landedAtTick = completedTicks + 1;
  presetJump = null;
  grounded = true;
  elevation = groundSample.height;
  upwardSpeed = groundSample.grade * runSpeed;
  const groundedSeconds = (completedTicks - landedAtTick) * STEP_SECONDS;
  if (stamina < MAX_STAMINA && groundedSeconds >= RECOVERY_DELAY_SECONDS) {
    stamina = Math.min(MAX_STAMINA, stamina + RECOVERY_PER_SECOND * surface.recoveryScale * STEP_SECONDS);
  }
}

function update() {
  const surface = SURFACES[surfaceAt(travelled)];
  advanceRunner(surface);
  groundSample = HillTrail.sample(hillDistance(travelled));
  updateJump(surface);
  if (trailMode !== "hills") {
    fillTrail();
    while (obstacles[0].position - travelled + playerX + FOOT_OFFSET < -20) obstacles.shift();
  }
  const score = formatScore(Math.floor(travelled / pixelsPerMetre));
  if (distanceLabel.textContent !== score) distanceLabel.textContent = score;
  if (obstacles.some(hitsObstacle)) finish();
}

function advanceTo(timestamp) {
  if (pausedAt !== null) return;
  // A slow frame can contain several fixed ticks. A fast one can contain none.
  const targetTick = Math.floor((timestamp - clockStart) * PHYSICS_HZ / 1000);
  const firstTick = completedTicks;
  while (completedTicks < targetTick && state === "running") {
    update();
    completedTicks++;
    // Compare against simulation time so the threshold also works between frames.
    const tickTime = clockStart + completedTicks * 1000 / PHYSICS_HZ;
    if (charge && tickTime >= charge.startedAt + FULL_HOLD_MS) takeOff(FULL_HOLD_MS);
  }
  if (inPlaytest && completedTicks > firstTick) {
    const score = Math.floor(travelled / pixelsPerMetre);
    if (score > trialBest) {
      trialBest = score;
      bestLabel.textContent = formatScore(score);
    }
    // Only simulated running time counts, including the last tick of a collision.
    StudyUI.progress((completedTicks - firstTick) * STEP_SECONDS, score);
    if (state === "over") StudyUI.checkpoint();
  }
}

function frame(timestamp) {
  animation = 0;
  if (state !== "running" || pausedAt !== null || document.hidden) return;
  advanceTo(timestamp);
  draw();
  if (state === "running") animation = requestAnimationFrame(frame);
}

function start() {
  if (state === "review" || StudyUI.blocksPlay()) return;
  if (inPlaytest) {
    if (state === "running") advanceTo(performance.now());
    if (StudyUI.runStarted() === false) return;
  }
  cancelAnimationFrame(animation);
  resetTrail();
  canvas.focus({ preventScroll: true });
  state = "running";
  overlay.hidden = true;
  statusLabel.textContent = "Running";
  statusLabel.dataset.state = state;
  announcement.textContent = trailMode === "hills" ? "Hill practice. Hold Space at the pennant." : openingTip;
  completedTicks = 0;
  clockStart = performance.now();
  pausedAt = null;
  draw();
  animation = requestAnimationFrame(frame);
}

function clearTiredMessage() {
  clearTimeout(tiredMessageTimer);
  staminaMessage.textContent = "";
}

function takeOff(heldMs) {
  charge = null;
  clearTiredMessage();
  if (stamina < SMALL_JUMP_COST) {
    staminaMessage.textContent = "Too tired to jump";
    tiredMessageTimer = setTimeout(clearTiredMessage, 1200);
    return;
  }

  const requestedStrength = Math.min(1, Math.max(0, heldMs / FULL_HOLD_MS));
  const costRange = FULL_JUMP_COST - SMALL_JUMP_COST;
  const requestedCost = SMALL_JUMP_COST + requestedStrength * costRange;
  const cost = Math.min(requestedCost, stamina);
  // Invert the cost curve when only part of the requested jump is affordable.
  const strength = cost < requestedCost ? (cost - SMALL_JUMP_COST) / costRange : requestedStrength;
  stamina -= cost;
  grounded = false;
  const impulse = MIN_TAKEOFF_SPEED + strength * (TAKEOFF_SPEED - MIN_TAKEOFF_SPEED);
  if (jumpVersion === "A") {
    // Match the level-ground peak and flight time once, using the affordable jump.
    presetJump = {
      origin: elevation, slopeSpeed: upwardSpeed, ticks: 0,
      height: impulse * impulse / (2 * GRAVITY), duration: 2 * impulse / GRAVITY
    };
  }
  upwardSpeed += impulse;
}

function beginCharge(input) {
  if (document.hidden || pausedAt !== null || state === "review" || StudyUI.blocksPlay()) return;
  if (state === "over") {
    start();
    return; // The restart press is fully consumed, including its release.
  }
  if (state === "ready") start();
  const now = performance.now();
  advanceTo(now);
  if (state === "running" && !charge && grounded) {
    charge = { input, startedAt: now };
    draw();
  }
}

function releaseCharge(input) {
  if (charge?.input !== input) return;
  const now = performance.now();
  advanceTo(now);
  // The last tick may already have launched the jump or ended the run.
  if (charge) takeOff(now - charge.startedAt);
  draw();
}

function cancelCharge() {
  if (!charge) return;
  charge = null;
  draw();
}

action.addEventListener("click", start);
document.getElementById("restart").addEventListener("click", start);
function changeTrailSettings() {
  if (inPlaytest) return;
  if (state === "running" && !document.hidden) advanceTo(performance.now());
  const wasPractice = trailMode === "hills";
  trailMode = trailSelector.value;
  easedPace = paceToggle.checked;
  const practice = trailMode === "hills";
  if (wasPractice !== practice) {
    document.getElementById("location-name").textContent = practice ? "Hill practice" : "Ember Valley";
    if (state !== "ready") {
      start();
      return;
    }
    resetTrail();
    const hint = document.getElementById("result");
    hint.textContent = practice ? "Hold Space or touch the trail at the pennant." : openingTip;
    hint.hidden = false;
  }
  draw();
  if (state === "running") canvas.focus({ preventScroll: true });
}
trailSelector.addEventListener("change", changeTrailSettings);
paceToggle.addEventListener("change", changeTrailSettings);
canvas.addEventListener("pointerdown", event => {
  if (event.button !== 0 || !event.isPrimary) return;
  canvas.setPointerCapture(event.pointerId);
  beginCharge(event.pointerId);
});
canvas.addEventListener("pointerup", event => releaseCharge(event.pointerId));
canvas.addEventListener("lostpointercapture", event => {
  if (charge?.input === event.pointerId) cancelCharge();
});
document.addEventListener("keydown", event => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || StudyUI.blocksPlay()) return;
  if (event.code === "Space") {
    const control = event.target.closest("button, a, select, input");
    if (control && control !== action) return;
    event.preventDefault();
    if (!event.repeat && !spaceDown) {
      spaceDown = true;
      beginCharge("Space");
    }
  } else if (event.code === "KeyR" && !event.repeat) {
    event.preventDefault();
    start();
  }
});
document.addEventListener("keyup", event => {
  if (event.code !== "Space") return;
  spaceDown = false;
  releaseCharge("Space");
});
function pauseRun() {
  spaceDown = false;
  if (state !== "running" || pausedAt !== null) return;
  const now = performance.now();
  advanceTo(now);
  if (state !== "running") return;
  charge = null;
  pausedAt = now;
  cancelAnimationFrame(animation);
  statusLabel.textContent = "Paused";
  statusLabel.dataset.state = "paused";
  if (inPlaytest) StudyUI.checkpoint();
  draw();
}

function resumeRun() {
  if (pausedAt === null || document.hidden || !document.hasFocus()) return;
  clockStart += performance.now() - pausedAt;
  pausedAt = null;
  statusLabel.textContent = "Running";
  statusLabel.dataset.state = state;
  animation = requestAnimationFrame(frame);
}

window.addEventListener("blur", pauseRun);
window.addEventListener("focus", resumeRun);
document.addEventListener("visibilitychange", () => document.hidden ? pauseRun() : resumeRun());
window.addEventListener("pagehide", pauseRun);
window.addEventListener("pageshow", resumeRun);

// Both rounds use the same ready screen, course settings and reset path.
function showReadyTrail() {
  cancelAnimationFrame(animation);
  state = "ready";
  pausedAt = null;
  spaceDown = false;
  completedTicks = 0;
  resetTrail();
  const practice = trailMode === "hills";
  document.getElementById("location-name").textContent = practice ? "Hill practice" : "Ember Valley";
  document.getElementById("prompt").textContent = "Ready to run?";
  const hint = document.getElementById("result");
  hint.textContent = practice ? "Hold Space or touch the trail at the pennant." : openingTip;
  hint.hidden = false;
  document.getElementById("action-label").textContent = "Start run";
  statusLabel.textContent = "Ready";
  statusLabel.dataset.state = "ready";
  announcement.textContent = "";
  overlay.hidden = false;
  bestLabel.textContent = formatScore(inPlaytest ? trialBest : best);
  draw();
}

const StudyGame = {
  prepare(version, bestScore = 0) {
    if (!inPlaytest) {
      freeTrail = trailMode;
      freeEase = easedPace;
    }
    inPlaytest = true;
    jumpVersion = version;
    trialBest = bestScore;
    trailMode = trailSelector.value = "mixed";
    easedPace = paceToggle.checked = false;
    trailSelector.disabled = paceToggle.disabled = true;
    showReadyTrail();
  },
  finish() {
    if (!inPlaytest) return;
    if (state === "running") advanceTo(performance.now());
    cancelAnimationFrame(animation);
    state = "review";
    pausedAt = null;
    charge = null;
    spaceDown = false;
    runSpeed = 0;
    clearTiredMessage();
    statusLabel.textContent = "Finished";
    statusLabel.dataset.state = state;
    overlay.hidden = true;
    draw();
  },
  freePlay() {
    if (!inPlaytest) return;
    inPlaytest = false;
    jumpVersion = "B";
    trailMode = trailSelector.value = freeTrail;
    easedPace = paceToggle.checked = freeEase;
    trailSelector.disabled = paceToggle.disabled = false;
    showReadyTrail();
  }
};

resize();
new ResizeObserver(resize).observe(stage);
