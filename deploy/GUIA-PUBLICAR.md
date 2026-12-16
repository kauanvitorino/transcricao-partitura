# Como publicar a versão de teste e mandar o link

Objetivo: um endereço na internet onde outra pessoa abre, envia uma foto ou
PDF de partitura, transcreve, edita e ouve — sem instalar nada.

**Caminho escolhido: tudo num lugar só, no Hugging Face Spaces (grátis).**
A tela do app e o motor de leitura vão juntos num "Space" Docker. É uma
conta só, um envio só e um link só para mandar. (A alternativa tela no
Vercel/Netlify + motor no Hugging Face também está preparada na pasta
`frontend/`, mas dá dois cadastros e dois endereços; para avaliar, o
tudo-em-um ganha.)

## Passo a passo (uns 15 minutos, a maior parte esperando)

1. **Crie a conta gratuita** em https://huggingface.co/join
   (e-mail e senha, ou entrar com Google/GitHub). Confirme o e-mail.
2. **Crie o Space:** abra https://huggingface.co/new-space
   - *Space name:* `transcricao-partitura` (ou outro nome livre)
   - *License:* MIT
   - *Select the Space SDK:* **Docker** → modelo **Blank**
   - *Space hardware:* **CPU basic · Free**
   - Visibilidade: **Public** (para a pessoa abrir sem conta)
   - Clique em **Create Space**.
3. **Envie os arquivos** da pasta `deploy/` para o Space. Dois jeitos:
   - **Pela página (sem instalar nada):** na aba **Files** do Space,
     *Add file → Upload files*, e arraste: `Dockerfile`, `README.md`,
     a pasta `backend/` e a pasta `frontend/` inteiras.
     Atenção: o `README.md` do Space é o que está em `deploy/README.md`
     (ele já traz a configuração do Space no topo).
   - **Pelo Git (se preferir):** clone o repositório do Space, copie o
     conteúdo de `deploy/` para dentro e dê `git push`. O Hugging Face
     pede um token de acesso (Settings → Access Tokens → New token,
     permissão *write*) no lugar da senha.
4. **Espere construir:** a aba **Logs** mostra a instalação (baixa o motor
   e os modelos; costuma levar de 5 a 15 minutos na primeira vez). Quando
   aparecer **Running**, o app está no ar.
5. **Pegue o link e mande:** o endereço é
   `https://SEU-USUARIO-transcricao-partitura.hf.space`
   (também aparece no botão de compartilhar do Space). É esse link que a
   pessoa abre no celular ou no PC.

## O que dizer para quem for testar

- Funciona com partitura **impressa**, foto reta e bem iluminada, ou PDF.
- A transcrição leva **1 a 2 minutos por página**; PDF de até 10 páginas.
- A leitura acerta a maioria das notas, mas erra: a edição existe para
  corrigir clicando na nota (setas do teclado mudam a altura).
- Tem player com marcador, estudo de violino e exportação MusicXML/MIDI.
- As transcrições da pessoa ficam salvas **no navegador dela**; a foto
  enviada é apagada do servidor ao fim da leitura.

## Limites honestos do plano gratuito

- **O Space dorme** depois de um tempo sem uso. A primeira abertura do
  dia mostra uma tela de "acordando" e pode levar alguns minutos; depois
  fica rápido. Avise a pessoa para não desistir na primeira tela.
- **CPU compartilhada e fraca:** uma transcrição por vez rende bem; se
  duas pessoas enviarem ao mesmo tempo, uma espera a outra.
- Sem garantia de disponibilidade: é ambiente de avaliação, não produto.
  Não coloque nada sigiloso; quem tiver o link pode usar.
- Se um dia quiser uso sério, o mesmo pacote roda num servidor pago
  qualquer (é um Docker comum, porta 7860) sem mudar o código.

## Como tirar do ar

No Space: **Settings → Delete this Space**. Ou mude a visibilidade para
**Private** se quiser só pausar o acesso público. Apagar o Space apaga o
app e o link deixa de funcionar na hora.

## Rodar no seu PC (opcional, para mexer no código)

```bash
cd deploy
python -m venv .venv && .venv/Scripts/pip install -r backend/requirements.txt
.venv/Scripts/python backend/app.py
# abra http://localhost:7860
```

(No Windows, `Scripts`; no Linux/Mac, `bin`.)
