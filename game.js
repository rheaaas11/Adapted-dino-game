const canvas = document.querySelector("#gameCanvas");
const ctx = canvas.getContext("2d");

const scoreEl = document.querySelector("#score");
const bestScoreEl = document.querySelector("#bestScore");
const overlay = document.querySelector("#overlay");
const statusText = document.querySelector("#statusText");
const startButton = document.querySelector("#startButton");
const jumpButton = document.querySelector("#jumpButton");
const restartButton = document.querySelector("#restartButton");
const playerUpload = document.querySelector("#playerUpload");
const obstacleUpload = document.querySelector("#obstacleUpload");
const obstacleCount = document.querySelector("#obstacleCount");
const clearObstaclesButton = document.querySelector("#clearObstaclesButton");
const musicUpload = document.querySelector("#musicUpload");
const musicStatus = document.querySelector("#musicStatus");
const musicButton = document.querySelector("#musicButton");
const nextMusicButton = document.querySelector("#nextMusicButton");
const volumeSlider = document.querySelector("#volumeSlider");
const defaultPlayerSrc = "./assets/sombr-head.png";
const defaultSongSrc = "./assets/starter-song.mp3";
const defaultSongName = "Starter song";
const maxCustomObstacles = 12;
const musicDbName = "sombr-stomper-music";
const musicStoreName = "tracks";
const musicQueueId = "queue";
const oldMusicTrackId = "background";
const bgMusic = new Audio();

bgMusic.volume = Number(volumeSlider.value) / 100;

const world = {
  width: 1200,
  height: 520,
  groundY: 405,
  gravity: 3300,
  jumpVelocity: -1250,
  airJumpBoost: -720,
  maxUpwardVelocity: -1480,
  baseSpeed: 420,
  maxJumps: 3,
};

const state = {
  mode: "ready",
  lastTime: 0,
  distance: 0,
  score: 0,
  bonusScore: 0,
  best: Number(localStorage.getItem("sombr-stomper-best") || 0),
  speed: world.baseSpeed,
  spawnTimer: 0,
  nextSpawn: 1.15,
  groundOffset: 0,
  playerImage: null,
  obstacleImages: [],
  customObstacleSources: [],
  obstacles: [],
  particles: [],
  dust: [],
  floaters: [],
  shake: 0,
  musicLoaded: false,
  musicPlaying: false,
  musicName: "",
  musicQueue: [],
  currentTrackIndex: 0,
  currentObjectUrl: "",
};

const obstacleTypes = [
  {
    type: "rogue-sombr",
    width: 76,
    height: 82,
    yOffset: 82,
    minScore: 0,
    weight: 5,
  },
  {
    type: "stack",
    width: 82,
    height: 128,
    yOffset: 128,
    minScore: 35,
    weight: 3,
  },
  {
    type: "roller",
    width: 88,
    height: 46,
    yOffset: 46,
    minScore: 15,
    weight: 4,
  },
  {
    type: "bird",
    width: 94,
    height: 58,
    yOffset: 86,
    minScore: 55,
    weight: 4,
  },
  {
    type: "kite-bird",
    width: 112,
    height: 62,
    yOffset: 112,
    minScore: 120,
    weight: 2,
  },
];

const player = {
  x: 142,
  y: world.groundY - 104,
  width: 96,
  height: 104,
  velocityY: 0,
  grounded: true,
  jumpsUsed: 0,
  rotation: 0,
};

bestScoreEl.textContent = state.best;

function loadImage(src, callback) {
  const image = new Image();
  image.onload = () => callback(image);
  image.src = src;
}

function loadStoredImage(key, callback) {
  const src = localStorage.getItem(key);
  if (!src) return;
  loadImage(src, callback);
}

function updateObstacleCount() {
  const count = state.customObstacleSources.length;
  obstacleCount.textContent = `${count} custom pic${count === 1 ? "" : "s"} loaded`;
  clearObstaclesButton.disabled = count === 0;
}

function updateMusicUi() {
  if (state.musicLoaded) {
    const total = state.musicQueue.length;
    musicStatus.textContent = total > 1 ? `${state.musicName} (${state.currentTrackIndex + 1}/${total})` : state.musicName;
  } else {
    musicStatus.textContent = "No song loaded";
  }
  musicButton.disabled = !state.musicLoaded;
  nextMusicButton.disabled = state.musicQueue.length < 2;
  musicButton.innerHTML = `<span aria-hidden="true">♪</span>${state.musicPlaying ? "Pause music" : "Play music"}`;
}

function openMusicDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(musicDbName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(musicStoreName, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function loadSavedMusic() {
  openMusicDb()
    .then(
      (db) =>
        new Promise((resolve, reject) => {
          const store = db.transaction(musicStoreName).objectStore(musicStoreName);
          const request = store.get(musicQueueId);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        }),
    )
    .then((playlist) => {
      if (playlist?.tracks?.length) {
        setMusicQueue(playlist.tracks, 0);
        return;
      }
      loadOldSavedMusic();
    })
    .catch(() => {
      loadDefaultMusic();
    });
}

function loadOldSavedMusic() {
  openMusicDb()
    .then(
      (db) =>
        new Promise((resolve, reject) => {
          const request = db.transaction(musicStoreName).objectStore(musicStoreName).get(oldMusicTrackId);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        }),
    )
    .then((track) => {
      if (track?.blob) {
        setMusicQueue([{ name: track.name || "Uploaded song", blob: track.blob }], 0);
        return;
      }
      loadDefaultMusic();
    })
    .catch(loadDefaultMusic);
}

function loadDefaultMusic() {
  bgMusic.src = defaultSongSrc;
  bgMusic.oncanplaythrough = () => {
    bgMusic.oncanplaythrough = null;
    bgMusic.onerror = null;
    setMusicQueue([{ name: defaultSongName, src: defaultSongSrc, bundled: true }], 0);
  };
  bgMusic.onerror = () => {
    bgMusic.oncanplaythrough = null;
    bgMusic.onerror = null;
    state.musicLoaded = false;
    state.musicQueue = [];
    updateMusicUi();
  };
}

function saveMusicQueue() {
  const uploadedTracks = state.musicQueue
    .filter((track) => track.blob)
    .map((track) => ({
      name: track.name,
      blob: track.blob,
    }));

  return openMusicDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(musicStoreName, "readwrite");
        tx.objectStore(musicStoreName).put({
          id: musicQueueId,
          tracks: uploadedTracks,
        });
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      }),
  );
}

function setMusicQueue(tracks, startIndex = 0) {
  state.musicQueue = tracks;
  state.currentTrackIndex = clamp(startIndex, 0, Math.max(0, tracks.length - 1));
  loadCurrentTrack(false);
}

function loadCurrentTrack(shouldPlay) {
  const track = state.musicQueue[state.currentTrackIndex];
  if (!track) {
    state.musicLoaded = false;
    state.musicPlaying = false;
    updateMusicUi();
    return;
  }

  if (state.currentObjectUrl) {
    URL.revokeObjectURL(state.currentObjectUrl);
    state.currentObjectUrl = "";
  }

  bgMusic.pause();
  bgMusic.currentTime = 0;
  bgMusic.src = track.blob ? URL.createObjectURL(track.blob) : track.src;
  if (track.blob) state.currentObjectUrl = bgMusic.src;
  state.musicLoaded = true;
  state.musicPlaying = false;
  state.musicName = track.name || "Background song";
  updateMusicUi();

  if (shouldPlay) playMusic();
}

function playMusic() {
  if (!state.musicLoaded) return;
  bgMusic
    .play()
    .then(() => {
      state.musicPlaying = true;
      updateMusicUi();
    })
    .catch(() => {
      musicStatus.textContent = "Press play again";
    });
}

function playNextTrack(shouldPlay = state.musicPlaying) {
  if (!state.musicQueue.length) return;
  state.currentTrackIndex = (state.currentTrackIndex + 1) % state.musicQueue.length;
  loadCurrentTrack(shouldPlay);
}

loadImage(localStorage.getItem("sombr-stomper-player") || defaultPlayerSrc, (image) => {
  state.playerImage = image;
});

try {
  const saved = JSON.parse(localStorage.getItem("sombr-stomper-obstacles") || "[]");
  state.customObstacleSources = saved.slice(0, maxCustomObstacles);
  state.customObstacleSources.forEach((src) => loadImage(src, (image) => state.obstacleImages.push(image)));
} catch {
  localStorage.removeItem("sombr-stomper-obstacles");
}
updateObstacleCount();

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  ctx.setTransform(
    (rect.width * dpr) / world.width,
    0,
    0,
    (rect.height * dpr) / world.height,
    0,
    0,
  );
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function setMode(mode, message = "") {
  state.mode = mode;
  statusText.textContent = message;
  overlay.classList.toggle("is-hidden", mode === "running");
  startButton.textContent = mode === "gameover" ? "Try again" : "Start";
}

function resetGame() {
  state.distance = 0;
  state.score = 0;
  state.bonusScore = 0;
  state.speed = world.baseSpeed;
  state.spawnTimer = 0;
  state.nextSpawn = 1.05;
  state.groundOffset = 0;
  state.obstacles = [];
  state.particles = [];
  state.dust = [];
  state.floaters = [];
  state.shake = 0;
  player.y = world.groundY - player.height;
  player.velocityY = 0;
  player.grounded = true;
  player.jumpsUsed = 0;
  player.rotation = 0;
  scoreEl.textContent = "0";
}

function startGame() {
  resetGame();
  setMode("running", "");
  state.lastTime = performance.now();
}

function performJump() {
  if (player.jumpsUsed >= world.maxJumps) return;
  if (player.grounded) {
    player.velocityY = world.jumpVelocity;
  } else {
    player.velocityY = Math.max(
      world.maxUpwardVelocity,
      Math.min(player.velocityY, 0) + world.airJumpBoost,
    );
  }
  player.grounded = false;
  player.jumpsUsed += 1;
  state.dust.push({
    x: player.x + 20,
    y: player.y + player.height - 8,
    vx: -135,
    life: 0.18,
    size: 9 + player.jumpsUsed * 2,
  });
}

function jump() {
  if (state.mode === "ready") {
    startGame();
    performJump();
    return;
  }

  if (state.mode === "gameover") {
    startGame();
    performJump();
    return;
  }

  if (state.mode !== "running") return;
  performJump();
}

function randomObstacleImage() {
  if (!state.obstacleImages.length) return null;
  return state.obstacleImages[Math.floor(Math.random() * state.obstacleImages.length)];
}

function chooseObstacleType() {
  const available = obstacleTypes.filter((item) => item.minScore <= state.score);
  const totalWeight = available.reduce((sum, item) => sum + item.weight, 0);
  let roll = Math.random() * totalWeight;
  for (const item of available) {
    roll -= item.weight;
    if (roll <= 0) return item;
  }
  return available[0];
}

function spawnObstacle() {
  const template = chooseObstacleType();
  const scale = 0.9 + Math.random() * 0.22;
  const isSombrAsset = state.obstacleImages.length && Math.random() > 0.36;
  const width = template.width * scale;
  const height = template.height * scale;
  state.obstacles.push({
    type: isSombrAsset ? "custom-sombr" : template.type,
    x: world.width + 70,
    y: world.groundY - template.yOffset * scale,
    width,
    height,
    image: isSombrAsset ? randomObstacleImage() : null,
    wobble: Math.random() * Math.PI * 2,
    spin: 0,
    passed: false,
  });
}

function rectsOverlap(a, b) {
  const insetA = 18;
  const insetB = 10;
  return (
    a.x + insetA < b.x + b.width - insetB &&
    a.x + a.width - insetA > b.x + insetB &&
    a.y + insetA < b.y + b.height - insetB &&
    a.y + a.height - insetA > b.y + insetB
  );
}

function explode() {
  const centerX = player.x + player.width / 2;
  const centerY = player.y + player.height / 2;
  state.shake = 14;
  for (let i = 0; i < 52; i += 1) {
    const angle = (Math.PI * 2 * i) / 52 + Math.random() * 0.28;
    const speed = 160 + Math.random() * 580;
    state.particles.push({
      x: centerX,
      y: centerY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 120,
      size: 6 + Math.random() * 16,
      life: 0.68 + Math.random() * 0.38,
      maxLife: 1,
      color: ["#f1b84a", "#c65336", "#2f7f6f", "#fffaf0"][Math.floor(Math.random() * 4)],
    });
  }
  playBoom();
}

function gameOver() {
  if (state.mode === "gameover") return;
  explode();
  state.best = Math.max(state.best, state.score);
  localStorage.setItem("sombr-stomper-best", String(state.best));
  bestScoreEl.textContent = state.best;
  setMode("gameover", `Boom. Score ${state.score}.`);
}

function playBoom() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  const audio = new AudioContext();
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = "sawtooth";
  oscillator.frequency.setValueAtTime(130, audio.currentTime);
  oscillator.frequency.exponentialRampToValueAtTime(38, audio.currentTime + 0.24);
  gain.gain.setValueAtTime(0.0001, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.18, audio.currentTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.26);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start();
  oscillator.stop(audio.currentTime + 0.28);
}

function update(delta) {
  if (state.mode === "running") {
    state.distance += state.speed * delta;
    state.score = Math.floor(state.distance / 16) + state.bonusScore;
    state.speed = world.baseSpeed + clamp(state.score * 1.6, 0, 580);
    state.groundOffset = (state.groundOffset + state.speed * delta) % 76;
    scoreEl.textContent = state.score;

    player.velocityY += world.gravity * delta;
    player.y += player.velocityY * delta;
    if (player.y >= world.groundY - player.height) {
      if (!player.grounded && player.velocityY > 500) {
        state.dust.push({
          x: player.x + 20,
          y: world.groundY - 8,
          vx: -120,
          life: 0.28,
          size: 14,
        });
      }
      player.y = world.groundY - player.height;
      player.velocityY = 0;
      player.grounded = true;
      player.jumpsUsed = 0;
    }
    player.rotation = player.grounded ? 0 : clamp(player.velocityY / 1900, -0.42, 0.38);

    state.spawnTimer += delta;
    if (state.spawnTimer > state.nextSpawn) {
      spawnObstacle();
      state.spawnTimer = 0;
      state.nextSpawn = 0.72 + Math.random() * 0.82 - clamp(state.score / 600, 0, 0.28);
    }

    state.obstacles.forEach((obstacle) => {
      obstacle.x -= state.speed * delta;
      obstacle.wobble += delta * (obstacle.type.includes("bird") ? 13 : 8);
      obstacle.spin += delta * state.speed * 0.045;
      if (!obstacle.passed && obstacle.x + obstacle.width < player.x) {
        obstacle.passed = true;
        const bonus = obstacle.type.includes("bird") ? 8 : 4;
        state.bonusScore += bonus;
        state.dust.push({
          x: player.x + player.width,
          y: player.y + player.height - 10,
          vx: -180,
          life: 0.22,
          size: 10,
        });
        state.floaters.push({
          x: player.x + player.width + 18,
          y: player.y + 28,
          text: `+${bonus}`,
          life: 0.62,
        });
      }
    });
    state.obstacles = state.obstacles.filter((obstacle) => obstacle.x + obstacle.width > -80);

    const playerBounds = {
      x: player.x,
      y: player.y,
      width: player.width,
      height: player.height,
    };
    if (state.obstacles.some((obstacle) => rectsOverlap(playerBounds, obstacle))) {
      gameOver();
    }
  }

  state.particles.forEach((particle) => {
    particle.life -= delta;
    particle.vy += 1320 * delta;
    particle.x += particle.vx * delta;
    particle.y += particle.vy * delta;
  });
  state.particles = state.particles.filter((particle) => particle.life > 0);

  state.dust.forEach((puff) => {
    puff.life -= delta;
    puff.x += puff.vx * delta;
    puff.y -= 24 * delta;
  });
  state.dust = state.dust.filter((puff) => puff.life > 0);
  state.floaters.forEach((floater) => {
    floater.life -= delta;
    floater.y -= 42 * delta;
  });
  state.floaters = state.floaters.filter((floater) => floater.life > 0);
  state.shake = Math.max(0, state.shake - 50 * delta);
}

function drawSky() {
  const gradient = ctx.createLinearGradient(0, 0, 0, world.height);
  gradient.addColorStop(0, "#cfeefa");
  gradient.addColorStop(0.62, "#f8f4e9");
  gradient.addColorStop(1, "#e3c377");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, world.width, world.height);

  ctx.fillStyle = "rgba(255, 250, 240, 0.86)";
  drawCloud(184, 84, 1.05);
  drawCloud(540, 128, 0.72);
  drawCloud(940, 76, 0.88);
}

function drawCloud(x, y, scale) {
  ctx.beginPath();
  ctx.ellipse(x, y, 38 * scale, 20 * scale, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 34 * scale, y - 10 * scale, 48 * scale, 28 * scale, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 78 * scale, y, 40 * scale, 22 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawGround() {
  ctx.fillStyle = "#72553a";
  ctx.fillRect(0, world.groundY, world.width, world.height - world.groundY);
  ctx.fillStyle = "#9d7449";
  ctx.fillRect(0, world.groundY, world.width, 10);

  ctx.strokeStyle = "rgba(255, 250, 240, 0.35)";
  ctx.lineWidth = 3;
  for (let x = -80 - state.groundOffset; x < world.width + 80; x += 76) {
    ctx.beginPath();
    ctx.moveTo(x, world.groundY + 36);
    ctx.lineTo(x + 34, world.groundY + 28);
    ctx.stroke();
  }
}

function drawSombrero(x, y, width, height, color = "#2f7f6f", brim = "#f1b84a") {
  ctx.save();
  ctx.translate(x + width / 2, y + height / 2);
  ctx.fillStyle = brim;
  ctx.beginPath();
  ctx.ellipse(0, -18, width * 0.58, height * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, -26, width * 0.33, Math.PI, 0);
  ctx.lineTo(width * 0.33, -18);
  ctx.lineTo(-width * 0.33, -18);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(29, 33, 31, 0.18)";
  ctx.fillRect(-width * 0.34, -20, width * 0.68, 5);
  ctx.restore();
}

function drawPlaceholderHead(x, y, width, height, angry = false) {
  ctx.save();
  drawSombrero(x, y, width, height, "#2f7f6f", "#f1b84a");
  ctx.translate(x + width / 2, y + height / 2);

  ctx.fillStyle = "#d28a56";
  ctx.beginPath();
  ctx.ellipse(0, 6, width * 0.33, height * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1d211f";
  ctx.beginPath();
  ctx.arc(-width * 0.11, -2, 4, 0, Math.PI * 2);
  ctx.arc(width * 0.11, -2, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#1d211f";
  ctx.lineWidth = 4;
  ctx.beginPath();
  if (angry) {
    ctx.moveTo(-width * 0.17, 20);
    ctx.lineTo(width * 0.17, 16);
  } else {
    ctx.arc(0, 12, width * 0.14, 0.1, Math.PI - 0.1);
  }
  ctx.stroke();
  ctx.restore();
}

function drawBird(x, y, width, height, flap) {
  ctx.save();
  ctx.translate(x + width / 2, y + height / 2);
  ctx.fillStyle = "#1d211f";
  ctx.beginPath();
  ctx.ellipse(3, 2, width * 0.24, height * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#c65336";
  ctx.beginPath();
  ctx.moveTo(width * 0.24, -3);
  ctx.lineTo(width * 0.42, 3);
  ctx.lineTo(width * 0.24, 10);
  ctx.closePath();
  ctx.fill();

  const wingLift = Math.sin(flap) * height * 0.32;
  ctx.strokeStyle = "#1d211f";
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-width * 0.08, 0);
  ctx.quadraticCurveTo(-width * 0.3, -height * 0.34 - wingLift, -width * 0.46, 2);
  ctx.moveTo(width * 0.02, 0);
  ctx.quadraticCurveTo(width * 0.18, -height * 0.28 + wingLift, width * 0.34, 4);
  ctx.stroke();

  ctx.fillStyle = "#fffaf0";
  ctx.beginPath();
  ctx.arc(width * 0.14, -7, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawRollingHat(x, y, width, height, spin) {
  ctx.save();
  ctx.translate(x + width / 2, y + height / 2);
  ctx.rotate(spin);
  drawSombrero(-width / 2, -height / 2 + 10, width, height * 1.3, "#c65336", "#f1b84a");
  ctx.restore();
}

function drawStack(x, y, width, height, wobble) {
  const layers = 3;
  for (let i = 0; i < layers; i += 1) {
    const layerWidth = width * (1 - i * 0.1);
    const layerHeight = height * 0.42;
    const layerX = x + (width - layerWidth) / 2 + Math.sin(wobble + i) * 4;
    const layerY = y + height - layerHeight * (i + 1) * 0.82;
    drawPlaceholderHead(layerX, layerY, layerWidth, layerHeight, true);
  }
}

function drawImageCover(image, x, y, width, height) {
  const scale = Math.max(width / image.width, height / image.height);
  const scaledWidth = image.width * scale;
  const scaledHeight = image.height * scale;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 14);
  ctx.clip();
  ctx.drawImage(
    image,
    x + (width - scaledWidth) / 2,
    y + (height - scaledHeight) / 2,
    scaledWidth,
    scaledHeight,
  );
  ctx.restore();
}

function drawImageFit(image, x, y, width, height) {
  const scale = Math.min(width / image.width, height / image.height);
  const scaledWidth = image.width * scale;
  const scaledHeight = image.height * scale;
  const imageX = x + (width - scaledWidth) / 2;
  const imageY = y + (height - scaledHeight) / 2;
  ctx.save();
  ctx.fillStyle = "rgba(255, 250, 240, 0.72)";
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 12);
  ctx.fill();
  ctx.shadowColor = "rgba(29, 33, 31, 0.2)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 5;
  ctx.drawImage(image, imageX, imageY, scaledWidth, scaledHeight);
  ctx.restore();
}

function drawPlayerImage(image, x, y, width, height) {
  const scale = Math.max(width / image.width, height / image.height);
  const scaledWidth = image.width * scale;
  const scaledHeight = image.height * scale;
  ctx.save();
  ctx.shadowColor = "rgba(29, 33, 31, 0.28)";
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 8;
  ctx.beginPath();
  ctx.ellipse(x + width / 2, y + height / 2, width * 0.48, height * 0.5, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(
    image,
    x + (width - scaledWidth) / 2,
    y + (height - scaledHeight) / 2,
    scaledWidth,
    scaledHeight,
  );
  ctx.restore();
}

function drawPlayer() {
  if (state.mode === "gameover" && state.particles.length) return;
  ctx.save();
  ctx.translate(player.x + player.width / 2, player.y + player.height / 2);
  ctx.rotate(player.rotation);
  ctx.translate(-player.width / 2, -player.height / 2);
  if (state.playerImage) {
    drawPlayerImage(state.playerImage, 0, 0, player.width, player.height);
  } else {
    drawPlaceholderHead(0, 0, player.width, player.height, false);
  }
  ctx.restore();
}

function drawObstacles() {
  state.obstacles.forEach((obstacle) => {
    const bob = Math.sin(obstacle.wobble) * (obstacle.type.includes("bird") ? 8 : 3);
    if (obstacle.image) {
      drawImageFit(obstacle.image, obstacle.x, obstacle.y + bob, obstacle.width, obstacle.height);
    } else if (obstacle.type === "bird" || obstacle.type === "kite-bird") {
      drawBird(obstacle.x, obstacle.y + bob, obstacle.width, obstacle.height, obstacle.wobble);
    } else if (obstacle.type === "roller") {
      drawRollingHat(obstacle.x, obstacle.y + bob, obstacle.width, obstacle.height, obstacle.spin);
    } else if (obstacle.type === "stack") {
      drawStack(obstacle.x, obstacle.y + bob, obstacle.width, obstacle.height, obstacle.wobble);
    } else {
      drawPlaceholderHead(obstacle.x, obstacle.y + bob, obstacle.width, obstacle.height, true);
    }
  });
}

function drawJumpPips() {
  const remaining = state.mode === "running" ? world.maxJumps - player.jumpsUsed : world.maxJumps;
  const x = 28;
  const y = 28;
  for (let i = 0; i < world.maxJumps; i += 1) {
    ctx.beginPath();
    ctx.arc(x + i * 28, y, 8, 0, Math.PI * 2);
    ctx.fillStyle = i < remaining ? "#2f7f6f" : "rgba(29, 33, 31, 0.22)";
    ctx.fill();
  }
}

function drawDust() {
  state.dust.forEach((puff) => {
    const alpha = clamp(puff.life / 0.28, 0, 1);
    ctx.globalAlpha = alpha * 0.45;
    ctx.fillStyle = "#fffaf0";
    ctx.beginPath();
    ctx.ellipse(puff.x, puff.y, puff.size * (1.4 - alpha), puff.size * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}

function drawFloaters() {
  state.floaters.forEach((floater) => {
    const alpha = clamp(floater.life / 0.62, 0, 1);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "#c65336";
    ctx.font = "800 28px Inter, system-ui, sans-serif";
    ctx.fillText(floater.text, floater.x, floater.y);
  });
  ctx.globalAlpha = 1;
}

function drawParticles() {
  state.particles.forEach((particle) => {
    const alpha = clamp(particle.life / particle.maxLife, 0, 1);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size * alpha, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}

function draw() {
  ctx.clearRect(0, 0, world.width, world.height);
  ctx.save();
  if (state.shake > 0) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }
  drawSky();
  drawGround();
  drawDust();
  drawObstacles();
  drawPlayer();
  drawFloaters();
  drawParticles();
  drawJumpPips();
  ctx.restore();
}

function loop(time) {
  const delta = Math.min((time - state.lastTime) / 1000 || 0, 0.033);
  state.lastTime = time;
  update(delta);
  draw();
  requestAnimationFrame(loop);
}

function filesToDataUrls(files, callback) {
  const fileList = Array.from(files).filter((file) => file.type.startsWith("image/"));
  if (!fileList.length) return;

  Promise.all(
    fileList.map(
      (file) =>
        new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.readAsDataURL(file);
        }),
    ),
  ).then(callback);
}

function dataUrlsToImages(sources, callback) {
  Promise.all(
    sources.map(
      (src) =>
        new Promise((resolve) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.src = src;
        }),
    ),
  ).then(callback);
}

function saveCustomObstacleSources() {
  try {
    localStorage.setItem("sombr-stomper-obstacles", JSON.stringify(state.customObstacleSources));
  } catch {
    state.customObstacleSources = state.customObstacleSources.slice(-6);
    localStorage.setItem("sombr-stomper-obstacles", JSON.stringify(state.customObstacleSources));
  }
}

playerUpload.addEventListener("change", (event) => {
  filesToDataUrls(event.target.files, ([src]) => {
    localStorage.setItem("sombr-stomper-player", src);
    loadImage(src, (image) => {
      state.playerImage = image;
    });
    event.target.value = "";
  });
});

obstacleUpload.addEventListener("change", (event) => {
  filesToDataUrls(event.target.files, (sources) => {
    state.customObstacleSources = state.customObstacleSources
      .concat(sources)
      .slice(-maxCustomObstacles);
    saveCustomObstacleSources();
    dataUrlsToImages(state.customObstacleSources, (images) => {
      state.obstacleImages = images;
      updateObstacleCount();
    });
    event.target.value = "";
  });
});

clearObstaclesButton.addEventListener("click", () => {
  state.customObstacleSources = [];
  state.obstacleImages = [];
  localStorage.removeItem("sombr-stomper-obstacles");
  updateObstacleCount();
});

musicUpload.addEventListener("change", (event) => {
  const files = Array.from(event.target.files || []).filter((item) => item.type.startsWith("audio/"));
  if (!files.length) return;
  const uploadedTracks = files.map((file) => ({
    name: file.name,
    blob: file,
  }));
  const existingTracks = state.musicQueue.filter((track) => track.bundled || track.blob);
  setMusicQueue(existingTracks.concat(uploadedTracks), existingTracks.length);
  saveMusicQueue().catch(() => {
    musicStatus.textContent = "Queue loaded for this session";
  });
  event.target.value = "";
});

musicButton.addEventListener("click", () => {
  if (!state.musicLoaded) return;
  if (state.musicPlaying) {
    bgMusic.pause();
    state.musicPlaying = false;
    updateMusicUi();
    return;
  }

  playMusic();
});

nextMusicButton.addEventListener("click", () => {
  playNextTrack();
});

volumeSlider.addEventListener("input", () => {
  bgMusic.volume = Number(volumeSlider.value) / 100;
});

bgMusic.addEventListener("ended", () => {
  playNextTrack(true);
});

startButton.addEventListener("click", startGame);
jumpButton.addEventListener("click", jump);
restartButton.addEventListener("click", startGame);
canvas.addEventListener("pointerdown", jump);

window.addEventListener("keydown", (event) => {
  if (["Space", "ArrowUp", "KeyW"].includes(event.code)) {
    event.preventDefault();
    if (event.repeat) return;
    jump();
  }
  if (event.code === "KeyR") {
    startGame();
  }
});

window.addEventListener("resize", () => {
  resizeCanvas();
  draw();
});

resizeCanvas();
updateMusicUi();
loadSavedMusic();
setMode("ready", "Press Space to stomp.");
requestAnimationFrame(loop);
