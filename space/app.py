import ipaddress
import re
import gradio as gr

CSS = """
.gradio-container {max-width: 1000px !important; margin: auto !important}
#hero {padding: 26px; border-radius: 18px; background: linear-gradient(135deg,#172554,#312e81); color:white}
#hero h1 {font-size: clamp(30px,5vw,44px); margin:0 0 8px}
.small {opacity:.78; font-size:.92rem}
"""

def prepare_connection(host, method):
    host = (host or "").strip()
    if not host:
        return "### Add your host address", "Enter the IP address or DNS name of the PC running Steam or Sunshine."
    candidate = host.strip("[]")
    try:
        ipaddress.ip_address(candidate)
    except ValueError:
        valid_dns = (
            len(candidate) <= 253
            and re.fullmatch(
                r"(?=.{1,253}$)([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)(\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*",
                candidate,
            )
        )
        if not valid_dns:
            return "### Invalid host address", "Enter a valid IP address or DNS hostname, without a URL, path, or credentials."

    if method == "Moonlight + Sunshine":
        details = f"""**Host address:** `{candidate}`

1. Make sure Sunshine is running on the host PC.
2. Open Moonlight on Android and add this host.
3. Enter the pairing PIN in Sunshine's web UI on the host.
4. Launch Desktop or Steam from Moonlight."""
    else:
        details = f"""**Host address:** `{candidate}`

1. Make sure Steam is running on the host PC.
2. Enable **Settings → Remote Play** in Steam.
3. Open Steam Link on Android and select the host.
4. Confirm the pairing PIN on the host PC."""
    return "### Connection steps prepared", details + "\n\nThis dashboard validates the address format only; it cannot test whether your PC is online or reachable."

with gr.Blocks(title="CloudDeck PC", theme=gr.themes.Soft(), css=CSS) as demo:
    gr.HTML("""
    <div id="hero">
      <h1>☁️ CloudDeck PC</h1>
      <div>Stream your real PC to Android with Steam Link or Moonlight.</div>
      <p class="small">Mobile-first connection dashboard · No gaming host is included</p>
    </div>
    """)
    with gr.Row():
        with gr.Column():
            gr.Markdown("## Connect to your PC")
            gr.Markdown("Your PC must already be powered on and running Steam or Sunshine.")
            host = gr.Textbox(label="PC IP address / hostname", placeholder="Example: 192.168.1.50")
            method = gr.Radio(
                ["Steam Link", "Moonlight + Sunshine"],
                value="Steam Link",
                label="Streaming method",
            )
            submit = gr.Button("Prepare connection", variant="primary")
            status = gr.Markdown("### Ready\nEnter the address of your host PC.")
            output = gr.Markdown()
            submit.click(prepare_connection, inputs=[host, method], outputs=[status, output])
        with gr.Column():
            gr.Markdown("## Android apps")
            gr.Markdown("[Get Steam Link on Google Play](https://play.google.com/store/apps/details?id=com.valvesoftware.steamlink)")
            gr.Markdown("[Get Moonlight on Google Play](https://play.google.com/store/apps/details?id=com.limelight)")
            gr.Markdown("## Host software")
            gr.Markdown("[Steam Remote Play](https://store.steampowered.com/remoteplay/)")
            gr.Markdown("[Sunshine documentation](https://docs.lizardbyte.dev/projects/sunshine/latest/)")
            gr.Markdown("## Network")
            gr.Markdown("On home Wi-Fi, connect the phone and PC to the same network. For remote access, use a private VPN such as Tailscale or WireGuard. Do not expose admin panels or streaming ports directly to the public internet.")
    gr.Markdown("---")
    gr.Markdown("## What this Space does — and does not do")
    gr.Markdown(
        "This Space hosts a web dashboard and setup guide only. It does **not** create a Windows/Linux cloud PC, "
        "provide persistent GPU compute, install Steam, or stream games by itself. Hugging Face ZeroGPU is "
        "request-based GPU compute for supported workloads, not a persistent gaming VM. A separate PC or "
        "graphics-capable cloud VM is required."
    )
    gr.Markdown("<div class='small'>CloudDeck PC · Never enter passwords, access tokens, pairing PINs, or private keys here.</div>")

if __name__ == "__main__":
    demo.launch()
