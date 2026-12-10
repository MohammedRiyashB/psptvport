from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

PAGE = r"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Moonlight AutoConnect</title>
<style>
:root{color-scheme:dark;font-family:system-ui,Arial;background:#0b1020;color:#eef2ff}*{box-sizing:border-box}
body{margin:0;background:radial-gradient(circle at 10% 0%,#26346a 0,#0b1020 42%);min-height:100vh}
main{max-width:850px;margin:auto;padding:28px 18px 56px}.hero,.card{background:#151d33;border:1px solid #293653;border-radius:18px;padding:22px;margin:14px 0}
h1{font-size:clamp(28px,6vw,44px);margin:0 0 8px}.muted{color:#aab6d3;line-height:1.55}.tag{display:inline-block;border-radius:999px;background:#203e37;color:#8cf0c0;padding:6px 11px;font-size:12px}
button{border:0;border-radius:10px;background:#8097ff;color:#071024;padding:12px 15px;font-weight:700;cursor:pointer}
input{width:100%;padding:14px;border-radius:10px;border:1px solid #425274;background:#0b1328;color:white;font-size:17px;margin:8px 0 12px}
code,pre{background:#080e1d;border:1px solid #283653;border-radius:10px;padding:12px;display:block;white-space:pre-wrap;overflow-wrap:anywhere;color:#b8d5ff}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}.port{padding:12px;border:1px solid #33415f;border-radius:12px}
.small{font-size:13px;color:#aab6d3}ol{line-height:1.8;padding-left:22px}a{color:#aebeff}
</style></head><body><main>
<section class="hero"><span class="tag">HOST SETUP ASSISTANT</span><h1>🌙 Moonlight AutoConnect</h1>
<p class="muted">Prepare your Windows VPS as a Sunshine host, then add it in Moonlight. This dashboard does not relay your stream or collect your credentials.</p></section>
<section class="card"><h2>1. Install Sunshine on Windows</h2>
<p class="muted">Open PowerShell as Administrator and run this one command:</p>
<pre id="cmd">iwr -useb https://raw.githubusercontent.com/MohammedRiyashB/psptvport/main/moonlight-autoconnect/install.ps1 | iex</pre>
<button onclick="copy('cmd')">Copy install command</button>
<p class="small">Downloads the official LizardByte Windows x64 MSI, verifies its release digest when available, and adds Sunshine streaming firewall rules. It does not open RDP or the Sunshine admin page to the internet.</p></section>
<section class="card"><h2>2. Host address</h2><label for="host">Enter the public IP printed by the installer</label><input id="host" placeholder="e.g. 88.86.117.130" inputmode="decimal">
<button onclick="copyHost()">Copy host IP</button><p class="small">The IP field stays in this browser tab; it is not sent to this dashboard.</p></section>
<section class="card"><h2>3. Pair in Moonlight</h2><ol>
<li>On Windows, open https://localhost:47990 and create a strong Sunshine admin login.</li>
<li>In Moonlight, choose Add PC and enter the public IP above.</li>
<li>Select the host and choose Pair. Moonlight displays a PIN.</li>
<li>On Windows Sunshine, open PIN, enter that PIN, and submit. Pairing is normally needed once.</li>
<li>Choose Desktop in Moonlight to stream the Windows desktop.</li></ol></section>
<section class="card"><h2>4. Required network ports</h2><div class="grid">
<div class="port"><b>TCP</b><p>47984, 47989, 48010</p></div><div class="port"><b>UDP</b><p>47998, 47999, 48000, 48002, 48010</p></div></div>
<p class="small">Allow these in Windows Firewall and your VPS provider firewall/security group. Keep TCP 47990 (Sunshine admin UI) private.</p></section>
<section class="card"><h2>Important</h2><ul class="muted">
<li>Hugging Face cannot open AppOnFly VPS ports or bypass provider NAT/firewall.</li>
<li>If AppOnFly blocks inbound streaming ports, direct public-IP Moonlight will not connect; use a supported mesh VPN on both host and client instead.</li>
<li>The VPS needs an interactive desktop/display and a usable video encoder. CPU-only streaming may be slow.</li>
<li>Samsung Tizen needs a compatible Moonlight Tizen client installed separately.</li></ul>
<p><a href="https://github.com/LizardByte/Sunshine" target="_blank" rel="noreferrer">Official Sunshine</a> · <a href="https://github.com/moonlight-stream/moonlight-docs/wiki/Setup-Guide" target="_blank" rel="noreferrer">Moonlight setup guide</a></p></section>
</main><script>
function copy(id){navigator.clipboard.writeText(document.getElementById(id).innerText).then(()=>alert('Copied'))}
function copyHost(){const v=document.getElementById('host').value.trim();if(!v){alert('Enter the public IP first');return}navigator.clipboard.writeText(v).then(()=>alert('Copied'))}
</script></body></html>"""

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        # Hugging Face appends query parameters such as ?__theme=system.
        path = urlsplit(self.path).path
        if path == "/favicon.ico":
            self.send_response(204)
            self.end_headers()
            return
        if path == "/healthz":
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b"ok")
            return
        if path not in ("/", "/index.html"):
            self.send_response(404)
            self.end_headers()
            return
        data = PAGE.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, fmt, *args):
        print("%s - %s" % (self.address_string(), fmt % args), flush=True)

if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 7860), Handler).serve_forever()
