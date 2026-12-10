FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive DISPLAY=:1 HOME=/home/desktop

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl wget xz-utils \
    xfce4 xfce4-goodies xfce4-terminal thunar mousepad \
    dbus-x11 xvfb x11vnc novnc websockify nginx supervisor \
    sudo \
    fonts-dejavu-core fonts-liberation fonts-noto-color-emoji \
    libgtk-3-0t64 libdbus-glib-1-2 libatk1.0-0t64 libatk-bridge2.0-0t64 libcups2t64 libx11-xcb1 libxtst6 libnss3 \
    libasound2t64 libgbm1 libxkbcommon0 libxcomposite1 libxdamage1 libxrandr2 \
    procps iproute2 net-tools \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL "https://download.mozilla.org/?product=firefox-latest&os=linux64&lang=en-US" -o /tmp/firefox.tar.xz \
    && tar -xJf /tmp/firefox.tar.xz -C /opt \
    && ln -sf /opt/firefox/firefox /usr/local/bin/firefox \
    && rm -f /tmp/firefox.tar.xz \
    && mkdir -p /usr/share/applications \
    && printf '%s\\n' '[Desktop Entry]' 'Name=Firefox' 'Exec=/usr/local/bin/firefox %u' 'Icon=firefox' 'Type=Application' 'Categories=Network;WebBrowser;' > /usr/share/applications/firefox.desktop

RUN useradd -m -s /bin/bash desktop \
    && usermod -aG sudo desktop \
    && printf '%s\\n' 'desktop ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/desktop \
    && chmod 0440 /etc/sudoers.d/desktop \
    && mkdir -p /home/desktop/Desktop \
    && cp /usr/share/applications/firefox.desktop /home/desktop/Desktop/Firefox.desktop \
    && chmod +x /home/desktop/Desktop/Firefox.desktop \
    && chown -R desktop:desktop /home/desktop

RUN rm -f /etc/nginx/sites-enabled/default \
    && ln -s /etc/nginx/sites-available/default /etc/nginx/sites-enabled/default

COPY nginx.conf /etc/nginx/sites-available/default
COPY supervisord.conf /etc/supervisor/conf.d/clouddeck.conf

EXPOSE 7860
CMD ["/usr/bin/supervisord", "-n", "-c", "/etc/supervisor/supervisord.conf"]
