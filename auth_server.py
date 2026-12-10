import os
import secrets

from authlib.integrations.flask_client import OAuth
from flask import Flask, abort, redirect, render_template_string, session, url_for
from werkzeug.middleware.proxy_fix import ProxyFix

ALLOWED_USER = os.getenv("HF_OAUTH_ALLOWED_USER", "Earthaioa").strip().lower()
SPACE_HOST = os.getenv("SPACE_HOST", "").strip()
PROVIDER = os.getenv("OPENID_PROVIDER_URL", "").rstrip("/")
CLIENT_ID = os.getenv("OAUTH_CLIENT_ID", "").strip()
CLIENT_SECRET = os.getenv("OAUTH_CLIENT_SECRET", "").strip() or None

app = Flask(__name__)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)
app.secret_key = os.getenv("SPACE_SIGNING_SECRET") or secrets.token_hex(32)
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SECURE=True,
    SESSION_COOKIE_SAMESITE="Lax",
    PERMANENT_SESSION_LIFETIME=480 * 60,
)

oauth = OAuth(app)
if PROVIDER and CLIENT_ID:
    oauth.register(
        name="huggingface",
        server_metadata_url=f"{PROVIDER}/.well-known/openid-configuration",
        client_id=CLIENT_ID,
        client_secret=CLIENT_SECRET,
        client_kwargs={"scope": "openid profile"},
    )

LOGIN_PAGE = """<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CloudDeck sign in</title><style>
:root{color-scheme:dark}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#101827;color:#eef2ff;font:16px system-ui}
main{max-width:420px;margin:24px;padding:32px;border:1px solid #334155;border-radius:18px;background:#172338}
h1{margin-top:0}p{color:#bdc9dd;line-height:1.55}.btn{display:block;margin-top:24px;padding:14px 18px;text-align:center;background:#f1f5f9;color:#111827;text-decoration:none;font-weight:700;border-radius:12px}
small{display:block;margin-top:18px;color:#94a3b8}</style></head><body><main>
<h1>CloudDeck Ubuntu Desktop</h1><p>Sign in with the authorized Hugging Face account to open your desktop.</p>
<a class="btn" href="/login/start" target="_top" rel="noopener">Sign in with Hugging Face</a>
<small>Only the Space owner account is allowed.</small></main></body></html>"""

@app.get("/healthz")
def healthz():
    return {"status": "ok"}, 200

@app.get("/login")
def login():
    return render_template_string(LOGIN_PAGE)

@app.get("/login/start")
def login_start():
    if not (PROVIDER and CLIENT_ID):
        abort(503, "Hugging Face OAuth is not configured; check hf_oauth: true in README metadata.")
    callback = f"https://{SPACE_HOST}/oauth/callback" if SPACE_HOST else url_for("oauth_callback", _external=True)
    return oauth.huggingface.authorize_redirect(callback)

@app.get("/oauth/callback")
def oauth_callback():
    if not (PROVIDER and CLIENT_ID):
        abort(503, "Hugging Face OAuth is not configured.")
    token = oauth.huggingface.authorize_access_token()
    user = token.get("userinfo") or oauth.huggingface.userinfo(token=token)
    username = (user.get("preferred_username") or user.get("nickname") or user.get("name") or "").strip().lower()
    if username != ALLOWED_USER:
        session.clear()
        abort(403, "This Hugging Face account is not authorized for this desktop.")
    session.clear()
    session["hf_username"] = username
    session.permanent = True
    return redirect("/")

@app.get("/auth/check")
def auth_check():
    if session.get("hf_username") == ALLOWED_USER:
        return "", 204
    return "", 401

@app.get("/logout")
def logout():
    session.clear()
    return redirect("/login")
