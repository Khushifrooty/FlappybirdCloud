(() => {
  "use strict";

  /* =========================================================================
   * 1. Storage Adapter (Local-Only; structured for future cloud integration)
   * ========================================================================= */
  const STORAGE_KEYS = {
    NICKNAME: "flappy_local_nickname",
    BEST_SCORE: "flappy_local_best_score",
    LEADERBOARD: "flappy_local_leaderboard",
    MUTED: "flappy_local_muted",
  };

  const StorageAdapter = {
    getNickname() {
      return localStorage.getItem(STORAGE_KEYS.NICKNAME) || "";
    },

    setNickname(name) {
      const cleaned = String(name || "").trim().toUpperCase().slice(0, 12);
      localStorage.setItem(STORAGE_KEYS.NICKNAME, cleaned);
      return cleaned;
    },

    getBestScore() {
      const raw = Number.parseInt(localStorage.getItem(STORAGE_KEYS.BEST_SCORE) || "0", 10);
      return Number.isFinite(raw) && raw > 0 ? raw : 0;
    },

    setBestScore(score) {
      const safe = Math.max(0, Math.floor(score));
      localStorage.setItem(STORAGE_KEYS.BEST_SCORE, String(safe));
      return safe;
    },

    getMuted() {
      return localStorage.getItem(STORAGE_KEYS.MUTED) === "true";
    },

    setMuted(muted) {
      localStorage.setItem(STORAGE_KEYS.MUTED, muted ? "true" : "false");
    },

    getLeaderboard() {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.LEADERBOARD);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    },

    recordScore(nickname, score, medalId) {
      const entries = this.getLeaderboard();
      entries.push({
        nickname: nickname || "ANON",
        score: Math.floor(score),
        medal: medalId || "none",
        timestamp: Date.now(),
      });
      entries.sort((a, b) => b.score - a.score || a.timestamp - b.timestamp);
      const top = entries.slice(0, 10);
      localStorage.setItem(STORAGE_KEYS.LEADERBOARD, JSON.stringify(top));
      return top;
    },

    clearLeaderboard() {
      localStorage.removeItem(STORAGE_KEYS.LEADERBOARD);
      localStorage.removeItem(STORAGE_KEYS.BEST_SCORE);
    },
  };

  /* =========================================================================
   * 2. Retro Web Audio Sound Engine
   * ========================================================================= */
  class SoundEngine {
    constructor(muted) {
      this.muted = muted;
      this.ctx = null;
    }

    ensureContext() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    setMuted(muted) {
      this.muted = muted;
      StorageAdapter.setMuted(muted);
    }

    playTone({ freqStart, freqEnd, duration, type = "square", gainPeak = 0.12, delay = 0 }) {
      const ctx = this.ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd && freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
      }

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    flap() {
      this.playTone({ freqStart: 320, freqEnd: 560, duration: 0.09, type: "square", gainPeak: 0.1 });
    }

    score() {
      this.playTone({ freqStart: 660, freqEnd: 660, duration: 0.07, type: "square", gainPeak: 0.1 });
      this.playTone({ freqStart: 990, freqEnd: 990, duration: 0.11, type: "square", gainPeak: 0.1, delay: 0.065 });
    }

    milestone() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        this.playTone({ freqStart: freq, duration: 0.1, type: "square", gainPeak: 0.11, delay: idx * 0.07 });
      });
    }

    crash() {
      this.playTone({ freqStart: 240, freqEnd: 55, duration: 0.28, type: "sawtooth", gainPeak: 0.16 });
    }

    click() {
      this.playTone({ freqStart: 480, freqEnd: 360, duration: 0.045, type: "triangle", gainPeak: 0.09 });
    }
  }

  /* =========================================================================
   * 3. Game Constants, Medals & Difficulty Scaling
   * ========================================================================= */
  const CANVAS_W = 400;
  const CANVAS_H = 600;
  const GROUND_H = 84;
  const PLAYABLE_H = CANVAS_H - GROUND_H;

  const GRAVITY = 1350;
  const FLAP_VELOCITY = -415;
  const MAX_FALL_SPEED = 560;
  const PIPE_WIDTH = 62;
  const BIRD_X = 104;
  const BIRD_RADIUS = 14;

  const MILESTONES = [
    { minScore: 50, id: "platinum", label: "PLATINUM", short: "PL" },
    { minScore: 30, id: "gold", label: "GOLD", short: "AU" },
    { minScore: 15, id: "silver", label: "SILVER", short: "AG" },
    { minScore: 5, id: "bronze", label: "BRONZE", short: "BR" },
  ];

  function getMedal(score) {
    for (const m of MILESTONES) {
      if (score >= m.minScore) return m;
    }
    return { minScore: 0, id: "none", label: "NO MEDAL", short: "—" };
  }

  function getNextMilestoneText(score) {
    const ordered = [...MILESTONES].reverse();
    for (const m of ordered) {
      if (score < m.minScore) {
        return `Next: ${m.label} at ${m.minScore} pts`;
      }
    }
    return "Top tier achieved!";
  }

  function getDifficulty(score) {
    // Smoothly ramps up speed & narrows gap without becoming unfair
    const tier = Math.min(score, 60);
    const speed = 155 + tier * 2.1; // 155 -> 281 px/s
    const gap = Math.max(108, 154 - tier * 0.78); // 154 -> 108 px
    const spawnDist = Math.max(198, 232 - tier * 0.55); // Horizontal distance between pipes
    const level = Math.floor(score / 10) + 1;
    return { speed, gap, spawnDist, level };
  }

  /* =========================================================================
   * 4. DOM References
   * ========================================================================= */
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const hudNickname = document.getElementById("hud-nickname");
  const hudBest = document.getElementById("hud-best");
  const changeNickBtn = document.getElementById("change-nick-btn");
  const muteBtn = document.getElementById("mute-btn");
  const muteIcon = document.getElementById("mute-icon");

  const nicknameOverlay = document.getElementById("nickname-overlay");
  const nicknameForm = document.getElementById("nickname-form");
  const nicknameInput = document.getElementById("nickname-input");
  const nicknameError = document.getElementById("nickname-error");

  const startOverlay = document.getElementById("start-overlay");
  const startBtn = document.getElementById("start-btn");

  const gameoverOverlay = document.getElementById("gameover-overlay");
  const restartBtn = document.getElementById("restart-btn");
  const gameoverNickBtn = document.getElementById("gameover-nick-btn");
  const finalScoreEl = document.getElementById("final-score");
  const finalBestEl = document.getElementById("final-best");
  const newBestTag = document.getElementById("new-best-tag");
  const medalBadge = document.getElementById("medal-badge");
  const medalName = document.getElementById("medal-name");
  const nextMilestoneEl = document.getElementById("next-milestone");

  const leaderboardList = document.getElementById("leaderboard-list");
  const clearScoresBtn = document.getElementById("clear-scores-btn");

  /* =========================================================================
   * 5. Game State & Rendering
   * ========================================================================= */
  const sfx = new SoundEngine(StorageAdapter.getMuted());

  const state = {
    mode: "NICKNAME", // 'NICKNAME' | 'READY' | 'PLAYING' | 'GAME_OVER'
    nickname: StorageAdapter.getNickname(),
    bestScore: StorageAdapter.getBestScore(),
    score: 0,
    birdY: PLAYABLE_H * 0.45,
    birdVy: 0,
    wingTimer: 0,
    groundOffset: 0,
    cloudOffset: 0,
    cityOffset: 0,
    pipes: [],
    distanceSinceLastPipe: 0,
    flashAlpha: 0,
    shakeTimer: 0,
    milestoneBanner: "",
    milestoneBannerTimer: 0,
    gameOverTimestamp: 0,
    lastFrameTime: 0,
  };

  function syncMuteUI() {
    muteIcon.textContent = sfx.muted ? "SFX: OFF" : "SFX: ON";
    muteBtn.classList.toggle("muted", sfx.muted);
  }

  function syncHudUI() {
    hudNickname.textContent = state.nickname || "---";
    hudBest.textContent = String(state.bestScore);
  }

  function renderLeaderboard() {
    const entries = StorageAdapter.getLeaderboard();
    leaderboardList.innerHTML = "";

    if (!entries.length) {
      const empty = document.createElement("li");
      empty.className = "leaderboard-empty";
      empty.textContent = "No local runs yet. Set a score!";
      leaderboardList.appendChild(empty);
      return;
    }

    entries.forEach((entry, idx) => {
      const li = document.createElement("li");
      li.className = `leaderboard-item${idx === 0 ? " top-1" : ""}`;

      const rank = document.createElement("span");
      rank.className = "lb-rank";
      rank.textContent = `#${idx + 1}`;

      const name = document.createElement("span");
      name.className = "lb-name";
      name.textContent = entry.nickname;

      const medal = document.createElement("span");
      medal.className = `lb-medal ${entry.medal || "none"}`;
      const medalObj = MILESTONES.find((m) => m.id === entry.medal);
      medal.textContent = medalObj ? medalObj.short : "";

      const score = document.createElement("span");
      score.className = "lb-score";
      score.textContent = String(entry.score);

      li.append(rank, name, medal, score);
      leaderboardList.appendChild(li);
    });
  }

  function showOverlay(mode) {
    nicknameOverlay.classList.toggle("hidden", mode !== "NICKNAME");
    startOverlay.classList.toggle("hidden", mode !== "READY");
    gameoverOverlay.classList.toggle("hidden", mode !== "GAME_OVER");
  }

  function openNicknameScreen() {
    state.mode = "NICKNAME";
    nicknameError.textContent = "";
    nicknameInput.value = state.nickname;
    showOverlay("NICKNAME");
    setTimeout(() => nicknameInput.focus(), 30);
  }

  function resetRoundToReady() {
    state.mode = "READY";
    state.score = 0;
    state.birdY = PLAYABLE_H * 0.44;
    state.birdVy = 0;
    state.pipes = [];
    state.distanceSinceLastPipe = 0;
    state.flashAlpha = 0;
    state.shakeTimer = 0;
    state.milestoneBanner = "";
    state.milestoneBannerTimer = 0;
    showOverlay("READY");
  }

  function startPlaying(withInitialFlap = true) {
    state.mode = "PLAYING";
    state.score = 0;
    state.birdY = PLAYABLE_H * 0.44;
    state.birdVy = withInitialFlap ? FLAP_VELOCITY : 0;
    state.pipes = [];
    state.distanceSinceLastPipe = 120; // Spawn first pipe fairly soon
    state.milestoneBanner = "";
    state.milestoneBannerTimer = 0;
    showOverlay("PLAYING");
    if (withInitialFlap) {
      sfx.flap();
    }
  }

  function flap() {
    if (state.mode === "READY") {
      startPlaying(true);
      return;
    }
    if (state.mode === "PLAYING") {
      state.birdVy = FLAP_VELOCITY;
      sfx.flap();
    }
  }

  function spawnPipe(gapSize) {
    const minTop = 58;
    const maxTop = PLAYABLE_H - gapSize - 58;
    const topHeight = Math.floor(minTop + Math.random() * Math.max(20, maxTop - minTop));
    state.pipes.push({
      x: CANVAS_W + 10,
      topHeight,
      gap: gapSize,
      passed: false,
    });
  }

  function triggerGameOver() {
    if (state.mode === "GAME_OVER") return;
    state.mode = "GAME_OVER";
    state.gameOverTimestamp = performance.now();
    state.flashAlpha = 0.85;
    state.shakeTimer = 0.25;
    sfx.crash();

    const isNewBest = state.score > state.bestScore;
    if (isNewBest) {
      state.bestScore = StorageAdapter.setBestScore(state.score);
      syncHudUI();
    }

    const medal = getMedal(state.score);
    StorageAdapter.recordScore(state.nickname, state.score, medal.id);
    renderLeaderboard();

    finalScoreEl.textContent = String(state.score);
    finalBestEl.textContent = String(state.bestScore);
    newBestTag.classList.toggle("hidden", !isNewBest);

    medalBadge.className = `medal-badge ${medal.id}`;
    medalBadge.textContent = medal.short;
    medalName.textContent = medal.label;
    nextMilestoneEl.textContent = getNextMilestoneText(state.score);

    showOverlay("GAME_OVER");
  }

  function update(dt) {
    state.wingTimer += dt;
    if (state.flashAlpha > 0) {
      state.flashAlpha = Math.max(0, state.flashAlpha - dt * 2.8);
    }
    if (state.shakeTimer > 0) {
      state.shakeTimer = Math.max(0, state.shakeTimer - dt);
    }
    if (state.milestoneBannerTimer > 0) {
      state.milestoneBannerTimer = Math.max(0, state.milestoneBannerTimer - dt);
    }

    const diff = getDifficulty(state.score);

    if (state.mode === "READY" || state.mode === "NICKNAME") {
      // Gentle idle animation
      state.groundOffset = (state.groundOffset + 80 * dt) % 24;
      state.cloudOffset = (state.cloudOffset + 16 * dt) % CANVAS_W;
      state.cityOffset = (state.cityOffset + 28 * dt) % CANVAS_W;
      state.birdY = PLAYABLE_H * 0.44 + Math.sin(state.wingTimer * 4) * 7;
      return;
    }

    if (state.mode !== "PLAYING") {
      return;
    }

    // Parallax scrolling
    state.groundOffset = (state.groundOffset + diff.speed * dt) % 24;
    state.cloudOffset = (state.cloudOffset + diff.speed * 0.14 * dt) % CANVAS_W;
    state.cityOffset = (state.cityOffset + diff.speed * 0.3 * dt) % CANVAS_W;

    // Bird physics
    state.birdVy = Math.min(MAX_FALL_SPEED, state.birdVy + GRAVITY * dt);
    state.birdY += state.birdVy * dt;

    // Ceiling clamp
    if (state.birdY - BIRD_RADIUS < 0) {
      state.birdY = BIRD_RADIUS;
      state.birdVy = 0;
    }

    // Ground collision
    if (state.birdY + BIRD_RADIUS >= PLAYABLE_H) {
      state.birdY = PLAYABLE_H - BIRD_RADIUS;
      triggerGameOver();
      return;
    }

    // Pipes spawn & movement
    state.distanceSinceLastPipe += diff.speed * dt;
    if (state.distanceSinceLastPipe >= diff.spawnDist) {
      state.distanceSinceLastPipe = 0;
      spawnPipe(diff.gap);
    }

    for (let i = state.pipes.length - 1; i >= 0; i--) {
      const pipe = state.pipes[i];
      pipe.x -= diff.speed * dt;

      // Score check
      if (!pipe.passed && pipe.x + PIPE_WIDTH < BIRD_X) {
        pipe.passed = true;
        state.score += 1;

        const milestoneHit = MILESTONES.find((m) => m.minScore === state.score);
        if (milestoneHit) {
          state.milestoneBanner = `${milestoneHit.label} MEDAL UNLOCKED!`;
          state.milestoneBannerTimer = 2.0;
          sfx.milestone();
        } else {
          sfx.score();
        }
      }

      // Collision check (circle-ish hitbox with slight forgiveness)
      const hitRadius = BIRD_RADIUS - 2;
      const inPipeX = BIRD_X + hitRadius > pipe.x && BIRD_X - hitRadius < pipe.x + PIPE_WIDTH;
      if (inPipeX) {
        const hitTop = state.birdY - hitRadius < pipe.topHeight;
        const hitBottom = state.birdY + hitRadius > pipe.topHeight + pipe.gap;
        if (hitTop || hitBottom) {
          triggerGameOver();
          return;
        }
      }

      // Remove off-screen pipes
      if (pipe.x + PIPE_WIDTH < -16) {
        state.pipes.splice(i, 1);
      }
    }
  }

  /* =========================================================================
   * 6. Canvas Pixel-Arcade Renderer
   * ========================================================================= */
  function drawSky() {
    const grad = ctx.createLinearGradient(0, 0, 0, PLAYABLE_H);
    grad.addColorStop(0, "#1c3368");
    grad.addColorStop(0.6, "#3a78b8");
    grad.addColorStop(1, "#7cc8e8");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_W, PLAYABLE_H);

    // Retro pixel stars in upper sky
    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    const stars = [
      [34, 42], [96, 26], [164, 58], [238, 32], [312, 48], [368, 24],
    ];
    stars.forEach(([sx, sy]) => {
      ctx.fillRect(sx, sy, 3, 3);
    });
  }

  function drawClouds() {
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    const drawCloudCluster = (baseX) => {
      const clouds = [
        [30, 96, 56, 18],
        [170, 134, 68, 20],
        [305, 82, 50, 16],
      ];
      clouds.forEach(([cx, cy, w, h]) => {
        const x = cx - baseX;
        ctx.fillRect(x, cy, w, h);
        ctx.fillRect(x + 10, cy - 8, w - 20, 8);
      });
    };
    drawCloudCluster(state.cloudOffset);
    drawCloudCluster(state.cloudOffset - CANVAS_W);
  }

  function drawCityline() {
    const drawBuildings = (offsetX) => {
      const buildings = [
        [0, 68, 36], [40, 96, 42], [86, 54, 30], [120, 112, 48],
        [172, 76, 38], [214, 92, 44], [262, 60, 34], [300, 104, 46],
        [350, 72, 50],
      ];
      buildings.forEach(([bx, bh, bw]) => {
        const x = bx - offsetX;
        const y = PLAYABLE_H - bh;
        ctx.fillStyle = "#2b4d7e";
        ctx.fillRect(x, y, bw, bh);
        ctx.fillStyle = "#4874ab";
        ctx.fillRect(x + 4, y + 8, 6, 8);
        ctx.fillRect(x + 16, y + 8, 6, 8);
        if (bh > 80) {
          ctx.fillRect(x + 4, y + 24, 6, 8);
          ctx.fillRect(x + 16, y + 24, 6, 8);
        }
      });
    };
    drawBuildings(state.cityOffset);
    drawBuildings(state.cityOffset - CANVAS_W);
  }

  function drawPipeSegment(x, y, w, h, capAtBottom) {
    if (h <= 0) return;

    // Main pipe body
    ctx.fillStyle = "#2ea84e";
    ctx.fillRect(x, y, w, h);

    // Highlight & shadow bands for retro 3D look
    ctx.fillStyle = "#62df7d";
    ctx.fillRect(x + 6, y, 8, h);
    ctx.fillStyle = "#1d7534";
    ctx.fillRect(x + w - 12, y, 10, h);

    // Pixel border
    ctx.strokeStyle = "#0e2b15";
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);

    // Pipe lip/cap
    const capH = 22;
    const capX = x - 4;
    const capW = w + 8;
    const capY = capAtBottom ? y + h - capH : y;

    ctx.fillStyle = "#36bf59";
    ctx.fillRect(capX, capY, capW, capH);
    ctx.fillStyle = "#76ef90";
    ctx.fillRect(capX + 6, capY + 2, 10, capH - 4);
    ctx.fillStyle = "#1d7534";
    ctx.fillRect(capX + capW - 12, capY + 2, 10, capH - 4);
    ctx.strokeRect(capX, capY, capW, capH);
  }

  function drawPipes() {
    state.pipes.forEach((pipe) => {
      drawPipeSegment(pipe.x, 0, PIPE_WIDTH, pipe.topHeight, true);
      const bottomY = pipe.topHeight + pipe.gap;
      drawPipeSegment(pipe.x, bottomY, PIPE_WIDTH, PLAYABLE_H - bottomY, false);
    });
  }

  function drawGround() {
    // Dirt base
    ctx.fillStyle = "#c9965b";
    ctx.fillRect(0, PLAYABLE_H, CANVAS_W, GROUND_H);

    // Top grass strip
    ctx.fillStyle = "#56c94f";
    ctx.fillRect(0, PLAYABLE_H, CANVAS_W, 18);

    // Scrolling diagonal pixel stripes
    ctx.fillStyle = "#3b9e36";
    for (let x = -24; x < CANVAS_W + 24; x += 24) {
      const stripeX = Math.floor(x - state.groundOffset);
      ctx.fillRect(stripeX, PLAYABLE_H + 3, 12, 12);
    }

    // Dark ground border
    ctx.fillStyle = "#111b10";
    ctx.fillRect(0, PLAYABLE_H, CANVAS_W, 3);
    ctx.fillStyle = "#8a6035";
    ctx.fillRect(0, PLAYABLE_H + 18, CANVAS_W, 4);
  }

  function drawBird() {
    ctx.save();
    ctx.translate(BIRD_X, state.birdY);

    const tilt =
      state.mode === "PLAYING" || state.mode === "GAME_OVER"
        ? Math.max(-0.48, Math.min(1.15, state.birdVy / 450))
        : 0;
    ctx.rotate(tilt);

    // Body
    ctx.fillStyle = "#ffd447";
    ctx.fillRect(-15, -12, 30, 24);
    ctx.strokeStyle = "#1a1300";
    ctx.lineWidth = 3;
    ctx.strokeRect(-15, -12, 30, 24);

    // Belly highlight
    ctx.fillStyle = "#fff199";
    ctx.fillRect(-10, -8, 16, 6);

    // Wing (animated flap)
    const wingUp = Math.floor(state.wingTimer * 10) % 2 === 0;
    ctx.fillStyle = "#f49d2a";
    const wingY = wingUp ? -4 : 2;
    ctx.fillRect(-12, wingY, 14, 9);
    ctx.strokeRect(-12, wingY, 14, 9);

    // Eye
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(4, -9, 9, 9);
    ctx.fillStyle = "#111111";
    ctx.fillRect(9, -6, 4, 4);

    // Beak
    ctx.fillStyle = "#ff5b2e";
    ctx.fillRect(12, -1, 10, 8);
    ctx.strokeRect(12, -1, 10, 8);

    ctx.restore();
  }

  function drawInGameHUD() {
    if (state.mode !== "PLAYING") return;

    const diff = getDifficulty(state.score);

    // Score display
    ctx.font = "900 40px 'Courier New', monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = "#000000";
    ctx.fillText(String(state.score), CANVAS_W / 2 + 3, 56 + 3);
    ctx.fillStyle = "#ffd447";
    ctx.fillText(String(state.score), CANVAS_W / 2, 56);

    // Speed level pill
    ctx.font = "700 12px 'Courier New', monospace";
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(17, 19, 31, 0.7)";
    ctx.fillRect(10, 10, 74, 22);
    ctx.fillStyle = "#5ce1e6";
    ctx.fillText(`LVL ${diff.level}`, 18, 25);

    // Milestone toast banner
    if (state.milestoneBannerTimer > 0 && state.milestoneBanner) {
      ctx.font = "900 15px 'Courier New', monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(17, 19, 31, 0.85)";
      ctx.fillRect(40, 74, CANVAS_W - 80, 28);
      ctx.strokeStyle = "#ffd447";
      ctx.lineWidth = 2;
      ctx.strokeRect(40, 74, CANVAS_W - 80, 28);
      ctx.fillStyle = "#ffd447";
      ctx.fillText(state.milestoneBanner, CANVAS_W / 2, 93);
    }
  }

  function render() {
    ctx.save();
    if (state.shakeTimer > 0) {
      const mag = 6 * (state.shakeTimer / 0.25);
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    drawSky();
    drawClouds();
    drawCityline();
    drawPipes();
    drawGround();
    drawBird();
    drawInGameHUD();

    if (state.flashAlpha > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${state.flashAlpha})`;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }

    ctx.restore();
  }

  function gameLoop(timestamp) {
    if (!state.lastFrameTime) state.lastFrameTime = timestamp;
    const rawDt = (timestamp - state.lastFrameTime) / 1000;
    state.lastFrameTime = timestamp;

    // Clamp dt to avoid huge physics jumps when switching tabs
    const dt = Math.min(rawDt, 0.05);

    update(dt);
    render();
    requestAnimationFrame(gameLoop);
  }

  /* =========================================================================
   * 7. Event Listeners & Controls
   * ========================================================================= */
  nicknameForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const cleaned = StorageAdapter.setNickname(nicknameInput.value);
    if (!cleaned) {
      nicknameError.textContent = "Please enter a callsign (1-12 chars).";
      nicknameInput.focus();
      return;
    }
    state.nickname = cleaned;
    syncHudUI();
    sfx.click();
    resetRoundToReady();
  });

  changeNickBtn.addEventListener("click", () => {
    sfx.click();
    openNicknameScreen();
  });

  gameoverNickBtn.addEventListener("click", () => {
    sfx.click();
    openNicknameScreen();
  });

  startBtn.addEventListener("click", () => {
    sfx.click();
    startPlaying(true);
  });

  restartBtn.addEventListener("click", () => {
    sfx.click();
    resetRoundToReady();
  });

  muteBtn.addEventListener("click", () => {
    sfx.setMuted(!sfx.muted);
    syncMuteUI();
    if (!sfx.muted) sfx.click();
  });

  clearScoresBtn.addEventListener("click", () => {
    sfx.click();
    StorageAdapter.clearLeaderboard();
    state.bestScore = 0;
    syncHudUI();
    renderLeaderboard();
  });

  // Pointer (mouse + touch) on canvas
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    flap();
  });

  // Keyboard controls
  window.addEventListener("keydown", (e) => {
    const activeTag = document.activeElement ? document.activeElement.tagName : "";
    if (activeTag === "INPUT" || activeTag === "TEXTAREA") {
      return;
    }

    if (e.code === "KeyM") {
      e.preventDefault();
      sfx.setMuted(!sfx.muted);
      syncMuteUI();
      if (!sfx.muted) sfx.click();
      return;
    }

    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
      e.preventDefault();
      if (e.repeat) return;

      if (state.mode === "GAME_OVER") {
        // Brief cooldown so a flap right at death doesn't instantly dismiss Game Over
        if (performance.now() - state.gameOverTimestamp > 450) {
          sfx.click();
          resetRoundToReady();
        }
        return;
      }

      flap();
    }
  });

  /* =========================================================================
   * 8. Bootstrap
   * ========================================================================= */
  syncMuteUI();
  syncHudUI();
  renderLeaderboard();

  if (state.nickname) {
    resetRoundToReady();
  } else {
    openNicknameScreen();
  }

  requestAnimationFrame(gameLoop);
})();
