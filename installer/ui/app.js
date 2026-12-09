const $ = id => document.getElementById(id);
let latestStatus = null;
let polling = false;
let installing = false;
let connecting = false;

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) throw new Error(data.error || 'Installer request failed.');
  return data;
}
function setPill(kind, label) {
  const pill = $('statusPill');
  pill.className = 'status-pill' + (kind === 'ready' ? ' ready' : kind === 'error' ? ' error' : '');
  pill.querySelector('span').textContent = label;
}
function activateStep(id) {
  const order = ['stepDevice', 'stepVerify', 'stepInstall'];
  const activeIndex = order.indexOf(id);
  order.forEach((key, index) => {
    $(key).classList.toggle('active', index === activeIndex);
    $(key).classList.toggle('done', index < activeIndex);
  });
}
function renderProgress(install) {
  $('progressWrap').hidden = false;
  const labels = { transfer: 'Transferring to TV', install: 'Installing on Samsung TV', verify: 'Verifying secure package', download: 'Downloading signed app', release: 'Preparing signed build' };
  $('progressLabel').textContent = labels[install.stage] || 'Preparing installation';
  $('progressPercent').textContent = (install.percent || 0) + '%';
  $('progressFill').style.width = (install.percent || 0) + '%';
  $('progressDetail').textContent = install.message || 'Please keep this page open.';
  if (install.stage === 'verify') activateStep('stepVerify');
  if (install.stage === 'transfer' || install.stage === 'install') activateStep('stepInstall');
}
function renderResult(install) {
  $('progressWrap').hidden = !install.success;
  $('resultPanel').hidden = false;
  $('resultPanel').classList.toggle('error', !install.success);
  $('resultIcon').textContent = install.success ? '✓' : '!';
  $('resultTitle').textContent = install.success ? 'Installation complete' : 'Installation stopped';
  $('resultText').textContent = install.message;
  $('buttonLabel').textContent = install.success ? 'INSTALLED' : 'TRY AGAIN';
  $('installButton').disabled = Boolean(install.success);
  if (install.success) {
    $('progressLabel').textContent = 'Complete';
    $('progressPercent').textContent = '100%';
    $('progressFill').style.width = '100%';
    $('progressDetail').textContent = 'Open PSP TV Port from the TV Apps screen.';
    activateStep('stepInstall');
  }
}
function renderStatus(data) {
  latestStatus = data;
  const ready = data.discovery === 'ready' && Boolean(data.device && data.duid);
  $('deviceName').textContent = ready ? data.device.model : (data.discoveryMessage || 'Enter your TV IP above');
  $('deviceMeta').textContent = ready ? data.device.platform + ' · ' + data.device.serial : 'Direct SDB connection · Port 26101';
  $('duidValue').textContent = data.duid || 'Waiting for TV';
  $('deviceCheck').classList.toggle('ready', ready);
  $('deviceCheck').setAttribute('aria-label', ready ? 'Connected' : 'Not connected');
  if (data.tvIp && !$('tvIpInput').value) $('tvIpInput').value = data.tvIp;
  if (ready) setPill('ready', 'TV CONNECTED');
  else if (data.discovery === 'error' || data.discovery === 'not-found') setPill('error', 'NOT CONNECTED');
  else setPill('pending', 'ENTER TV IP');

  const releaseReady = Boolean(data.releaseReady);
  $('releaseName').textContent = releaseReady ? 'PSP TV Port ' + (data.release?.version || '') : 'Signed app package';
  $('releaseMeta').textContent = releaseReady ? 'Samsung-signed · SHA-256 checked before install' : (data.releaseMessage || 'Waiting for signed release…');
  $('releaseState').textContent = releaseReady ? 'READY' : 'WAITING';
  $('releaseState').className = 'release-state' + (releaseReady ? ' ready' : ' error');

  $('connectButton').disabled = connecting || installing;
  $('connectButton').textContent = connecting ? 'CONNECTING…' : (ready ? 'RECONNECT TO TV' : 'CONNECT TO TV');
  if (data.install?.running) {
    installing = true;
    $('buttonLabel').textContent = 'INSTALLING…';
    $('installButton').disabled = true;
    renderProgress(data.install);
  } else if (data.install?.done) {
    installing = false;
    renderResult(data.install);
  } else {
    $('installButton').disabled = !(ready && releaseReady) || installing;
    $('buttonLabel').textContent = ready ? (releaseReady ? 'INSTALL THE APP' : 'SIGNED BUILD NOT READY') : 'CONNECT TO YOUR TV FIRST';
  }
}
async function refreshStatus() {
  if (polling) return;
  polling = true;
  try { renderStatus(await api('/api/status')); }
  catch (error) {
    setPill('error', 'SERVICE OFFLINE');
    $('deviceName').textContent = error.message;
    $('deviceMeta').textContent = 'Keep the Termux installer running.';
    $('installButton').disabled = true;
  } finally { polling = false; }
}
async function connectTv() {
  if (connecting || installing) return;
  const ip = $('tvIpInput').value.trim();
  if (!ip) {
    $('connectHint').textContent = 'Enter the Samsung TV IP address first.';
    $('tvIpInput').focus();
    return;
  }
  connecting = true;
  $('connectButton').disabled = true;
  $('connectButton').textContent = 'CONNECTING…';
  $('connectHint').textContent = 'Connecting to ' + ip + ':26101 and checking Samsung system information…';
  $('resultPanel').hidden = true;
  try {
    const data = await api('/api/connect', { method: 'POST', body: JSON.stringify({ ip }) });
    renderStatus(data);
    $('connectHint').textContent = 'TV connection verified. Signing-profile DUID is ready.';
  } catch (error) {
    setPill('error', 'CONNECTION FAILED');
    $('deviceName').textContent = error.message;
    $('deviceMeta').textContent = 'Check the TV IP, Developer Mode and host authorization.';
    $('duidValue').textContent = 'Waiting for TV';
    $('connectHint').textContent = error.message;
    $('installButton').disabled = true;
  } finally {
    connecting = false;
    $('connectButton').disabled = false;
    $('connectButton').textContent = 'CONNECT TO TV';
    await refreshStatus();
  }
}
async function installApp() {
  if (installing || !latestStatus?.device || !latestStatus?.releaseReady) return;
  installing = true;
  $('installButton').disabled = true;
  $('buttonLabel').textContent = 'INSTALLING…';
  $('resultPanel').hidden = true;
  renderProgress({ stage: 'device', percent: 2, message: 'Reconnecting to the selected TV IP…' });
  activateStep('stepDevice');
  const poll = setInterval(async () => {
    try {
      const data = await api('/api/status');
      if (data.install?.running || data.install?.done) renderStatus(data);
    } catch (_) {}
  }, 800);
  try {
    const result = await api('/api/install', { method: 'POST', body: '{}' });
    installing = false;
    renderResult(result.install);
  } catch (error) {
    installing = false;
    renderResult({ success: false, done: true, message: error.message });
  } finally {
    clearInterval(poll);
    await refreshStatus();
  }
}
$('connectButton').addEventListener('click', connectTv);
$('tvIpInput').addEventListener('keydown', event => { if (event.key === 'Enter') connectTv(); });
$('installButton').addEventListener('click', installApp);
refreshStatus();
setInterval(refreshStatus, 15000);
