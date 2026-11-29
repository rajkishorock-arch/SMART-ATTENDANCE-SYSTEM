FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

# System packages needed by OpenCV headless + in-container Redis cache
RUN apt-get update && apt-get install -y --no-install-recommends \
    redis-server \
    libglib2.0-0 \
    libgl1 \
    libgomp1 \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Non-root container user (UID 1000)
RUN useradd -m -u 1000 user
WORKDIR /home/user/app

COPY --chown=user backend/requirements.txt /home/user/app/requirements.txt
RUN pip install --upgrade pip && pip install -r /home/user/app/requirements.txt

COPY --chown=user backend/ /home/user/app/
RUN mkdir -p /home/user/app/models /home/user/app/data /home/user/app/uploads /home/user/app/backups \
    && sed -i 's/\r$//' /home/user/app/start.sh \
    && chmod +x /home/user/app/start.sh \
    && chown -R user:user /home/user/app

USER user
ENV HOME=/home/user \
    PATH=/home/user/.local/bin:$PATH \
    PYTHONPATH=/home/user/app

# Pre-download YuNet & SFace ONNX weights into the image for 0s model startup
RUN python -c "from app.face_utils import download_onnx_models; download_onnx_models()"

EXPOSE 7860

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT:-7860}/api/v1/health/ping" || exit 1

CMD ["/home/user/app/start.sh"]
