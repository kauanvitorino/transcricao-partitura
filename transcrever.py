#!/usr/bin/env python3
"""Transcreve foto/imagem de partitura impressa para MusicXML usando o homr (OMR).

Uso:
    python transcrever.py <imagem> [saida.musicxml]

Imprime no stdout um JSON: {"ok": true, "musicxml": "<...>", "titulo": "..."}
ou {"ok": false, "erro": "..."} em caso de falha.
A imagem de entrada é apagada ao final se --apagar for passado (fotos do
usuário são temporárias).
"""
import json
import os
import subprocess
import sys
import tempfile

BASE = os.path.dirname(os.path.abspath(__file__))
HOMR = os.path.join(BASE, "venv-homr", "bin", "homr")


def transcrever(caminho_imagem: str) -> dict:
    if not os.path.isfile(caminho_imagem):
        return {"ok": False, "erro": f"Imagem não encontrada: {caminho_imagem}"}
    with tempfile.TemporaryDirectory(dir=os.path.join(BASE, "tmp")) as tmp:
        # homr escreve <nome>.musicxml ao lado da imagem; copiamos para tmp
        import shutil

        ext = os.path.splitext(caminho_imagem)[1].lower() or ".png"
        copia = os.path.join(tmp, "partitura" + ext)
        shutil.copyfile(caminho_imagem, copia)
        env = dict(os.environ, TMPDIR=os.path.join(BASE, "tmp"))
        try:
            proc = subprocess.run(
                [HOMR, copia],
                capture_output=True,
                text=True,
                timeout=900,
                env=env,
            )
        except subprocess.TimeoutExpired:
            return {"ok": False, "erro": "A transcrição demorou demais e foi interrompida."}
        saida = os.path.join(tmp, "partitura.musicxml")
        if proc.returncode != 0 or not os.path.isfile(saida):
            detalhe = (proc.stderr or proc.stdout or "").strip().splitlines()
            return {
                "ok": False,
                "erro": "O motor não conseguiu ler esta imagem. "
                "Tente foto reta, bem iluminada, só da partitura impressa. "
                + (detalhe[-1] if detalhe else ""),
            }
        with open(saida, encoding="utf-8") as f:
            musicxml = f.read()
        titulo = ""
        for linha in (proc.stdout or "").splitlines():
            if linha.startswith("Found title:"):
                titulo = linha.split(":", 1)[1].strip()
        return {"ok": True, "musicxml": musicxml, "titulo": titulo}


if __name__ == "__main__":
    apagar = "--apagar" in sys.argv
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args:
        print(json.dumps({"ok": False, "erro": "Informe o caminho da imagem."}))
        sys.exit(1)
    resultado = transcrever(args[0])
    if apagar:
        try:
            os.remove(args[0])
        except OSError:
            pass
    if len(args) > 1 and resultado.get("ok"):
        with open(args[1], "w", encoding="utf-8") as f:
            f.write(resultado["musicxml"])
        resultado = {k: v for k, v in resultado.items() if k != "musicxml"}
        resultado["arquivo"] = args[1]
    print(json.dumps(resultado, ensure_ascii=False))
