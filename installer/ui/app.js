const $ = id => document.getElementById(id);
let connectedSerial = null;
async function request(url, body) {
  const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: body ? {'Content-Type':'application/json'} : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json();
  if (!r.ok || data.ok === false) throw new Error(data.error || 'Request failed');
  return data;
}
async function refresh() {
  $('deviceStatus').textContent = 'Scanning SDB devices…';
  try {
    const data = await request('/api/status');
    const select = $('devices'); select.innerHTML = '<option value="">Select detected TV</option>';
    data.devices.forEach(d => { const o = document.createElement('option'); o.value = d.serial; o.textContent = d.serial + ' (' + d.state + ')'; select.appendChild(o); });
    $('deviceStatus').textContent = data.devices.length ? data.devices.length + ' authorized device(s) detected.' : 'No authorized TV found. Check SDB connection and Developer Mode.';
  } catch (e) { $('deviceStatus').textContent = e.message; }
}
$('refresh').onclick = refresh;
$('connect').onclick = async () => {
  const serial = $('devices').value;
  if (!serial) return $('deviceStatus').textContent = 'Select a detected TV first.';
  $('deviceStatus').textContent = 'Connecting…';
  try {
    const data = await request('/api/connect', {serial});
    connectedSerial = serial;
    $('deviceStatus').textContent = 'Connected: ' + serial;
    $('duid').textContent = data.duid ? 'DUID: ' + data.duid : 'DUID could not be read (installation can still be attempted with a pre-signed WGT).';
  } catch (e) { connectedSerial = null; $('deviceStatus').textContent = e.message; }
};
$('install').onclick = async () => {
  const file = $('wgt').files[0];
  if (!connectedSerial) return $('result').textContent = 'Connect to the TV first.';
  if (!file || !file.name.toLowerCase().endsWith('.wgt')) return $('result').textContent = 'Choose a .wgt file.';
  if (file.size > 300 * 1024 * 1024) return $('result').textContent = 'WGT exceeds 300 MB.';
  $('result').textContent = 'Reading and transferring package…';
  try {
    const data = await new Promise((resolve,reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(',')[1]); reader.onerror = reject; reader.readAsDataURL(file); });
    const result = await request('/api/install', {serial: connectedSerial, filename: file.name, data});
    $('result').textContent = 'TV installer response: ' + result.output;
  } catch (e) { $('result').textContent = 'Installation failed: ' + e.message; }
};
refresh();
