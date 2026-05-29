const setupForm = document.querySelector("#setup-form");
const playerCount = document.querySelector("#player-count");
const playerFields = document.querySelector("#player-fields");
const scoreboard = document.querySelector("#scoreboard");
const matchSummary = document.querySelector("#match-summary");
const currentPlayerName = document.querySelector("#current-player-name");
const currentScore = document.querySelector("#current-score");
const detectedScore = document.querySelector("#detected-score");
const correctedScore = document.querySelector("#corrected-score");
const gameStatus = document.querySelector("#game-status");
const checkoutPanel = document.querySelector("#checkout-panel");
const checkoutList = document.querySelector("#checkout-list");
const winModal = document.querySelector("#win-modal");
const winKicker = document.querySelector("#win-kicker");
const winTitle = document.querySelector("#win-title");
const winMessage = document.querySelector("#win-message");
const confettiLayer = document.querySelector("#confetti-layer");
const closeWinModalButton = document.querySelector("#close-win-modal");
const confirmScoreButton = document.querySelector("#confirm-score");
const saveCorrectionButton = document.querySelector("#save-correction");
const missScoreButton = document.querySelector("#miss-score");
const undoTurnButton = document.querySelector("#undo-turn");
const newGameButton = document.querySelector("#new-game");

const game = {
  type: 501,
  legsPerSet: 1,
  setsToWin: 1,
  currentLeg: 1,
  currentSet: 1,
  players: [],
  currentPlayerIndex: 0,
  history: [],
  isFinished: false,
  pendingNextLeg: false,
  pendingNextSet: false
};

let audioContext;
let lastSpokenTurn = "";
let preferredVoice = null;

const dartFields = [
  ...Array.from({ length: 20 }, (_, index) => ({ label: `T${index + 1}`, value: (index + 1) * 3 })),
  ...Array.from({ length: 20 }, (_, index) => ({ label: `S${index + 1}`, value: index + 1 })),
  { label: "25", value: 25 },
  { label: "Bull", value: 50 },
  ...Array.from({ length: 20 }, (_, index) => ({ label: `D${index + 1}`, value: (index + 1) * 2 }))
];

const finishingDoubles = [
  ...Array.from({ length: 20 }, (_, index) => ({ label: `D${index + 1}`, value: (index + 1) * 2 })),
  { label: "Bull", value: 50 }
];

const preferredDoubles = new Map([
  ["D16", 0],
  ["D20", 1],
  ["D18", 2],
  ["D12", 3],
  ["D10", 4],
  ["D8", 5],
  ["D14", 6],
  ["Bull", 7],
  ["D6", 8],
  ["D4", 9],
  ["D2", 10],
  ["D1", 11]
]);

const preferredTargets = new Map([
  ["T20", 0],
  ["T19", 1],
  ["T18", 2],
  ["T17", 3],
  ["Bull", 4],
  ["25", 5],
  ["T16", 6],
  ["T15", 7],
  ["S20", 8],
  ["S19", 9],
  ["S18", 10],
  ["S16", 11]
]);

function playTone(type = "tap") {
  audioContext ||= new AudioContext();

  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const now = audioContext.currentTime;
  const tones = {
    tap: 440,
    start: 620,
    score: 760,
    bust: 190,
    win: 980,
    undo: 320
  };

  oscillator.type = type === "bust" ? "sawtooth" : "sine";
  oscillator.frequency.setValueAtTime(tones[type] || tones.tap, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.08, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.13);
}

function animateScore(playerIndex = game.currentPlayerIndex) {
  const badge = document.querySelector(".score-badge");
  const rowScore = document.querySelector(`[data-player-index="${playerIndex}"] .player-score`);

  [badge, rowScore].forEach((element) => {
    if (!element) return;
    element.classList.remove("is-popping");
    void element.offsetWidth;
    element.classList.add("is-popping");
  });
}

function showWinModal(playerName, type = "match") {
  winKicker.textContent = type === "match" ? "Match gewonnen" : "Leg gewonnen";
  winTitle.textContent = `${playerName} gewinnt`;
  winMessage.textContent = type === "match"
    ? getMatchWinMessage(playerName)
    : "Starkes Leg. Bereit fuer das naechste?";
  confettiLayer.innerHTML = "";

  const colors = ["#f4c95d", "#49b37a", "#e06161", "#d7e1e6", "#7db9ff"];
  for (let index = 0; index < 80; index += 1) {
    const piece = document.createElement("span");
    piece.className = "confetti-piece";
    piece.style.setProperty("--x", `${Math.random() * 100}%`);
    piece.style.setProperty("--c", colors[index % colors.length]);
    piece.style.setProperty("--d", `${1.9 + Math.random() * 1.8}s`);
    piece.style.setProperty("--delay", `${Math.random() * 0.35}s`);
    piece.style.setProperty("--r", `${Math.random() * 360}deg`);
    confettiLayer.append(piece);
  }

  winModal.hidden = false;
}

function getMatchWinMessage(playerName) {
  return playerName.trim().toLowerCase() === "felix"
    ? "Du bist der Beste."
    : "Stark gespielt. Das Match ist entschieden.";
}

function hideWinModal() {
  winModal.hidden = true;
  confettiLayer.innerHTML = "";

  if (game.pendingNextLeg) {
    game.pendingNextLeg = false;
    startNextLeg();
  }
}

function findPreferredVoice() {
  if (!("speechSynthesis" in window)) return null;

  const voices = window.speechSynthesis.getVoices();
  const maleVoiceHints = ["david", "mark", "george", "daniel", "alex", "male"];

  preferredVoice = voices.find((voice) => {
    const name = voice.name.toLowerCase();
    const lang = voice.lang.toLowerCase();
    return lang.startsWith("en") && maleVoiceHints.some((hint) => name.includes(hint));
  }) || voices.find((voice) => voice.lang.toLowerCase().startsWith("en")) || null;

  return preferredVoice;
}

function speakCurrentRequirement() {
  if (!("speechSynthesis" in window) || !game.players.length || game.isFinished) return;

  const player = getCurrentPlayer();
  const playerNumber = game.currentPlayerIndex + 1;
  const message = `Player ${playerNumber}, you require ${player.score}`;
  const turnKey = `${playerNumber}-${player.score}-${player.turns.length}`;

  if (turnKey === lastSpokenTurn) return;

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(message);
  utterance.lang = "en-US";
  utterance.voice = preferredVoice || findPreferredVoice();
  utterance.rate = 0.95;
  utterance.pitch = 0.82;
  window.speechSynthesis.speak(utterance);
  lastSpokenTurn = turnKey;
}

function renderPlayerFields() {
  const count = Number(playerCount.value);
  playerFields.innerHTML = "";

  for (let index = 0; index < count; index += 1) {
    const label = document.createElement("label");
    label.className = "field";
    label.innerHTML = `
      <span>Spieler ${index + 1}</span>
      <input name="playerName" type="text" value="Spieler ${index + 1}" maxlength="24">
    `;
    playerFields.append(label);
  }
}

function setStatus(message, variant = "") {
  gameStatus.textContent = message;
  gameStatus.className = `status-line ${variant}`.trim();
}

function getCurrentPlayer() {
  return game.players[game.currentPlayerIndex];
}

function getCheckoutSuggestions(score) {
  if (score < 2 || score > 170) return [];

  const routes = [];
  const firstDarts = [{ label: "", value: 0, rank: 4 }, ...dartFields];
  const secondDarts = [{ label: "", value: 0, rank: 4 }, ...dartFields];

  firstDarts.forEach((first) => {
    secondDarts.forEach((second) => {
      finishingDoubles.forEach((finish) => {
        if (first.value + second.value + finish.value !== score) return;

        const darts = [first, second, finish].filter((dart) => dart.label);
        if (darts.length > 3) return;

        routes.push({
          labels: darts.map((dart) => dart.label),
          dartCount: darts.length,
          finish: finish.label
        });
      });
    });
  });

  const uniqueRoutes = new Map();
  routes.forEach((route) => {
    const key = route.labels.join(" ");
    if (!uniqueRoutes.has(key)) {
      uniqueRoutes.set(key, route);
    }
  });

  return [...uniqueRoutes.values()]
    .sort((a, b) => getRouteRank(a) - getRouteRank(b) || a.labels.join("").localeCompare(b.labels.join("")))
    .slice(0, 2);
}

function getRouteRank(route) {
  const setupTargets = route.labels.slice(0, -1);
  const setupRank = setupTargets.reduce((total, label, index) => {
    const fallback = label.startsWith("T") ? 20 : label.startsWith("S") ? 55 : 70;
    return total + (preferredTargets.get(label) ?? fallback) + index;
  }, 0);
  const finishRank = preferredDoubles.get(route.finish) ?? 40;
  const dartPenalty = route.dartCount * 14;

  return dartPenalty + setupRank + finishRank;
}

function renderCheckouts(player) {
  checkoutList.innerHTML = "";

  if (!player) {
    checkoutPanel.hidden = true;
    return;
  }

  const suggestions = getCheckoutSuggestions(player.score);

  if (!suggestions.length) {
    checkoutPanel.hidden = true;
    return;
  }

  checkoutPanel.hidden = false;
  suggestions.forEach((suggestion) => {
    const route = document.createElement("div");
    route.className = "checkout-route";
    const darts = suggestion.labels
      .map((label) => `<span class="dart-pill ${getDartClass(label)}">${label}</span>`)
      .join("");

    route.innerHTML = `
      <div class="checkout-darts">${darts}</div>
      <span class="checkout-count">${suggestion.dartCount} Dart${suggestion.dartCount > 1 ? "s" : ""}</span>
    `;
    checkoutList.append(route);
  });
}

function getDartClass(label) {
  if (label === "Bull") return "is-bull";
  if (label === "25") return "is-outer-bull";
  if (label.startsWith("T")) return "is-triple";
  if (label.startsWith("D")) return "is-double";
  return "is-single";
}

function renderGame(options = {}) {
  const hasPlayers = game.players.length > 0;
  const player = hasPlayers ? getCurrentPlayer() : null;

  currentPlayerName.textContent = player ? player.name : "Noch kein Spiel";
  currentScore.textContent = player ? player.score : "-";
  renderCheckouts(player);
  renderMatchSummary();

  scoreboard.innerHTML = "";

  if (!hasPlayers) {
    scoreboard.innerHTML = '<p class="status-line">Noch keine Spieler angelegt.</p>';
  }

  game.players.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = `player-row ${index === game.currentPlayerIndex ? "is-active" : ""}`.trim();
    row.dataset.playerIndex = index;
    row.innerHTML = `
      <div class="player-main">
        <span class="player-number">P${index + 1}</span>
        <div class="player-name-block">
          <strong>${item.name}</strong>
          <small>${index === game.currentPlayerIndex ? "Am Wurf" : `${item.turns.length} Runden`}</small>
        </div>
      </div>
      <div class="player-score-block">
        <span class="player-score">${item.score}</span>
        <div class="player-record">
          <span class="record-pill">L ${item.legs}</span>
          <span class="record-pill">S ${item.sets}</span>
        </div>
      </div>
    `;
    scoreboard.append(row);
  });

  const controlsDisabled = !hasPlayers || game.isFinished;
  confirmScoreButton.disabled = controlsDisabled;
  saveCorrectionButton.disabled = controlsDisabled;
  missScoreButton.disabled = controlsDisabled;
  undoTurnButton.disabled = game.history.length === 0;

  if (options.animatePlayerIndex !== undefined) {
    animateScore(options.animatePlayerIndex);
  }

  if (options.announceTurn) {
    speakCurrentRequirement();
  }
}

function renderMatchSummary() {
  if (!game.players.length) {
    matchSummary.textContent = "Noch kein Match gestartet.";
    return;
  }

  matchSummary.innerHTML = `
    <span class="match-pill"><strong>Satz</strong>${game.currentSet}</span>
    <span class="match-pill"><strong>Leg</strong>${game.currentLeg}</span>
    <span class="match-pill"><strong>Legs/Satz</strong>${game.legsPerSet}</span>
    <span class="match-pill"><strong>Saetze</strong>${game.setsToWin}</span>
  `;
}

function createSnapshot() {
  return {
    type: game.type,
    legsPerSet: game.legsPerSet,
    setsToWin: game.setsToWin,
    currentLeg: game.currentLeg,
    currentSet: game.currentSet,
    currentPlayerIndex: game.currentPlayerIndex,
    players: game.players.map((item) => ({ ...item, turns: [...item.turns] })),
    isFinished: game.isFinished,
    pendingNextLeg: game.pendingNextLeg,
    pendingNextSet: game.pendingNextSet
  };
}

function restoreSnapshot(snapshot) {
  game.type = snapshot.type;
  game.legsPerSet = snapshot.legsPerSet;
  game.setsToWin = snapshot.setsToWin;
  game.currentLeg = snapshot.currentLeg;
  game.currentSet = snapshot.currentSet;
  game.currentPlayerIndex = snapshot.currentPlayerIndex;
  game.players = snapshot.players.map((item) => ({ ...item, turns: [...item.turns] }));
  game.isFinished = snapshot.isFinished;
  game.pendingNextLeg = snapshot.pendingNextLeg;
  game.pendingNextSet = snapshot.pendingNextSet;
}

function switchToNextPlayer() {
  game.currentPlayerIndex = (game.currentPlayerIndex + 1) % game.players.length;
}

function applyScore(rawScore, source) {
  if (!game.players.length || game.isFinished) return;

  const finalScore = Math.max(0, Math.min(180, Number(rawScore) || 0));
  const player = getCurrentPlayer();
  const beforeScore = player.score;
  const afterScore = beforeScore - finalScore;

  game.history.push(createSnapshot());

  if (afterScore < 0) {
    player.turns.push({ detected: Number(detectedScore.value) || 0, final: 0, bust: true, source });
    setStatus(`${player.name} ist Bust. Score bleibt bei ${beforeScore}.`, "is-danger");
    playTone("bust");
    switchToNextPlayer();
    renderGame({ animatePlayerIndex: game.history.at(-1).currentPlayerIndex, announceTurn: true });
    return;
  }

  player.score = afterScore;
  player.turns.push({ detected: Number(detectedScore.value) || 0, final: finalScore, bust: false, source });

  if (afterScore === 0) {
    handleLegWin(player);
    return;
  }

  setStatus(`${player.name}: ${finalScore} Punkte erfasst. Naechster Spieler ist dran.`);
  playTone("score");
  switchToNextPlayer();
  detectedScore.value = "0";
  correctedScore.value = "";
  renderGame({ animatePlayerIndex: game.history.at(-1).currentPlayerIndex, announceTurn: true });
}

function handleLegWin(player) {
  player.score = 0;
  player.legs += 1;

  let setWon = false;
  if (player.legs >= game.legsPerSet) {
    player.sets += 1;
    setWon = true;
    game.players.forEach((item) => {
      item.legs = 0;
    });
  }

  const matchWon = player.sets >= game.setsToWin;
  game.isFinished = matchWon;
  game.pendingNextLeg = !matchWon;
  game.pendingNextSet = setWon && !matchWon;
  setStatus(matchWon ? `${player.name} gewinnt das Match.` : `${player.name} gewinnt das Leg.`, "is-success");
  playTone("win");
  renderGame({ animatePlayerIndex: game.currentPlayerIndex });
  showWinModal(player.name, matchWon ? "match" : "leg");
}

function startNextLeg() {
  if (game.pendingNextSet) {
    game.currentSet += 1;
    game.currentLeg = 1;
    game.pendingNextSet = false;
  } else {
    game.currentLeg += 1;
  }

  game.players.forEach((player) => {
    player.score = game.type;
    player.turns = [];
  });
  game.currentPlayerIndex = (game.currentPlayerIndex + 1) % game.players.length;
  detectedScore.value = "0";
  correctedScore.value = "";
  lastSpokenTurn = "";
  setStatus(`Neues Leg gestartet. ${getCurrentPlayer().name} beginnt.`, "is-success");
  renderGame({ announceTurn: true });
}

function undoTurn() {
  const previous = game.history.pop();
  if (!previous) return;

  restoreSnapshot(previous);
  hideWinModal();
  setStatus("Letzter Turn wurde zurueckgenommen.");
  playTone("undo");
  renderGame({ animatePlayerIndex: previous.currentPlayerIndex, announceTurn: true });
}

function startGame(event) {
  event.preventDefault();

  const data = new FormData(setupForm);
  const type = Number(data.get("gameType"));
  const legsPerSet = Number(data.get("legsPerSet"));
  const setsToWin = Number(data.get("setsToWin"));
  const names = data
    .getAll("playerName")
    .map((name, index) => String(name).trim() || `Spieler ${index + 1}`);

  game.type = type;
  game.legsPerSet = legsPerSet;
  game.setsToWin = setsToWin;
  game.currentLeg = 1;
  game.currentSet = 1;
  game.players = names.map((name) => ({ name, score: type, legs: 0, sets: 0, turns: [] }));
  game.currentPlayerIndex = 0;
  game.history = [];
  game.isFinished = false;
  game.pendingNextLeg = false;
  game.pendingNextSet = false;

  detectedScore.value = "0";
  correctedScore.value = "";
  setStatus(`Spiel ${type} gestartet. ${getCurrentPlayer().name} beginnt.`, "is-success");
  lastSpokenTurn = "";
  playTone("start");
  renderGame({ announceTurn: true });
  switchView("game");
}

function switchView(viewName) {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.classList.toggle("is-active", tab.dataset.view === viewName);
  });

  document.querySelectorAll(".view").forEach((view) => {
    view.classList.toggle("is-visible", view.id === `view-${viewName}`);
  });
}

function resetToStart() {
  game.players = [];
  game.currentLeg = 1;
  game.currentSet = 1;
  game.currentPlayerIndex = 0;
  game.history = [];
  game.isFinished = false;
  game.pendingNextLeg = false;
  game.pendingNextSet = false;
  lastSpokenTurn = "";
  detectedScore.value = "0";
  correctedScore.value = "";
  setStatus("Starte ein Spiel, um Scores zu erfassen.");
  hideWinModal();
  renderGame();
  switchView("start");
}

playerCount.addEventListener("change", renderPlayerFields);
setupForm.addEventListener("submit", startGame);
confirmScoreButton.addEventListener("click", () => applyScore(detectedScore.value, "detected"));
saveCorrectionButton.addEventListener("click", () => applyScore(correctedScore.value || detectedScore.value, "corrected"));
missScoreButton.addEventListener("click", () => applyScore(0, "miss"));
undoTurnButton.addEventListener("click", undoTurn);
newGameButton.addEventListener("click", resetToStart);
closeWinModalButton.addEventListener("click", hideWinModal);
winModal.addEventListener("click", (event) => {
  if (event.target === winModal) {
    hideWinModal();
  }
});

document.addEventListener("pointerdown", (event) => {
  if (event.target.closest("button, .segmented-control span")) {
    playTone("tap");
  }
});

document.addEventListener("keydown", (event) => {
  const gameViewIsVisible = document.querySelector("#view-game").classList.contains("is-visible");
  const isTextInput = event.target.matches("input[type='text'], textarea");

  if (event.key !== "Enter" || !gameViewIsVisible || isTextInput || confirmScoreButton.disabled) return;

  event.preventDefault();
  applyScore(detectedScore.value, "detected");
});

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => switchView(tab.dataset.view));
});

if ("speechSynthesis" in window) {
  window.speechSynthesis.addEventListener("voiceschanged", findPreferredVoice);
  findPreferredVoice();
}

renderPlayerFields();
renderGame();
