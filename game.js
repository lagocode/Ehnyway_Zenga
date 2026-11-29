(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const dropButton = document.getElementById("drop-button");
  const scoreEl = document.getElementById("score");
  const bestScoreEl = document.getElementById("best-score");
  const bestLabelEl = document.getElementById("best-label");
  const normalBestEl = document.getElementById("normal-best");
  const hardBestEl = document.getElementById("hard-best");
  const modeCaption = document.getElementById("mode-caption");
  const gameMessage = document.getElementById("game-message");
  const modeButtons = [...document.querySelectorAll("[data-mode]")];
  const modeNoteIcon = document.getElementById("mode-note-icon");
  const modeNoteTitle = document.getElementById("mode-note-title");
  const modeNoteCopy = document.getElementById("mode-note-copy");
  const resultCard = document.getElementById("result-card");
  const resultKicker = document.getElementById("result-kicker");
  const resultTitle = document.getElementById("result-title");
  const resultCopy = document.getElementById("result-copy");
  const finalScoreEl = document.getElementById("final-score");
  const shareButton = document.getElementById("share-button");
  const restartButton = document.getElementById("restart-button");
  const shareNote = document.getElementById("share-note");

  if (!window.Matter) {
    gameMessage.textContent = "물리 엔진을 불러오지 못했어요. 인터넷 연결 후 새로고침해 주세요.";
    dropButton.disabled = true;
    return;
  }

  const { Engine, Bodies, Body, Composite } = window.Matter;
  const W = 720;
  const H = 700;
  const LEFT = 210;
  const RIGHT = 510;
  const CENTER = (LEFT + RIGHT) / 2;
  const FLOOR = 625;
  const WALL_TOP = -1080;
  const WALL = 20;
  const STORAGE_KEY = "stack-lab-best-v1";
  const NORMAL_COLORS = [
    "#ff8f9a", "#ffb36e", "#ffd36f", "#84d5b6", "#78c8ec", "#9e9af0", "#d49be8", "#f29bc3"
  ];
  const HARD_OBJECTS = [
    { icon: "🦆", name: "고무 오리", w: 116, h: 78, color: "#f5d66f", shape: "duck" },
    { icon: "🍌", name: "바나나", w: 142, h: 48, color: "#f8d77d", shape: "banana" },
    { icon: "🧦", name: "짝짝이 양말", w: 115, h: 70, color: "#c5b9ef", shape: "sock" },
    { icon: "🧀", name: "구멍 난 치즈", w: 105, h: 82, color: "#ffd17b", shape: "cheese" },
    { icon: "🪴", name: "작은 화분", w: 105, h: 104, color: "#a5d2b2", shape: "plant" },
    { icon: "🍞", name: "식빵 한 장", w: 105, h: 90, color: "#e7b17d", shape: "toast" },
    { icon: "🛸", name: "미확인 비행물체", w: 135, h: 66, color: "#a6cfe7", shape: "ufo" },
    { icon: "🐙", name: "문어 인형", w: 112, h: 92, color: "#e9a6b8", shape: "octopus" },
    { icon: "🥒", name: "오이", w: 145, h: 48, color: "#a8d18f", shape: "cucumber" },
    { icon: "🪿", name: "수상한 거위", w: 115, h: 91, color: "#dedbd4", shape: "goose" },
    { icon: "🧸", name: "곰 인형", w: 103, h: 98, color: "#d5a982", shape: "bear" },
    { icon: "🪑", name: "미니 의자", w: 122, h: 95, color: "#d7a5a0", shape: "chair" }
  ];

  let engine;
  let mode = "normal";
  let state = "playing";
  let score = 0;
  let cameraY = 0;
  let bestTopY = FLOOR;
  let previewX = CENTER;
  let currentPiece = null;
  let currentDrop = null;
  let nextSpawnAt = 0;
  let allDropped = [];
  let finalSnapshot = null;
  let sharedSnapshot = null;
  let pointerDown = false;
  let pointerId = null;
  let lastFrame = 0;
  let records = loadRecords();

  function loadRecords() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return {
        normal: Number.isFinite(parsed.normal) ? parsed.normal : 0,
        hard: Number.isFinite(parsed.hard) ? parsed.hard : 0
      };
    } catch {
      return { normal: 0, hard: 0 };
    }
  }

  function saveRecords() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(records)); } catch { /* 저장 공간이 막혀 있어도 게임은 계속됩니다. */ }
  }

  function updateRecordUI() {
    normalBestEl.textContent = String(records.normal);
    hardBestEl.textContent = String(records.hard);
    bestScoreEl.textContent = String(records[mode]);
    bestLabelEl.textContent = mode === "normal" ? "보통 최고 기록" : "하드 최고 기록";
  }

  function updateModeUI() {
    modeButtons.forEach((button) => {
      const active = button.dataset.mode === mode;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    if (mode === "normal") {
      modeCaption.textContent = "PASTEL BLOCKS";
      modeNoteIcon.textContent = "🌈";
      modeNoteTitle.textContent = "무지개 블록 모드";
      modeNoteCopy.textContent = "말랑한 파스텔 블록을 차곡차곡 쌓아보세요.";
    } else {
      modeCaption.textContent = "ODD OBJECTS";
      modeNoteIcon.textContent = "🦆";
      modeNoteTitle.textContent = "이상한 물건 모드";
      modeNoteCopy.textContent = "오리, 바나나, 화분… 뭐든 균형을 잡아야 해요.";
    }
    updateRecordUI();
  }

  function newEngine() {
    engine = Engine.create({ enableSleeping: true, positionIterations: 8, velocityIterations: 6 });
    engine.gravity.y = 1.08;
    engine.gravity.scale = 0.001;

    const wallHeight = FLOOR - WALL_TOP;
    const options = { isStatic: true, friction: 0.9, restitution: 0.02 };
    const leftWall = Bodies.rectangle(LEFT - WALL / 2, (FLOOR + WALL_TOP) / 2, WALL, wallHeight, options);
    const rightWall = Bodies.rectangle(RIGHT + WALL / 2, (FLOOR + WALL_TOP) / 2, WALL, wallHeight, options);
    const floor = Bodies.rectangle(CENTER, FLOOR + WALL / 2, RIGHT - LEFT + WALL * 2, WALL, options);
    Composite.add(engine.world, [leftWall, rightWall, floor]);
  }

  function randomItem() {
    if (mode === "normal") {
      const h = randomBetween(29, 49);
      return {
        type: "block",
        name: "파스텔 블록",
        w: randomBetween(112, 184),
        h,
        color: NORMAL_COLORS[Math.floor(Math.random() * NORMAL_COLORS.length)],
        icon: "",
        shape: "block"
      };
    }
    const choice = HARD_OBJECTS[Math.floor(Math.random() * HARD_OBJECTS.length)];
    return { ...choice, w: choice.w * randomBetween(0.88, 1.08), h: choice.h * randomBetween(0.9, 1.08), type: "odd" };
  }

  function randomBetween(min, max) { return min + Math.random() * (max - min); }

  function clampPreviewX(x) {
    if (!currentPiece) return CENTER;
    const half = currentPiece.w / 2;
    return Math.max(LEFT + half + 8, Math.min(RIGHT - half - 8, x));
  }

  function spawnPreview() {
    if (state !== "playing") return;
    currentPiece = randomItem();
    previewX = clampPreviewX(CENTER);
    currentDrop = null;
    nextSpawnAt = 0;
    dropButton.disabled = false;
    gameMessage.textContent = mode === "normal" ? "다음 블록이 준비됐어요. 어디에 놓을까요?" : `${currentPiece.name} 등장! 무사히 쌓아보세요.`;
  }

  function createBody(piece, x, y) {
    const isRound = ["ufo", "octopus", "bear"].includes(piece.shape);
    const options = {
      friction: mode === "hard" ? 0.88 : 0.82,
      frictionStatic: 0.95,
      restitution: mode === "hard" ? 0.035 : 0.025,
      frictionAir: 0.006,
      density: mode === "hard" ? 0.0018 : 0.00125,
      chamfer: { radius: Math.min(10, piece.h * 0.18) }
    };
    const body = isRound
      ? Bodies.circle(x, y, Math.min(piece.w, piece.h) * 0.43, options)
      : Bodies.rectangle(x, y, piece.w, piece.h, options);
    body.gameMeta = { ...piece };
    body.stillFrames = 0;
    return body;
  }

  function dropPiece() {
    if (state !== "playing" || !currentPiece || currentDrop) return;
    const body = createBody(currentPiece, previewX, cameraY + 118);
    Composite.add(engine.world, body);
    allDropped.push(body);
    currentDrop = body;
    score += 1;
    scoreEl.textContent = String(score);
    currentPiece = null;
    dropButton.disabled = true;
    gameMessage.textContent = "착지하는 중… 다음 블록을 준비하고 있어요.";
  }

  function bodyHasLeftContainer(body) {
    const outsideSide = body.bounds.max.x < LEFT - 18 || body.bounds.min.x > RIGHT + 18;
    const aboveRim = body.bounds.max.y < WALL_TOP + 170;
    const belowFloor = body.bounds.min.y > FLOOR + 190;
    const escapedAtTop = outsideSide && body.position.y < WALL_TOP + 250;
    return escapedAtTop || belowFloor || (outsideSide && body.position.y < WALL_TOP + 430 && aboveRim);
  }

  function updatePhysics(delta, now) {
    Engine.update(engine, delta);

    let topY = FLOOR;
    for (const body of allDropped) {
      if (!body || !body.position) continue;
      topY = Math.min(topY, body.bounds.min.y);
      if (bodyHasLeftContainer(body)) {
        finishGame();
        return;
      }
    }

    if (topY < bestTopY) bestTopY = topY;
    const towerHasGrown = bestTopY < FLOOR - 260;
    const towerCollapsed = score >= 4 && towerHasGrown && topY > bestTopY + 190;
    if (towerCollapsed) {
      cameraY = Math.max(cameraY, topY - 330);
      finishGame();
      return;
    }

    if (topY < cameraY + 205) cameraY = Math.min(cameraY, topY - 205);

    if (currentDrop && state === "playing") {
      const nearlyStill = currentDrop.isSleeping || (currentDrop.speed < 0.34 && currentDrop.angularSpeed < 0.025);
      currentDrop.stillFrames = nearlyStill ? currentDrop.stillFrames + 1 : 0;
      if (currentDrop.stillFrames > 22 && nextSpawnAt === 0) nextSpawnAt = now + 260;
    }

    if (nextSpawnAt && now >= nextSpawnAt && state === "playing") spawnPreview();
  }

  function finishGame() {
    if (state !== "playing") return;
    state = "over";
    dropButton.disabled = true;
    if (allDropped.length) {
      const visibleTop = Math.min(...allDropped.map((body) => body.bounds.min.y));
      cameraY = Math.max(cameraY, visibleTop - 330);
    }
    const previousBest = records[mode];
    records[mode] = Math.max(previousBest, score);
    saveRecords();
    updateRecordUI();
    finalSnapshot = makeSnapshot();
    resultKicker.textContent = mode === "normal" ? "THE PASTEL TOWER FELL" : "THE ODD TOWER FELL";
    resultTitle.textContent = score >= 15 ? "이 정도면 건축가!" : "와르르!";
    resultCopy.textContent = score > previousBest ? "새로운 최고 기록을 세웠어요." : "이번 탑은 여기까지! 다음엔 더 높이.";
    finalScoreEl.textContent = String(score);
    resultCard.hidden = false;
    restartButton.textContent = "다시 쌓기";
    shareNote.textContent = "공유 링크를 열면 이 탑의 마지막 모습을 볼 수 있어요.";
    gameMessage.textContent = "탑이 무너졌어요. 마지막 모습을 저장해뒀어요!";
  }

  function makeSnapshot() {
    return {
      v: 1,
      mode,
      score,
      cam: cameraY,
      pieces: allDropped.map((body) => ({
        x: round(body.position.x),
        y: round(body.position.y),
        a: round(body.angle),
        w: round(body.gameMeta.w),
        h: round(body.gameMeta.h),
        color: body.gameMeta.color,
        icon: body.gameMeta.icon,
        name: body.gameMeta.name,
        shape: body.gameMeta.shape,
        type: body.gameMeta.type
      }))
    };
  }

  function round(value) { return Math.round(value * 10) / 10; }

  function drawBackground() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#f4f2ed";
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    for (let i = 0; i < 36; i++) {
      const x = (i * 137 + 29) % W;
      const y = (i * 83 + 47) % H;
      ctx.beginPath();
      ctx.fillStyle = i % 3 === 0 ? "rgba(173, 163, 226, .17)" : "rgba(188, 180, 163, .2)";
      ctx.arc(x, y, i % 4 === 0 ? 2.1 : 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawContainer(cam = cameraY) {
    const top = WALL_TOP - cam;
    const bottom = FLOOR - cam;
    ctx.save();
    ctx.lineWidth = WALL;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#282831";
    ctx.beginPath();
    ctx.moveTo(LEFT, Math.max(-30, top));
    ctx.lineTo(LEFT, bottom);
    ctx.lineTo(RIGHT, bottom);
    ctx.lineTo(RIGHT, Math.max(-30, top));
    ctx.stroke();
    ctx.restore();

    // 바닥 아래에 짧은 그림자를 둬서 통의 두께를 표현합니다.
    if (bottom > -10 && bottom < H + 20) {
      ctx.fillStyle = "rgba(40, 40, 49, .08)";
      ctx.fillRect(LEFT + 8, bottom + 11, RIGHT - LEFT - 16, 7);
    }
  }

  function roundedRectPath(x, y, w, h, radius) {
    const r = Math.max(0, Math.min(radius, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawPiece(x, y, angle, piece, ghost = false) {
    if (!piece) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle || 0);
    ctx.globalAlpha = ghost ? 0.72 : 1;

    if (piece.type === "block") {
      ctx.shadowColor = "rgba(44, 39, 55, .15)";
      ctx.shadowBlur = ghost ? 0 : 10;
      ctx.shadowOffsetY = ghost ? 0 : 4;
      roundedRectPath(-piece.w / 2, -piece.h / 2, piece.w, piece.h, Math.min(13, piece.h / 2));
      ctx.fillStyle = piece.color;
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(58, 47, 66, .16)";
      ctx.stroke();
      roundedRectPath(-piece.w / 2 + 8, -piece.h / 2 + 5, piece.w - 16, Math.max(4, piece.h * .22), 5);
      ctx.fillStyle = "rgba(255,255,255,.23)";
      ctx.fill();
    } else {
      drawOddShape(piece, ghost);
    }
    ctx.restore();
  }


  function drawOddShape(piece, ghost) {
    // 하드 모드 물건은 각각 다른 실루엣으로 그립니다. 충돌체는 안정적인 근사 도형을 사용합니다.
    const sx = piece.w / 130;
    const sy = piece.h / 90;
    ctx.save();
    ctx.scale(sx, sy);
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(56, 48, 58, .24)";
    ctx.fillStyle = piece.color;
    ctx.shadowColor = "rgba(44, 39, 55, .17)";
    ctx.shadowBlur = ghost ? 0 : 9;
    ctx.shadowOffsetY = ghost ? 0 : 4;

    const fill = () => { ctx.fill(); ctx.shadowColor = "transparent"; ctx.stroke(); };
    switch (piece.shape) {
      case "duck":
        ctx.beginPath(); ctx.ellipse(-9, 12, 38, 24, -.12, 0, Math.PI * 2); fill();
        ctx.beginPath(); ctx.ellipse(25, -15, 18, 19, .12, 0, Math.PI * 2); ctx.fillStyle = piece.color; ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(-8, 8, 19, 12, -.25, 0, Math.PI * 2); ctx.fillStyle = "rgba(255,255,255,.28)"; ctx.fill();
        ctx.beginPath(); ctx.moveTo(39, -13); ctx.lineTo(57, -8); ctx.lineTo(40, -2); ctx.closePath(); ctx.fillStyle = "#ef9a55"; ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(30, -20, 3, 0, Math.PI * 2); ctx.fillStyle = "#302d35"; ctx.fill();
        break;
      case "banana":
        ctx.beginPath(); ctx.moveTo(-57, 16); ctx.bezierCurveTo(-39, -34, 15, -52, 57, -8); ctx.bezierCurveTo(26, 34, -22, 45, -57, 16); ctx.closePath(); ctx.fillStyle = piece.color; fill();
        ctx.beginPath(); ctx.moveTo(-48, 10); ctx.bezierCurveTo(-16, 26, 22, 19, 48, -4); ctx.strokeStyle = "rgba(164, 119, 44, .38)"; ctx.lineWidth = 3; ctx.stroke();
        ctx.beginPath(); ctx.arc(-56, 16, 4, 0, Math.PI * 2); ctx.fillStyle = "#98754a"; ctx.fill();
        ctx.beginPath(); ctx.arc(57, -8, 4, 0, Math.PI * 2); ctx.fill();
        break;
      case "sock":
        ctx.beginPath(); ctx.moveTo(-24, -38); ctx.lineTo(13, -38); ctx.lineTo(13, 8); ctx.quadraticCurveTo(14, 19, 30, 20); ctx.lineTo(49, 22); ctx.quadraticCurveTo(58, 24, 56, 35); ctx.quadraticCurveTo(54, 43, 43, 43); ctx.lineTo(-9, 40); ctx.quadraticCurveTo(-29, 38, -29, 20); ctx.lineTo(-24, -38); ctx.closePath(); ctx.fillStyle = piece.color; fill();
        ctx.beginPath(); ctx.moveTo(-24, -26); ctx.lineTo(13, -26); ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 6; ctx.stroke();
        break;
      case "cheese":
        ctx.beginPath(); ctx.moveTo(-50, 34); ctx.lineTo(-35, -31); ctx.quadraticCurveTo(-31, -39, -21, -33); ctx.lineTo(48, 22); ctx.quadraticCurveTo(55, 32, 42, 35); ctx.closePath(); ctx.fillStyle = piece.color; fill();
        [[-18,-12,7],[17,12,9],[-9,19,5],[19,-7,4]].forEach(([x,y,r]) => { ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle="rgba(190,135,56,.23)"; ctx.fill(); });
        break;
      case "plant":
        ctx.beginPath(); ctx.moveTo(-27, 5); ctx.lineTo(27, 5); ctx.lineTo(20, 39); ctx.lineTo(-20, 39); ctx.closePath(); ctx.fillStyle = "#d88f74"; fill();
        ctx.strokeStyle = "#6aa67d"; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, -31); ctx.moveTo(-1, -5); ctx.quadraticCurveTo(-35, -42, -39, -19); ctx.moveTo(1, -16); ctx.quadraticCurveTo(31, -51, 39, -27); ctx.stroke();
        [[-39,-19], [39,-27], [0,-34]].forEach(([x,y],i)=>{ ctx.beginPath(); ctx.ellipse(x,y, i===2?10:12, i===2?17:9, i===0?-.6:.6,0,Math.PI*2); ctx.fillStyle=i===0?"#80bd88":"#91cb91"; ctx.fill(); ctx.strokeStyle="rgba(56,48,58,.15)"; ctx.lineWidth=1.5; ctx.stroke(); });
        break;
      case "toast":
        ctx.beginPath(); ctx.moveTo(-42, 39); ctx.lineTo(-42, -8); ctx.quadraticCurveTo(-46, -42, -19, -41); ctx.quadraticCurveTo(-1, -54, 17, -41); ctx.quadraticCurveTo(47, -43, 43, -8); ctx.lineTo(43, 39); ctx.closePath(); ctx.fillStyle = "#b98056"; fill();
        ctx.beginPath(); ctx.moveTo(-33, 31); ctx.lineTo(-33, -7); ctx.quadraticCurveTo(-35, -31, -16, -31); ctx.quadraticCurveTo(0, -43, 16, -31); ctx.quadraticCurveTo(34, -32, 34, -7); ctx.lineTo(34, 31); ctx.closePath(); ctx.fillStyle = piece.color; ctx.fill();
        break;
      case "ufo":
        ctx.beginPath(); ctx.ellipse(0, 11, 57, 19, 0, 0, Math.PI * 2); ctx.fillStyle = piece.color; fill();
        ctx.beginPath(); ctx.moveTo(-28, 5); ctx.quadraticCurveTo(-24, -37, 0, -38); ctx.quadraticCurveTo(26, -37, 29, 5); ctx.closePath(); ctx.fillStyle = "rgba(255,255,255,.68)"; ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(0, 10, 31, 7, 0, 0, Math.PI); ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = 3; ctx.stroke();
        break;
      case "octopus":
        ctx.strokeStyle = piece.color; ctx.lineWidth = 11;
        for (let i=-2;i<=2;i++) { ctx.beginPath(); ctx.moveTo(i*12, 14); ctx.bezierCurveTo(i*16, 31, i*20-8, 34, i*17-10, 42); ctx.stroke(); }
        ctx.beginPath(); ctx.arc(0, -7, 32, 0, Math.PI*2); ctx.fillStyle = piece.color; fill();
        ctx.beginPath(); ctx.arc(-10, -10, 3, 0, Math.PI*2); ctx.arc(10, -10, 3, 0, Math.PI*2); ctx.fillStyle = "#37313d"; ctx.fill();
        ctx.beginPath(); ctx.arc(0, 2, 7, .15, Math.PI-.15); ctx.strokeStyle = "#9b596e"; ctx.lineWidth = 2.5; ctx.stroke();
        break;
      case "cucumber":
        ctx.beginPath(); ctx.moveTo(-59, 1); ctx.quadraticCurveTo(-58, -21, -36, -22); ctx.lineTo(42, -17); ctx.quadraticCurveTo(61, -14, 59, 5); ctx.quadraticCurveTo(57, 23, 39, 22); ctx.lineTo(-42, 18); ctx.quadraticCurveTo(-61, 17, -59, 1); ctx.closePath(); ctx.fillStyle = piece.color; fill();
        for (let i=-4;i<=4;i++) { ctx.beginPath(); ctx.arc(i*11, (i%2)*8, 2.2, 0, Math.PI*2); ctx.fillStyle="rgba(58,125,69,.35)"; ctx.fill(); }
        break;
      case "goose":
        ctx.beginPath(); ctx.ellipse(-9, 17, 34, 22, -.2, 0, Math.PI*2); ctx.fillStyle = piece.color; fill();
        ctx.strokeStyle = piece.color; ctx.lineWidth = 15; ctx.beginPath(); ctx.moveTo(9, 6); ctx.quadraticCurveTo(24, -4, 19, -25); ctx.stroke();
        ctx.beginPath(); ctx.arc(16, -29, 13, 0, Math.PI*2); ctx.fillStyle = piece.color; ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(27,-29); ctx.lineTo(45,-24); ctx.lineTo(28,-20); ctx.closePath(); ctx.fillStyle="#e69a55"; ctx.fill();
        ctx.beginPath(); ctx.arc(20,-33,2.5,0,Math.PI*2); ctx.fillStyle="#302d35"; ctx.fill();
        break;
      case "bear":
        ctx.beginPath(); ctx.arc(-22,-26,15,0,Math.PI*2); ctx.arc(22,-26,15,0,Math.PI*2); ctx.fillStyle=piece.color; fill();
        ctx.beginPath(); ctx.ellipse(0, 9, 43, 39, 0, 0, Math.PI*2); ctx.fillStyle=piece.color; ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(0, 19, 17, 13, 0, 0, Math.PI*2); ctx.fillStyle="#f4d7c0"; ctx.fill();
        ctx.beginPath(); ctx.arc(-14,2,3,0,Math.PI*2); ctx.arc(14,2,3,0,Math.PI*2); ctx.fillStyle="#342e36"; ctx.fill();
        ctx.beginPath(); ctx.arc(0,15,4,0,Math.PI*2); ctx.fill();
        break;
      case "chair":
        ctx.fillStyle = piece.color;
        roundedRectPath(-39, -39, 78, 34, 7); fill();
        ctx.shadowColor="transparent"; ctx.fillStyle="#aa7774";
        ctx.save(); ctx.rotate(-.08); ctx.fillRect(-37,-40,12,52); ctx.fillRect(25,-40,12,52); ctx.restore();
        ctx.fillStyle=piece.color; ctx.fillRect(-31, -3, 9, 42); ctx.fillRect(22, -3, 9, 42);
        ctx.strokeStyle="rgba(56,48,58,.2)"; ctx.lineWidth=2;
        ctx.beginPath(); ctx.moveTo(-31,35); ctx.lineTo(-31,44); ctx.moveTo(31,35); ctx.lineTo(31,44); ctx.stroke();
        break;
      default:
        roundedRectPath(-45, -30, 90, 60, 14); ctx.fillStyle = piece.color; fill();
        ctx.font = "48px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(piece.icon || "❔", 0, 0);
    }
    ctx.restore();
  }

  function drawPreview() {
    if (!currentPiece || state !== "playing") return;
    const y = cameraY + 118;
    ctx.save();
    ctx.setLineDash([5, 7]);
    ctx.strokeStyle = "rgba(116, 108, 147, .28)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(previewX, y + currentPiece.h / 2 + 8);
    ctx.lineTo(previewX, H - 55);
    ctx.stroke();
    ctx.restore();
    drawPiece(previewX, y, 0, currentPiece, true);
  }

  function drawLive() {
    drawBackground();
    drawContainer();
    for (const body of allDropped) {
      const meta = body.gameMeta;
      if (!meta) continue;
      drawPiece(body.position.x, body.position.y - cameraY, body.angle, meta, false);
    }
    drawPreview();
  }

  function drawShared() {
    drawBackground();
    drawContainer(sharedSnapshot.cam || 0);
    for (const piece of sharedSnapshot.pieces || []) {
      drawPiece(piece.x, piece.y - (sharedSnapshot.cam || 0), piece.a || 0, piece, false);
    }
  }

  function draw() {
    if (state === "shared" && sharedSnapshot) drawShared();
    else drawLive();
  }

  function animationFrame(now) {
    const delta = lastFrame ? Math.min(34, now - lastFrame) : 16.667;
    lastFrame = now;
    if (state === "playing") updatePhysics(delta, now);
    draw();
    requestAnimationFrame(animationFrame);
  }

  function pointerToWorldX(event) {
    const rect = canvas.getBoundingClientRect();
    return (event.clientX - rect.left) * (W / rect.width);
  }

  canvas.addEventListener("pointermove", (event) => {
    if (state !== "playing" || !currentPiece) return;
    if (event.pointerType === "mouse" || pointerDown) previewX = clampPreviewX(pointerToWorldX(event));
  });

  canvas.addEventListener("pointerdown", (event) => {
    if (state !== "playing" || !currentPiece) return;
    pointerDown = true;
    pointerId = event.pointerId;
    previewX = clampPreviewX(pointerToWorldX(event));
    try { canvas.setPointerCapture(event.pointerId); } catch { /* 일부 브라우저에서는 캡처를 지원하지 않습니다. */ }
  });

  function endPointer(event) {
    if (pointerId !== null && event.pointerId !== pointerId) return;
    pointerDown = false;
    pointerId = null;
  }
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);
  dropButton.addEventListener("click", dropPiece);

  window.addEventListener("keydown", (event) => {
    if (state !== "playing" || !currentPiece) return;
    if (event.code === "Space") {
      event.preventDefault();
      dropPiece();
    } else if (event.code === "ArrowLeft") {
      previewX = clampPreviewX(previewX - 18);
    } else if (event.code === "ArrowRight") {
      previewX = clampPreviewX(previewX + 18);
    }
  });

  function encodeSnapshot(snapshot) {
    const bytes = new TextEncoder().encode(JSON.stringify(snapshot));
    let binary = "";
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
  }

  function decodeSnapshot(value) {
    const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
    const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (parsed.v !== 1 || !["normal", "hard"].includes(parsed.mode) || !Array.isArray(parsed.pieces)) return null;
    if (parsed.pieces.length > 300) return null;
    return parsed;
  }

  async function shareResult() {
    const snapshot = state === "shared" ? sharedSnapshot : finalSnapshot;
    if (!snapshot) return;
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    url.searchParams.set("share", encodeSnapshot(snapshot));
    const shareUrl = url.toString();
    const shareData = {
      title: "STACK LAB — 내가 쌓은 탑",
      text: `내 탑 기록은 ${snapshot.score}개! 너도 쌓아볼래?`,
      url: shareUrl
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
        shareNote.textContent = "공유 창을 열었어요.";
      } else if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareUrl);
        shareNote.textContent = "공유 링크를 복사했어요. 친구에게 보내보세요!";
      } else {
        window.prompt("이 링크를 복사해서 공유하세요.", shareUrl);
        shareNote.textContent = "링크를 복사해 친구에게 보내보세요.";
      }
    } catch (error) {
      if (error && error.name === "AbortError") return;
      try {
        window.prompt("공유 링크를 복사하세요.", shareUrl);
        shareNote.textContent = "링크를 복사해 친구에게 보내보세요.";
      } catch {
        shareNote.textContent = "공유 링크를 만들지 못했어요.";
      }
    }
  }

  function startNewGame(nextMode = mode) {
    mode = nextMode;
    state = "playing";
    score = 0;
    cameraY = 0;
    bestTopY = FLOOR;
    previewX = CENTER;
    currentPiece = null;
    currentDrop = null;
    nextSpawnAt = 0;
    allDropped = [];
    finalSnapshot = null;
    sharedSnapshot = null;
    resultCard.hidden = true;
    dropButton.disabled = false;
    scoreEl.textContent = "0";
    gameMessage.textContent = "다음 블록이 준비됐어요. 어디에 놓을까요?";
    const url = new URL(window.location.href);
    if (url.searchParams.has("share")) {
      url.searchParams.delete("share");
      history.replaceState({}, "", url.toString());
    }
    newEngine();
    updateModeUI();
    spawnPreview();
  }

  function loadSharedGame(snapshot) {
    sharedSnapshot = snapshot;
    mode = snapshot.mode;
    state = "shared";
    score = Number(snapshot.score) || snapshot.pieces.length;
    scoreEl.textContent = String(score);
    currentPiece = null;
    currentDrop = null;
    allDropped = [];
    newEngine();
    updateModeUI();
    dropButton.disabled = true;
    dropButton.textContent = "공유된 탑 보기";
    gameMessage.textContent = "친구가 쌓은 탑이에요. 아래 버튼으로 나도 도전해 보세요.";
    resultCard.hidden = false;
    resultKicker.textContent = "A SHARED TOWER";
    resultTitle.textContent = "이 탑을 보세요!";
    resultCopy.textContent = "공유받은 기록이에요. 이번엔 더 높이 쌓을 수 있을까요?";
    finalScoreEl.textContent = String(score);
    restartButton.textContent = "나도 도전하기";
    shareNote.textContent = "이 탑 링크를 다른 친구에게도 보낼 수 있어요.";
    shareButton.textContent = "이 탑 공유 ↗";
  }

  modeButtons.forEach((button) => {
    button.addEventListener("click", () => {
      startNewGame(button.dataset.mode);
      dropButton.textContent = "↓ 블록 떨어뜨리기";
      shareButton.textContent = "링크로 공유 ↗";
      resultCard.hidden = true;
    });
  });
  restartButton.addEventListener("click", () => {
    const nextMode = mode;
    startNewGame(nextMode);
    dropButton.textContent = "↓ 블록 떨어뜨리기";
    shareButton.textContent = "링크로 공유 ↗";
  });
  shareButton.addEventListener("click", shareResult);

  // 공유 URL이 아니면 새 게임으로 시작합니다.
  const params = new URLSearchParams(window.location.search);
  const encoded = params.get("share");
  if (encoded) {
    try {
      const snapshot = decodeSnapshot(encoded);
      if (snapshot) loadSharedGame(snapshot);
      else startNewGame("normal");
    } catch {
      startNewGame("normal");
      gameMessage.textContent = "공유된 기록을 읽지 못했어요. 새 게임을 시작합니다.";
    }
  } else {
    startNewGame("normal");
  }

  requestAnimationFrame(animationFrame);
})();
