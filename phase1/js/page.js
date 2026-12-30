/**
 * Page chrome for the standalone Dino Runner.
 *
 * The runner is self-contained: it draws its own sprite score, hi-score,
 * "GAME OVER" panel and restart button. This tiny script only keeps the web
 * page around it in sync (the "Press Space to play" prompt and the card state
 * used for styling).
 */
(() => {
  const card = document.getElementById("game-card");
  const prompt = document.getElementById("status-text");
  if (!card || !prompt) return;

  const PROMPTS = {
    idle: 'Press <kbd>Space</kbd> to play',
    running: '<span class="pulse" aria-hidden="true"></span>Running — watch out for cacti',
    paused: "Paused — come back to this tab to keep running",
    crashed: "Game over — press <kbd>Space</kbd> or click to run again",
  };

  let current = "";

  function readState() {
    const runner = window.dinoRunner;
    if (!runner) return "idle";
    if (runner.crashed) return "crashed";
    if (runner.playing) return "running";
    if (runner.paused && runner.activated) return "paused";
    return "idle";
  }

  function render() {
    const state = readState();
    if (state !== current) {
      current = state;
      card.dataset.state = state;
      prompt.innerHTML = PROMPTS[state];
    }
    requestAnimationFrame(render);
  }

  requestAnimationFrame(render);
})();
