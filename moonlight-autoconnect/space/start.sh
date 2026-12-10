#!/usr/bin/env bash
set -u
mkdir -p /tmp/runtime-stream
chmod 700 /tmp/runtime-stream
chown stream:stream /tmp/runtime-stream

Xvfb :0 -screen 0 1280x720x24 -ac +extension RANDR >/tmp/xvfb.log 2>&1 &
sleep 2

su - stream -c 'DISPLAY=:0 XDG_RUNTIME_DIR=/tmp/runtime-stream dbus-run-session -- startxfce4' >/tmp/xfce.log 2>&1 &
sleep 4

x11vnc -display :0 -forever -shared -nopw -localhost -rfbport 5900 >/tmp/x11vnc.log 2>&1 &
websockify --web=/usr/share/novnc 6080 127.0.0.1:5900 >/tmp/websockify.log 2>&1 &

su - stream -c 'DISPLAY=:0 XDG_RUNTIME_DIR=/tmp/runtime-stream sunshine' >/tmp/sunshine.log 2>&1 &
python3 /app/status.py >/tmp/status.log 2>&1 &

exec nginx -g 'daemon off;'
