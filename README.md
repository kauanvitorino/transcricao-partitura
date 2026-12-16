# Transcrição de Partitura por Foto — Protótipo Fase 1

Foto de partitura impressa → inteligência (OMR) transcreve → partitura
editável na tela → exporta MusicXML/MIDI.

## Motor

- **homr 1.0.0** (OMR aberto, modelos ONNX rodando em CPU via onnxruntime).
- Testado em 15/12/2026 com a página do Hino 1 do Guia Musical
  (arranjo a 4 vozes): leu as 4 pautas, 11 compassos por voz, título,
  tonalidade de Mi bemol maior, 4/4, dinâmicas (mp/mf), vírgulas de
  respiração e fermatas. Tempo: ~45 s a 1 min 50 s por página nesta VM.
- oemer foi testado e descartado: dependências antigas incompatíveis com
  Python 3.12 / onnxruntime atual.

## Como rodar o motor

```bash
python3 -m venv venv-homr
TMPDIR=$PWD/tmp ./venv-homr/bin/pip install -r requirements.txt
mkdir -p tmp
./venv-homr/bin/python transcrever.py exemplos/hino-1-exemplo.png saida.musicxml
```

`transcrever.py` imprime JSON (`{"ok": true, ...}`) e, com `--apagar`,
remove a imagem de entrada ao final (fotos do usuário são temporárias).

> Nesta VM o `/tmp` tem só 512 MB; por isso `TMPDIR` aponta para
> `~/workspace/omr-app/tmp`. No seu PC isso não é necessário.

## Abrir no VS Code

1. Clone o repositório privado e abra a pasta no VS Code.
2. Crie o ambiente: `python -m venv venv-homr` e instale
   `pip install -r requirements.txt` (Windows: `venv-homr\Scripts\pip`).
3. Selecione o interpretador `venv-homr` no VS Code
   (Ctrl+Shift+P → "Python: Select Interpreter").
4. Rode `transcrever.py` com uma imagem de exemplo da pasta `exemplos/`.

## Limites honestos da fase 1

- Funciona com partitura **impressa** e foto reta, bem iluminada.
  Manuscrita é fase futura.
- A leitura acerta a maioria das notas, mas erra: por isso a edição
  nota a nota existe. Confira sempre contra o original.
- Dinâmicas e articulações vêm quando o motor reconhece; nem sempre.
- Uma página por vez; sistemas muito densos podem confundir o motor.

## Estrutura

- `transcrever.py` — wrapper do motor (imagem → MusicXML, JSON no stdout)
- `requirements.txt` — dependências do motor
- `exemplos/` — imagem de exemplo + MusicXML transcrito dela
- `app/` — código do aplicativo web (interface e edição)

## Aplicativo (fase 1) — como funciona

O app é um Space do Muse (React + ações TypeScript). O código dele está
em `app/` (cópia do Space `transcricao-de-partitura`), organizado para
abrir no VS Code:

- `app/client/src/App.tsx` — interface em português: enviar foto,
  transcrever, editar, exportar.
- `app/client/src/musicxml.ts` — edição do MusicXML (altura, figura,
  armadura, dinâmicas) e geração do MIDI.
- `app/client/src/verovio.ts` — desenho da partitura (Verovio) e o mapa
  clique → nota, conferido nota a nota antes de confiar no clique.
- `app/server/src/actions.ts` — ações do servidor: iniciar/status/concluir
  transcrição, salvar e listar partituras.
- `app/client/src/assets/` — exemplo embutido (imagem + MusicXML do Hino 1).

Fluxo da transcrição: a ação guarda a foto como blob temporário e dispara
uma tarefa do agente do Muse, que roda `transcrever.py` (homr) nesta
máquina e devolve o MusicXML pela ação `concluirTranscricao`; a foto é
apagada ao concluir. Isso porque as ações do Space rodam em sandbox, sem
acesso ao motor instalado. A tela consulta o status a cada 4 segundos e
abre o resultado sozinha.

Edição disponível: clicar na nota (ou Anterior/Próxima), subir/descer
semitom, grau e oitava, trocar a figura e o ponto, transformar em pausa
e vice-versa, ouvir a nota, trocar a armadura de clave (sem transpor),
editar/excluir/adicionar dinâmicas, desfazer, zoom, título editável,
salvamento automático e exportação MusicXML/MIDI.

## GitHub Pages (tela do app no navegador)

A pasta `docs/` é a versão estática do app (transcrever foto/PDF,
edição, player com fermata 4×, estudo essencial e exportação),
pronta para o GitHub Pages.

**Como ativar:** no repositório, **Settings → Pages → Build and
deployment → Deploy from a branch → Branch: `main`, pasta `/docs` →
Save**. Em 1–2 minutos a tela abre em
<https://kauanvitorino.github.io/transcricao-partitura/>.

O Pages só serve a tela: quem transcreve é o motor (homr) rodando
num servidor. Publique o motor no Hugging Face Spaces seguindo
[`deploy/GUIA-PUBLICAR.md`](deploy/GUIA-PUBLICAR.md) e coloque o
endereço do Space em [`docs/config.js`](docs/config.js)
(`window.API_BASE`, sem barra no fim). Sem isso, a página abre e o
exemplo do Hino 1 funciona (edição, player, estudo e exportação),
mas transcrever foto/PDF mostra um aviso pedindo a configuração.
