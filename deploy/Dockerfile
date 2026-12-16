# Versão de teste tudo-em-um: frontend + motor homr num endereço só.
# Pensado para o Hugging Face Spaces (SDK: Docker, CPU gratuita, porta 7860).
FROM python:3.12-slim

# Bibliotecas de sistema que o OpenCV headless pede.
RUN apt-get update && apt-get install -y --no-install-recommends \
        libglib2.0-0 libgl1 \
    && rm -rf /var/lib/apt/lists/*

# Usuário sem privilégio (exigência do Hugging Face Spaces).
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user \
    PATH=/home/user/.local/bin:$PATH \
    PORT=7860
WORKDIR /home/user/app

COPY --chown=user backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir --user -r requirements.txt

COPY --chown=user backend/ ./backend/
COPY --chown=user frontend/ ./frontend/

EXPOSE 7860
CMD ["python", "backend/app.py"]
