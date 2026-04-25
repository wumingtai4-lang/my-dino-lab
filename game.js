console.log("[my-dino] Script loaded");

const canvas = document.getElementById("game-canvas");

if (canvas instanceof HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");

  if (ctx) {
    drawPlaceholderScene(ctx, canvas);
  } else {
    console.error("Could not get the 2D canvas context.");
  }
} else {
  console.error("Game canvas element not found.");
}

function drawPlaceholderScene(ctx, canvas) {
  const { width, height } = canvas;

  ctx.clearRect(0, 0, width, height);

  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#a9dcff");
  sky.addColorStop(1, "#f4fbff");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#ffffff";
  ctx.globalAlpha = 0.75;
  ctx.beginPath();
  ctx.arc(130, 90, 28, 0, Math.PI * 2);
  ctx.arc(160, 78, 22, 0, Math.PI * 2);
  ctx.arc(192, 92, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.fillStyle = "#8bcf7b";
  ctx.fillRect(0, height - 64, width, 64);

  ctx.fillStyle = "#4f8f46";
  ctx.fillRect(0, height - 28, width, 28);

  ctx.fillStyle = "#1f2a44";
  ctx.font = "bold 28px Arial";
  ctx.fillText("My Runner Project", 32, 54);

  ctx.fillStyle = "#42506b";
  ctx.font = "18px Arial";
  ctx.fillText("Add the runner, obstacles, controls and game loop in game.js.", 32, 88);

  ctx.strokeStyle = "#4c6ef5";
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 10]);
  ctx.beginPath();
  ctx.moveTo(32, height - 90);
  ctx.lineTo(width - 32, height - 90);
  ctx.stroke();
  ctx.setLineDash([]);
}
