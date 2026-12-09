"use strict";

const StudyData = (() => {
  const storageKey = "my-dino.epq.jump-study.v1";
  const columns = [
    "participant_id", "assigned_order", "round", "version", "active_play_seconds",
    "restarts", "best_score_m", "enjoyment_1_to_5", "difficulty_1_to_5", "play_again_1_to_5", "status"
  ];
  const emptyStudy = () => ({ nextOrder: null, active: null, rows: [] });
  let data = emptyStudy();
  let cachedText = null;
  let storageAvailable = true;

  // Keep a complete in-memory copy, including rows collected before a quota error.
  function read() {
    if (!storageAvailable) return data;
    try {
      const text = localStorage.getItem(storageKey);
      if (text !== cachedText) {
        const saved = text === null ? emptyStudy() : JSON.parse(text);
        if (!Array.isArray(saved.rows) || !("active" in saved)) throw new Error("Unreadable study data");
        data = saved;
        cachedText = text;
      }
    } catch {
      storageAvailable = false;
    }
    return data;
  }

  function save() {
    if (storageAvailable) {
      try {
        const text = JSON.stringify(data);
        localStorage.setItem(storageKey, text);
        cachedText = text;
      } catch {
        storageAvailable = false;
      }
    }
    return activeCopy();
  }

  function activeCopy() {
    return data.active ? { ...data.active } : null;
  }

  function participantId() {
    if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
    // randomUUID requires a secure context. getRandomValues also works on local HTTP.
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
  }

  function readyRound(id, order, round) {
    return { id, order, round, version: order[round - 1], stage: "ready", activeSeconds: 0, restarts: 0, bestScore: 0 };
  }

  function begin() {
    read();
    if (data.active) return activeCopy();
    const order = data.nextOrder || (crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? "AB" : "BA");
    data.active = readyRound(participantId(), order, 1);
    data.nextOrder = order === "AB" ? "BA" : "AB";
    return save();
  }

  // A stale tab or repeated button click must refer to the same player, round and stage.
  function changeRound(id, round, stage, change) {
    const active = read().active;
    if (active?.id !== id || active.round !== round || active.stage !== stage) return activeCopy();
    change(active);
    return save();
  }

  function recordMetrics(active, { activeSeconds, restarts, bestScore }) {
    if (!Number.isFinite(activeSeconds) || activeSeconds < 0 ||
        !Number.isSafeInteger(restarts) || restarts < 0 ||
        !Number.isSafeInteger(bestScore) || bestScore < 0) throw new RangeError("Invalid playtest measurements");
    // These are cumulative condition totals, so an older checkpoint cannot roll them back.
    active.activeSeconds = Math.max(active.activeSeconds, activeSeconds);
    active.restarts = Math.max(active.restarts, restarts);
    active.bestScore = Math.max(active.bestScore, bestScore);
  }

  function startVersion(id, round) {
    return changeRound(id, round, "ready", active => { active.stage = "playing"; });
  }

  function checkpoint(id, round, metrics) {
    return changeRound(id, round, "playing", active => recordMetrics(active, metrics));
  }

  function finishVersion(id, round, metrics) {
    return changeRound(id, round, "playing", active => {
      recordMetrics(active, metrics);
      active.stage = "survey";
    });
  }

  function appendRow(active, status, answers = {}) {
    data.rows.push({
      participant_id: active.id, assigned_order: active.order, round: active.round, version: active.version,
      active_play_seconds: Number(active.activeSeconds.toFixed(3)), restarts: active.restarts,
      best_score_m: active.bestScore, enjoyment_1_to_5: answers.enjoyment,
      difficulty_1_to_5: answers.difficulty, play_again_1_to_5: answers.playAgain, status
    });
  }

  function submit(id, round, answers) {
    return changeRound(id, round, "survey", active => {
      const { enjoyment, difficulty, playAgain } = answers;
      if (![enjoyment, difficulty, playAgain].every(n => Number.isInteger(n) && n >= 1 && n <= 5)) {
        throw new RangeError("Each answer must be a whole number from 1 to 5");
      }
      appendRow(active, "complete", answers);
      // A single storage write commits the answers together with the stage transition.
      data.active = round === 1 ? readyRound(id, active.order, 2) : null;
    });
  }

  function endParticipant(id, round, metrics) {
    const active = read().active;
    if (active?.id !== id || active.round !== round) return activeCopy();
    if (active.stage !== "ready") {
      recordMetrics(active, metrics);
      appendRow(active, "unfinished");
    }
    data.active = null;
    return save();
  }

  function csv() {
    // All exported values are generated identifiers, condition labels or numbers.
    const rows = read().rows.map(row => columns.map(key => row[key]).join(","));
    return [columns.join(","), ...rows].join("\r\n") + "\r\n";
  }

  function download() {
    const url = URL.createObjectURL(new Blob([csv()], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "fossil-dash-playtest.csv";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return {
    current() { read(); return activeCopy(); },
    rowCount() { return read().rows.length; },
    get storageAvailable() { read(); return storageAvailable; },
    begin, startVersion, checkpoint, finishVersion, submit, endParticipant, csv, download
  };
})();
