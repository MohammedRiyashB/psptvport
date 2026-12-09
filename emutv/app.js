(() => {
  const core = document.getElementById('core');
  const rom = document.getElementById('rom');
  const launch = document.getElementById('launch');
  const status = document.getElementById('status');
  const home = document.getElementById('home');
  const playerScreen = document.getElementById('player-screen');
  const game = document.getElementById('game');
  const back = document.getElementById('back');
  let gameUrl = null;

  launch.addEventListener('click', () => {
    const file = rom.files && rom.files[0];
    if (!file) {
      status.textContent = 'Please choose a game file first.';
      rom.focus();
      return;
    }
    if (gameUrl) URL.revokeObjectURL(gameUrl);
    gameUrl = URL.createObjectURL(file);
    status.textContent = 'Loading ' + file.name + '…';
    window.EJS_player = '#game';
    window.EJS_core = core.value;
    window.EJS_gameUrl = gameUrl;
    window.EJS_pathtodata = 'https://cdn.emulatorjs.org/stable/data/';
    window.EJS_startOnLoaded = true;
    home.classList.add('hidden');
    playerScreen.classList.remove('hidden');
    const old = document.getElementById('emulatorjs-loader');
    if (old) old.remove();
    const script = document.createElement('script');
    script.id = 'emulatorjs-loader';
    script.src = window.EJS_pathtodata + 'loader.js';
    script.onerror = () => {
      game.textContent = 'Could not load the emulator engine. Check the TV internet connection and try again.';
    };
    document.body.appendChild(script);
  });

  back.addEventListener('click', () => {
    playerScreen.classList.add('hidden');
    home.classList.remove('hidden');
    game.replaceChildren();
    const loader = document.getElementById('emulatorjs-loader');
    if (loader) loader.remove();
    ['EJS_player','EJS_core','EJS_gameUrl','EJS_pathtodata'].forEach(k => { try { delete window[k]; } catch (_) {} });
  });
})();