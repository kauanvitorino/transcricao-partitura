/* ============================================================
   CONFIGURAÇÃO DO MOTOR DE TRANSCRIÇÃO (GitHub Pages)
   ------------------------------------------------------------
   O GitHub Pages só serve a tela do app. Quem transcreve a
   foto/PDF é o servidor do motor (homr), publicado no
   Hugging Face Spaces (veja deploy/GUIA-PUBLICAR.md).

   Depois de publicar o motor, troque o valor abaixo pelo
   endereço do seu Space, SEM barra no fim. Exemplo:
     window.API_BASE = 'https://kauanvitorino-transcricao-partitura.hf.space';

   Enquanto estiver com o valor de exemplo abaixo, a tela
   abre normalmente e o exemplo do Hino 1 funciona (edição,
   player, estudo e exportação), mas transcrever foto/PDF
   mostra um aviso pedindo esta configuração.
   ============================================================ */
window.API_BASE = 'https://SEU-USUARIO-transcricao-partitura.hf.space';
