#!/usr/bin/env python3
"""Backend da versão de teste do Transcrição de Partitura.

FastAPI: recebe imagem de partitura, roda o motor homr (OMR) e devolve
MusicXML. Serve também o frontend estático (pasta ../frontend), para o
teste inteiro viver num endereço só (Hugging Face Spaces, Docker).

Endpoints:
  GET  /api/saude       -> {"ok": true}
  POST /api/transcrever -> multipart, campo "imagem"
                           {"ok": true, "musicxml": "...", "titulo": "..."}
                           {"ok": false, "erro": "..."}
"""
import os
import shutil
import subprocess
import tempfile

from fastapi import FastAPI, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

BASE = os.path.dirname(os.path.abspath(__file__))
FRONTEND = os.path.join(BASE, "..", "frontend")
# No Docker/HF o homr está no PATH; localmente pode apontar HOMR_BIN.
HOMR = os.environ.get("HOMR_BIN") or shutil.which("homr") or "homr"
LIMITE_BYTES = 25 * 1024 * 1024  # 25 MB por imagem/página
TIMEOUT_S = 900

app = FastAPI(title="Transcrição de Partitura — teste")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # versão de teste pública; sem dados pessoais
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


@app.get("/api/saude")
def saude():
    return {"ok": True, "motor": "homr"}


@app.post("/api/transcrever")
async def transcrever(imagem: UploadFile = File(...)):
    dados = await imagem.read()
    if not dados:
        return JSONResponse({"ok": False, "erro": "Arquivo vazio."}, status_code=400)
    if len(dados) > LIMITE_BYTES:
        return JSONResponse(
            {"ok": False, "erro": "Imagem acima de 25 MB. Envie uma foto menor."},
            status_code=413,
        )
    ext = os.path.splitext(imagem.filename or "")[1].lower()
    if ext not in {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}:
        ext = ".png"
    # Imagem temporária: apagada ao sair do bloco (foto do visitante não fica).
    with tempfile.TemporaryDirectory() as tmp:
        caminho = os.path.join(tmp, "partitura" + ext)
        with open(caminho, "wb") as f:
            f.write(dados)
        try:
            proc = subprocess.run(
                [HOMR, caminho], capture_output=True, text=True, timeout=TIMEOUT_S
            )
        except subprocess.TimeoutExpired:
            return JSONResponse(
                {"ok": False, "erro": "A transcrição demorou demais e foi interrompida."},
                status_code=504,
            )
        except FileNotFoundError:
            return JSONResponse(
                {"ok": False, "erro": "Motor de leitura não encontrado no servidor."},
                status_code=500,
            )
        saida = os.path.join(tmp, "partitura.musicxml")
        if proc.returncode != 0 or not os.path.isfile(saida):
            return JSONResponse(
                {
                    "ok": False,
                    "erro": "O motor não conseguiu ler esta imagem. "
                    "Tente foto reta, bem iluminada, só da partitura impressa.",
                },
                status_code=422,
            )
        with open(saida, encoding="utf-8") as f:
            musicxml = f.read()
        titulo = ""
        for linha in (proc.stdout or "").splitlines():
            if linha.startswith("Found title:"):
                titulo = linha.split(":", 1)[1].strip()
        return {"ok": True, "musicxml": musicxml, "titulo": titulo}


# Frontend por último: "/" serve a tela do app.
if os.path.isdir(FRONTEND):
    app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="frontend")

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "7860")))
