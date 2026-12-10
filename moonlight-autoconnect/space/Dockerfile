FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive
ENV DISPLAY=:0
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl dbus-x11 xfce4 xfce4-terminal \
    xvfb x11vnc novnc websockify nginx python3 procps iproute2 \
    x11-xserver-utils xauth xdotool mesa-utils \
    libgl1 libx11-6 libxfixes3 libxrandr2 libxtst6 libxcb1 \
    libxcb-shm0 libxcb-xfixes0 libxcb-randr0 libxkbcommon0 \
    libcap2-bin ffmpeg \
    && curl -1sLf 'https://dl.cloudsmith.io/public/lizardbyte/stable/cfg/setup/bash.deb.sh' | bash \
    && apt-get update && apt-get install -y --no-install-recommends sunshine \
    && useradd -m -s /bin/bash stream \
    && mkdir -p /var/www/html /tmp/runtime-stream /home/stream/.config/sunshine \
    && chown -R stream:stream /tmp/runtime-stream /home/stream \
    && rm -rf /var/lib/apt/lists/*

COPY index.html /var/www/html/index.html
COPY nginx.conf /etc/nginx/nginx.conf
COPY status.py /app/status.py
COPY start.sh /usr/local/bin/start.sh
RUN chmod +x /usr/local/bin/start.sh

EXPOSE 7860
CMD ["/usr/local/bin/start.sh"]
