"use strict";

const StudyUI = (() => {
  const byId = id => document.getElementById(id);
  const enter = byId("study-enter"), rate = byId("study-rate"), end = byId("study-free");
  const exportButton = byId("study-export"), storageNote = byId("study-storage");
  const dialog = byId("study-survey"), form = byId("study-form");
  const intro = byId("study-description").textContent;
  let active = null;
  let savedAt = 0;
  let closingMessage = "";

  const questions = [
    ["enjoyment", "How much did you enjoy this version?", "Not at all", "Very much"],
    ["difficulty", "How difficult did you find this version?", "Very easy", "Very difficult"],
    ["playAgain", "How likely would you be to play this version again?", "Very unlikely", "Very likely"]
  ];
  for (const [name, question, low, high] of questions) {
    const group = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = question;
    group.append(legend);
    const choices = document.createElement("div");
    choices.className = "rating-choices";
    for (let value = 1; value <= 5; value++) {
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.id = name + "-" + value;
      radio.name = name;
      radio.value = String(value);
      radio.required = true;
      const label = document.createElement("label");
      label.htmlFor = radio.id;
      label.textContent = String(value);
      if (value === 1 || value === 5) radio.setAttribute("aria-label", value + ", " + (value === 1 ? low : high));
      choices.append(radio, label);
    }
    const anchors = document.createElement("div");
    anchors.className = "rating-anchors";
    for (const text of [low, high]) {
      const anchor = document.createElement("span");
      anchor.textContent = text;
      anchors.append(anchor);
    }
    group.append(choices, anchors);
    byId("study-questions").append(group);
  }

  function refreshStorage() {
    exportButton.disabled = StudyData.rowCount() === 0;
    storageNote.hidden = StudyData.storageAvailable;
    storageNote.textContent = storageNote.hidden ? "" : "Browser storage is unavailable. Download your CSV before closing or reloading this page.";
  }

  function render() {
    enter.hidden = Boolean(active);
    end.hidden = !active;
    rate.hidden = !active;
    rate.disabled = !active || active.stage === "ready";
    rate.textContent = active?.stage === "survey" ? "Open ratings" : "Finish & rate";
    byId("study-step").hidden = !active;
    if (active) {
      const version = "Version " + active.version;
      byId("location-name").textContent = "Ember Valley · " + version;
      byId("study-title").textContent = version;
      byId("study-step").textContent = "EPQ playtest · " + active.round + " of 2";
      byId("study-description").textContent = active.stage === "survey"
        ? "Your runs are saved. Answer the three questions to finish this version."
        : "Run as many times as you like. Choose Finish & rate when you are ready.";
    } else {
      byId("study-title").textContent = closingMessage || "EPQ playtest";
      byId("study-description").textContent = closingMessage
        ? "Download the results collected in this browser, or start a playtest for the next player." : intro;
      enter.textContent = StudyData.rowCount() || closingMessage ? "Start next participant" : "Start playtest";
    }
    refreshStorage();
  }

  function openRatings() {
    byId("survey-step").textContent = "EPQ playtest · " + active.round + " of 2";
    byId("survey-title").textContent = "Rate Version " + active.version;
    byId("study-save").textContent = active.round === 1 ? "Save & continue" : "Save & finish";
    if (!dialog.open) dialog.showModal();
  }

  function loadRound(record, focusStart = false) {
    active = record;
    savedAt = active?.activeSeconds || 0;
    if (dialog.open) dialog.close();
    form.reset();
    if (active) {
      StudyGame.prepare(active.version, active.bestScore);
      if (active.stage === "survey") StudyGame.finish();
    } else {
      StudyGame.freePlay();
    }
    render();
    if (active?.stage === "survey") openRatings();
    else if (focusStart && active) byId("action").focus();
    else if (focusStart) enter.focus();
  }

  function sameRound(a, b) {
    return a?.id === b?.id && a?.round === b?.round && a?.stage === b?.stage;
  }
  function checkpoint() {
    if (active?.stage !== "playing") return;
    const latest = StudyData.checkpoint(active.id, active.round, active);
    if (!sameRound(active, latest)) {
      loadRound(latest);
      return;
    }
    active = latest;
    savedAt = active.activeSeconds;
    refreshStorage();
  }
  function runStarted() {
    if (!active) return true;
    const latest = StudyData.current();
    if (!sameRound(active, latest)) {
      loadRound(latest);
      return false;
    }
    if (active.stage === "ready") {
      active = StudyData.startVersion(active.id, active.round);
    } else if (active.stage === "playing") {
      active.restarts++;
      checkpoint();
    } else return false;
    render();
    return true;
  }
  function progress(seconds, score) {
    if (active?.stage !== "playing") return;
    active.activeSeconds += seconds;
    active.bestScore = Math.max(active.bestScore, score);
    if (active.activeSeconds - savedAt >= 1) checkpoint();
  }

  enter.addEventListener("click", () => {
    closingMessage = "";
    loadRound(StudyData.begin(), true);
  });
  rate.addEventListener("click", () => {
    if (!active || active.stage === "ready") return;
    if (active.stage === "playing") {
      StudyGame.finish();
      active = StudyData.finishVersion(active.id, active.round, active);
      render();
    }
    if (active?.stage === "survey") openRatings();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (active?.stage !== "survey" || !form.reportValidity()) return;
    const answers = Object.fromEntries(Array.from(new FormData(form), ([key, value]) => [key, Number(value)]));
    const next = StudyData.submit(active.id, active.round, answers);
    if (!next) closingMessage = "Playtest complete";
    loadRound(next, true);
  });
  byId("study-close").addEventListener("click", () => dialog.close());
  end.addEventListener("click", () => {
    if (!active) return;
    const wasRunning = state === "running" && pausedAt === null;
    if (wasRunning) pauseRun();
    if (!window.confirm("End this participant’s playtest? Saved ratings are kept. A started version without ratings is marked unfinished.")) {
      if (wasRunning) resumeRun();
      return;
    }
    StudyGame.finish();
    const next = StudyData.endParticipant(active.id, active.round, active);
    closingMessage = "Playtest ended";
    loadRound(next, true);
  });
  exportButton.addEventListener("click", () => StudyData.download());
  window.addEventListener("storage", () => {
    const latest = StudyData.current();
    if (!sameRound(active, latest)) loadRound(latest);
    else refreshStorage();
  });
  return { init: () => loadRound(StudyData.current()), checkpoint, runStarted, progress,
    blocksPlay: () => active?.stage === "survey" || dialog.open };
})();
StudyUI.init();
