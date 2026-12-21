FROM node:24-trixie-slim AS downloads
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl
COPY fetch.sh /fetch.sh
RUN sh /fetch.sh

FROM node:24-trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    bash build-essential ca-certificates curl gh git jq openssh-client openssh-server procps rsync xz-utils \
    libfreetype6 libfontconfig1 libxext6 libxi6 libxrender1 libxtst6 \
    python3 python3-pip python3-venv ripgrep tini unzip util-linux \
    && rm -rf /var/lib/apt/lists/* \
    && rm -f /etc/ssh/ssh_host_* \
    && usermod -p '*' -l coder -d /data/home -s /bin/bash node && groupmod -n coder node
COPY --from=downloads /opt/seed /opt/seed
COPY --from=downloads /usr/local/bin/cloudflared /usr/local/bin/
COPY config.yaml /opt/config.yaml
COPY app /opt/app
RUN install -m 0644 /opt/app/profile.sh /etc/profile.d/ha-t3.sh \
    && install -m 0755 /opt/app/ha-config /usr/local/bin/ha-config \
    && install -d -m 0700 -g coder /ha /ha-live
ENTRYPOINT ["/usr/bin/tini", "--", "/bin/sh", "/opt/app/start.sh"]
