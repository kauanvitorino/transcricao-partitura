# Base de conhecimento — Transcrição de Partitura e base de partituras

Documento canônico do que foi construído e decidido no app **Transcrição de
Partitura** e na **base de partituras** que ele usa, para reutilizar nos
próximos projetos (Guia de Hinos, cifras para violão, acordes para teclado,
livro Guia Musical, planilha). Atualizado em 2026-12-18 (rodadas da tarde).

> **Regra de ouro de privacidade/direitos:** este documento e o repositório
> público contêm só **código e conhecimento**. A biblioteca das 486 peças
> (notas/MusicXML da coleção), letras de hinos e dados pessoais **não** vão
> para repositório ou link público sem a palavra do Kauan. Nunca reproduzir
> a poesia/letra dos hinos; analisar a poesia é permitido.

## 1. O que é o app

- Transcreve partitura de **foto ou PDF** (OMR, motor **homr**) e deixa a
  partitura aberta para **edição completa** e **reprodução**.
- PDF: miniaturas, escolha de até 10 páginas, transcrição página a página e
  junção numa partitura editável quando as vozes batem.
- Páginas: Transcrever, Minhas transcrições, Coleções, Hinário 5 (biblioteca),
  Edição (modos Tocar/Editar), Estudo de violino.
- **Coleções:** Hinário 5 é coleção permanente com as 486 peças; editar um
  hino cria cópia dentro da própria coleção marcada `✎ Editado` (original
  restaurável), sem poluir Minhas transcrições, que guarda só peças avulsas.
  O usuário cria coleções próprias (ex.: Vivaldi) e escolhe o destino ao
  transcrever. Excluir coleção devolve as peças a avulsas, não apaga.
- **Estudo de violino:** loop com metrônomo e andamento progressivo, drone de
  afinação, afinador de cordas soltas, destaque de voz, marcações de
  dedilhado/arcada/respiração, transposição, gravar pelo microfone e comparar,
  diário de estudo.
- Abrir o app **não** dispara nem retoma transcrição sozinho: trabalho
  pendente aparece só como aviso discreto Retomar/Descartar, com Cancelar
  durante uma leitura pedida pelo usuário.
- Busca por número na biblioteca espera 3 dígitos; filtrando após pausa só se
  parar em 1–2 dígitos. Filtros: ocasião (incl. "Jovens e menores" =
  hinos 431–480), expressão, fórmula de compasso, tonalidade.
- Exportações: MusicXML, MIDI, imprimir/salvar PDF; base inteira em
  **JSON + MusicXML** (ver §6).

## 2. A base de partituras (banco de dados)

### 2.1 Origem e correção

- A fonte estruturada original simplificava a coleção inteira: violoncelo só
  com o baixo, sem arcadas/arcos/ligaduras/rótulos, com dinâmica inventada.
- Correção: **leitura nota a nota das 486 peças** (480 hinos + 6 coros) pelo
  **Hinário Nº 5 de Cordas impresso**, pauta a pauta, em 25 lotes com
  checkpoint (2026-12-16/17), primeiro no app Guia de Hinos e depois
  propagada ao app de transcrição (2026-12-18), para as partituras servirem
  de **banco de dados para os próximos projetos**.
- O impresso de Cordas **prevalece** sobre fonte estruturada, PDF escaneado
  da internet e o que os apps desenhavam antes. Divergência não lida com
  segurança se **sinaliza**, nunca se chuta nem se declara revisada.

### 2.2 O que a base corrigida contém

- 4 partes (Violino 1 = soprano, Violino 2 = contralto, Viola = tenor,
  Violoncelo = **tenor dobrado como voz 2 + baixo** — no impresso são
  3 pautas: violinos soprano+contralto, viola tenor, violoncelo tenor+baixo).
  Tenor dobrado: ~35 mil notas de segunda voz.
- **12.044 arcadas**, sempre **acima da haste/cabeça** no desenho
  (`placement=above`); nunca no meio da haste.
- **Arcos de frase e ligaduras de valor ancorados por voz** (2.338 arcos e
  1.079 ligaduras auditados sem cruzamento de voz; ex.: hino 31 c.22, arco
  do baixo nas notas do baixo e do tenor dobrado nas dele).
- **Vírgulas de respiração** posição e tamanho (menor/maior) conferidos;
  feixes de colcheias/semicolcheias **separados** quando há fermata ou
  vírgula no meio do grupo.
- **Rótulos impressos**: andamento na unidade certa (denominador da fórmula),
  "Coro", "Final", asterisco nas 486.
- **Sem dinâmica inventada**: o impresso não traz dinâmica; a da fonte foi
  removida das 486. Hairpin/dinâmica só entra por edição do usuário.
- Acidentes de cortesia, barras de repetição/duplas/finais com casas
  (37 peças com ritornelo/casas), andamento do player convertido da unidade
  impressa (6/8 e 2/2 tocavam no dobro/metade).

### 2.3 Incertezas e divergências (só na principal)

- **6 divergências de soprano** não aplicadas, aguardando leitura dedicada:
  hinos **231, 233, 235, 248, 342 e 393** (no 393 a divergência foi
  confirmada no impresso, mas as alturas não eram legíveis com segurança).
- **52 incertezas** de leitura registradas por peça (âncoras, tamanho de
  vírgula, atribuição de voz), sem chute.
- No app, divergências/incertezas ficam marcadas **⚠/◐** na lista, no filtro
  **"Só conferir"** e dentro da partitura, para o Kauan arrumar.
- **A marca de incerteza fica só na partitura principal** (ver §4).

### 2.4 Formato e arquivos locais (fora do GitHub público)

Base corrigida reaproveitável em `~/workspace/guia-de-hinos/base-cordas/`:

- `indice.json` — 486 peças: número, nome da composição, compositor,
  bpm/faixa na unidade impressa, tonalidade, ocasiões, expressão, fórmula,
  nº de compassos.
- `notas.json` — por peça: `fifths`, `formula`, `din` (vazio), `partes`
  [4][compasso][nota], `barras`, `respiros`, `rotulos`.
  Nota: `[grau, alteração, oitava, duração, tipo, flags, deslocamento?]`,
  grau 0–6 = Dó..Si (−1 = pausa), duração em ticks (480 = semínima);
  flags incluem pausa, ligadura início/fim, fermata, respiração, ponto,
  acorde da própria voz, tercina, arcada baixo/cima, arco de frase
  início/fim, acidente de cortesia, segunda voz.
- `musicxml/` — 486 MusicXML (4 partes, tenor dobrado voz 2 do violoncelo);
  `musicxml-transcricao/` + `indice-transcricao.json` — versão propagada ao
  transcritor, com marca de revisão por peça.
- `lote-01…lote-25-*.md` — checkpoints da leitura; `relatorio-consolidado.md`
  — totais e pendências; `relatorio.json/csv` — por peça.
- Plano de propagação: `~/workspace/guia-de-hinos/plano-propagacao-material.md`.
  Ordem: corrigir a fonte uma vez, propagar para tudo (Guia de Hinos feito,
  transcritor feito; livro e planilha aguardam amostra e decisão sobre
  dinâmicas/hairpins gerados do livro).

## 3. Editor

Direção de UX (decidida pelo Kauan): **a partitura é a protagonista**, maior
área da tela; **toolbox vertical de ícones na lateral esquerda** estilo
CorelDRAW/Photoshop; painéis flutuantes só ao tocar; **nada de texto de
explicação nas telas**; cara de aplicação usável. O transcritor é a
**referência visual** — os outros apps se aproximam dele, não o contrário.

- **Modos separados:** **Tocar** (player, metrônomo, marcador, clique no
  compasso pula; sem toolbox) e **Editar** (só edição, sem player; toolbox
  completo). Alternância fixa no topo, lembra o último modo.
- **Zoom** nos dois modos: botões +/−, percentual volta a 100%, pinça no
  celular mantendo o foco; clique/seleção precisos em qualquer zoom.
- **Tudo editável:** nota, pausa, acorde, arcada, ligadura/arco, acidente
  (♭/♮/♯, incl. bequadro), ponto de aumento, fermata, vírgula de respiração,
  dinâmica, hairpin, staccato, tercina (2–7), junção de notas, barras e
  ritornelos/casas, armadura, fórmula, andamento, título.
- **Todo sinal desenhado é clicável** com área de toque generosa: selecionar
  arcada e virar pra cima/baixo (clicar de novo também vira), mover de nota
  na mesma voz, trocar dinâmica, apagar só o sinal. Arcada da primeira nota
  de acorde também é clicável (bug corrigido: ficava fora do grupo da nota).
  Apagar a nota leva os sinais junto, sem órfão. Arcada em pausa não pode
  ser criada invisível.
- **Tecla Del** apaga o elemento selecionado; Ctrl+Z desfaz a edição inteira.
- **Seleção:** clique seleciona; **Shift+clique** multisseleciona (sem botão
  de multisseleção). Seleção é **persistente**: destaque fica ao abrir
  ferramentas e depois de aplicar; só **Esc** ou clique fora da partitura
  deseleciona.
- **Multisseleção aplica em todas:** transformar figura (som↔silêncio), trocar
  valor e funções de altura — **semitom, grau da escala, oitava, acidentes**
  — valem para todas as notas selecionadas de uma vez, numa edição só.
  Pausas na seleção são ignoradas nas funções de altura sem quebrar a seleção.
- **Label "Tipo" + combo Som/Silêncio** no painel da figura, na barra fixa
  da seleção e no bloco Inserir (ao lado de Nota/Oitava): troca o tipo
  mantendo valor e posição; nota nasce na altura da vizinha ou no Dó da
  pauta, já selecionada. Não há botão separado "transformar em nota Dó"
  nem label "Pausa". A parte antiga de intervalos por número foi removida.
- **Apagar nota preenche com silêncio:** Delete/− troca a nota por figura
  de silêncio do mesmo valor, na mesma posição — compasso sempre fechando
  na fórmula, sem buraco. Apagar pausa mantém o silêncio (remover abriria
  buraco); altura de acorde sai do acorde; apojatura sai de vez sem contar
  tempo.
- **Valor reorganiza o compasso sozinho:** figura menor subdivide preenchendo
  (1 tempo → 2 de meio tempo, com feixe); figura maior ocupa silêncios
  seguintes ou empurra o restante sem perder nota; figura de 4 tempos ganha
  um compasso inteiro só para ela. Compasso sempre fecha na fórmula.
- **Hairpins `<` (crescendo) e `>` (diminuendo)** no bloco Dinâmicas: com
  notas selecionadas, o regulador estica da primeira à última (abertura maior
  na primeira e ponta na última no `>`; inverso no `<`), desenhado **abaixo
  do último objeto do sistema** — abaixo da última pauta e de nota grave,
  haste, feixe, arco ou ligadura que desça mais —, nunca em cima das notas
  (referência: Estudo Cordas SOL e UFMA Unidade 1B,
  https://musica.ufma.br/bordini/ext/unidades/unidade_01b.html). Dinâmica e
  regulador moram na **mesma faixa abaixo**: o regulador começa **na frente
  da dinâmica de abertura** (depois do glifo dela: `ff >———`), termina
  **antes da dinâmica de fechamento** (`<——— f`) e abre vão em volta de
  dinâmica no meio do trecho; dinâmica acima da pauta (ex.: vocal) não
  desce, e dinâmica repetida em cada pauta não se desenha empilhada.
  Regulador/dinâmica novos são gravados na última parte com
  `placement="below"`; o já gravado só muda de desenho, não de MusicXML.
  Clicável, invertível, apagável com Del, exportado como wedge no MusicXML;
  atravessa quebra de sistema com segmento em cada um, e se a faixa
  invadisse o sistema seguinte, os de baixo descem — nunca cortado nem
  sobre o próximo sistema (tela e PDF).
- **Toolbox em 7 blocos, cada um com atalho próprio no menu lateral:**
  **Notas, Acidentes, Arcadas, Ligaduras, Articulações e ornamentos,
  Dinâmicas e Barras** — botões **só com símbolo + tooltip** (nome e atalho
  no hover, foco e tocar-e-segurar; segurar só mostra a dica, não aplica).
  **Todos os glifos são os da própria folha** (fonte Bravura do Verovio,
  caminhos extraídos do SVG que ele gera — `glifos-bravura.ts` +
  `glifos.tsx`): figura de som/silêncio, acorde (haste com 2 cabeças),
  acidentes, claves, arcadas, articulações, ornamentos, dinâmicas e
  reguladores do botão batem com o desenho na partitura; nada de desenho
  à mão nem símbolo Unicode de fonte do sistema. Lógica dos botões:
  adicionar `+` (depois) e `←+` (antes), duplicar `*`, apagar `−`, figuras
  desenhadas em vez do nome escrito, sem "substituir adicionado".
- **Sinais da varredura do curso de teoria da UFMA (unidades 1A/1B)**
  entraram nos blocos certos: acidentes dobrados 𝄫/𝄪, de cortesia e
  enarmônico, clave e linha 8va/8vb; dedilhado 0–4 e técnica de cordas
  (pizz., arco, sul pont., surdina, col legno, div., unis.); glissando;
  fermata invertida, staccatissimo, acento, tenuto, marcato, cesura;
  trinado, mordente/grupeto (e invertidos), arpejo, tremolo, apojatura;
  dinâmicas sfz/fp/sf/sfp/rfz/fz, cresc./dim. e termos de expressão;
  segno/coda/D.C./D.S./Fine/To Coda, repetição de compasso `%`, termos de
  andamento, feixe e direção da haste. Fora por ora: repetição de tempo
  com barras inclinadas, tremolo medido entre duas notas, claves
  transpositoras e chaves/colchetes de sistema (estrutura da partitura,
  não sinal de nota).
- **Ponto de aumento é modificador, não figura:** fora da fileira de
  valores e **fora das Arcadas**, com botão próprio em Notas mostrando a
  figura com o ponto (sem ponto → 1 → 2). **Staccato fica acima da
  figura**, nunca confundir com o ponto de aumento ao lado da cabeça.
- **Apojatura curta × real** (material de ornamentos do Kauan): curta =
  colcheia pequena **com corte** na haste; real/longa = semínima pequena
  **sem corte**, roubando valor da nota real; as duas ligadas a ela.
- **Barra final só no último compasso:** a final automática (linha fina +
  grossa) migra ao adicionar/duplicar/apagar compasso no fim. No **painel
  Barras** (referência UFMA Unidade 1B, item 04) ele marca **final** ou
  **transicional (dupla)** onde quiser — final/transicional manuais no
  meio não são removidos pela migração, e ritornelo/casa ficam onde estão.
  Tipos: simples, dupla/transicional, final, ritornelo inicial |:, final
  :|, inicial+final :|: concatenados e remover; casas prima/seconda volta
  à parte. Salva/exporta como `barline` do MusicXML.
- **Mover nota pela folha:** com a nota selecionada, clicar noutra
  linha/espaço dentro do compasso move para aquela altura, e **arrastar na
  vertical** também move, com prévia encaixada + nome da altura, salvando
  ao soltar (multisseleção vai junto mantendo intervalos; arrasto só na
  cabeça da nota já selecionada, sem brigar com clique, pinça e rolagem).
- **Criar partitura do zero:** em branco configurável (pautas/vozes, armadura,
  fórmula, andamento), nasce com figuras de silêncio preenchendo o compasso;
  inserir notas/pausas/acordes por clique e teclado; salvar, reabrir, tocar.
- Painel da ferramenta/seleção é **fixo na tela** e acompanha a rolagem da
  folha (nunca some pra cima da viewport).
- Atalhos: setas = altura, +/− = grau da escala, Shift+setas = oitava,
  Del = apagar, Esc = limpar seleção, Ctrl+Z = desfazer.

### 3.1 Importação: arcadas e saltos (caso Marcha Imperial, 18/12/2026)

Parte de violino com arcada, acento e salto é o teste de verdade da
importação — importar tem que vir certo, não é conserto no editor depois.

- O motor homr lê as notas, ritornelos e casas, mas **não lê os saltos**
  (segno, To Coda, D.S. al Coda, CODA) e lê a **arcada ∨ impressa acima da
  haste de ponta-cabeça**: como trinado (tr.), staccatissimo (cunhazinha ∨)
  ou marcato ∧ junto do acento > verdadeiro embaixo; ⊓ muitas vezes vira só
  acento. Resultado bruto do caso: 73 acentos, 0 arcadas.
- **Conferência visual na transcrição:** o agente confere a imagem sistema
  a sistema e acerta nota a nota — arcada ⊓/∨ acima da haste conforme o
  impresso (ou nenhuma), **acento > só onde o impresso tem, do lado da
  cabeça** (haste para cima, acento embaixo da pauta; arcada em cima e
  acento embaixo são sinais independentes, nunca a mesma coisa); sinal
  falso do motor sai, marcato/trinado/staccatissimo de verdade fica, casa
  que falta entra, salto claramente legível entra como direction+sound sem
  tocar em altura/valor, e a **contagem impresso × arquivo fecha** antes
  de concluir. Sinal ilegível fica como o motor leu, sem chute.
- **Rede determinística no servidor** (`corrigirArcadasDePontaCabeca`, só
  na conclusão da transcrição foto/PDF, nunca ao salvar edição): acento
  duplo ∧+> vira ∨ mantendo o >; trinado/staccatissimo só viram ∨ com a
  assinatura da confusão em força (≥3 acentos duplos e ≥8 candidatos) —
  partitura sem essa assinatura não é tocada.
- **Conserto manual continua possível:** cada sinal é clicável sozinho; o
  painel do sinal troca acento/marcato/ornamento lido errado para ⊓/∨/>/∧
  (em lote com Shift em várias notas), vira o lado do acento (↑/↓) e apaga
  só o sinal, sem tocar na nota.
- **Saltos inseríveis** pelo bloco Barras: segno/CODA na primeira nota do
  trecho, To Coda na primeira depois do sinal, D.S./D.C./Fine no compasso;
  cada salto é único (de novo no mesmo compasso apaga, em outro move),
  desenhado e clicável na folha.
- Trocar transcrição errada pela reimportada conferida, sem duplicata:
  ação `substituirPartituraReimportada` (apaga a antiga só com id+título
  conferindo). No caso, a versão verificada ficou com 48 ∨, 7 ⊓, 78
  acentos >, segno/To Coda/D.S. al Coda/CODA e casas 1/2 nos lugares certos.

## 4. Salvar na base: principal × variante

- Na partitura editada de um hino, **"Salvar na base"** na barra superior.
- **Como partitura principal:** com confirmação do que muda, substitui a
  principal da coleção, **retira a marca ⚠/◐ e o selo ✎ Editado**, sai do
  filtro "Só conferir", registra a data de atualização da base e a exportação
  JSON+MusicXML passa a trazer a correção. Reimportar a base não desfaz.
- **Como variante:** versão diferente do mesmo hino (outra tonalidade,
  arranjo etc.), nomeada, guardada junto ao hino, abrível/editável/tocável/
  exportável. **Variante nunca vira a principal**, não carrega marca de
  incerteza e não entra no "Só conferir" — a marca é só da principal.

## 5. Player e reprodução

- Som dura **exatamente o valor da nota**; marcador da nota tocando exato
  nota a nota (ids antes do desenho; funciona com pausa de vários compassos,
  vozes em espera, acordes, piano); folha acompanha mantendo o sistema
  tocando no topo da área visível, nunca atrás do player.
- **Fermata:** nota soa **valor + 3 tempos fixos** (semínima = 4 tempos,
  mínima = 5, colcheia = 3,5), outras vozes esperando juntas; valor escrito
  não muda. (Regra revisada pelo Kauan; a primeira versão, valor + 3× o
  valor, foi descartada.)
- **Vírgula de respiração:** pausa de **100 ms** (menor) / **200 ms** (fim de
  frase), com fade-out de ~300 ms nas notas anteriores, em todas as vozes;
  metrônomo espera junto.
- **Grade contínua de tempos:** metrônomo, bolinhas, contagem de entrada,
  clique-para-pular, destaque e feixes seguem a grade contínua (anacruse e
  fragmentos de compasso não reiniciam o acento; tempo composto vale inteiro).
- **Relógio por voz:** pausa de uma voz não segura as outras.
- Ritornelos/casas respeitados por padrão (toggle "Respeitar repetições");
  clique num compasso toca/pula para lá durante a reprodução.
- **Player segue o salto:** D.S./D.C. volta ao segno/início uma vez; na
  volta, o To Coda pula para a CODA e o Fine encerra (na primeira passagem
  os dois são ignorados); repetição já cumprida não se repete na volta.
- BPM digitável; cordas sintetizadas por voz (violinos/viola/violoncelo,
  seletor Cordas/Piano/Simples) — aproximação, o ouvido do Kauan é o juiz.
- Andamento convertido da unidade impressa do denominador da fórmula.

## 6. Banco de dados para próximos projetos

- A base corrigida é a **fonte única**: corrigir uma vez, propagar para Guia
  de Hinos, transcritor, livro, planilha e versões futuras (cifras violão,
  acordes teclado) sem retrabalho por produto.
- Exportação da base inteira em **JSON + MusicXML** pelo app; localmente,
  `base-cordas/` (índice/notas/MusicXML/relatórios) é o formato de troca.
- Correções feitas pelo Kauan no editor voltam para a base via "Salvar na
  base como principal" (§4), e a exportação reflete na hora.
- Pendências que dependem de decisão, não de leitura: dinâmicas/hairpins
  gerados do livro Guia Musical (manter/tirar/marcar como sugestão, com
  amostra antes de regerar volumes); distinguir arco pontilhado de sólido
  exige mudança de formato; sinais "a"/m empilhados sem interpretação fina.

## 7. Código e publicação

- Código local: `~/workspace/omr-app/` (app/, deploy/, docs/, exemplos/,
  `transcrever.py`, `importar_hinario.py`). A pasta `hinario5/` (dados
  gerados da coleção) é ignorada pelo git e **não** vai ao GitHub.
- GitHub público: `kauanvitorino/transcricao-partitura` — **só código**,
  autorizado pelo Kauan em 2026-12-15. Material do hinário e dados pessoais
  ficam fora, sempre; auditar o diff antes de cada check-in.
- `deploy/`: versão de teste compartilhável (frontend estático + backend
  FastAPI/homr, pacote Hugging Face Spaces em Docker; publicação aguarda
  conta gratuita do Kauan no Hugging Face).
- `docs/`: versão GitHub Pages (tela estática; `config.js` com `API_BASE`
  do motor). Ativar Pages e publicar o motor são passos do Kauan.
- homr também roda no navegador via WebAssembly (ideia vista no Partsong,
  código AGPL — inspirar-se nas ideias, **não copiar código**, senão o app
  inteiro vira AGPL).

## 8. Lições de regressão (não repetir)

- Interação com a partitura quebra a cada troca e só a mão do Kauan revela:
  marcador do player, rolagem automática, clique no compasso, sinal
  clicável, abertura limpa. Cada entrega prova isso num hino real antes de
  se declarar pronta; teste automático aprovado não basta.
- Seleção não pode sumir ao abrir painel de ferramenta (o painel recriava o
  DOM da folha; corrigido com keys e reaplicação do destaque).
- Painel `fixed` quebra com ancestral transformado (animação de entrada);
  garantir que acompanha a viewport de verdade.
- Sinal desenhado fora do grupo da nota fica sem clique (arcada de acorde);
  todo sinal precisa de nota dona anotada e alvo de toque generoso.
- Multisseleção tem que aplicar em **todas** as selecionadas — tipo, valor e
  altura já falharam aplicando só na última.
- Nunca declarar revisado o que não foi lido nota a nota; incerteza vira
  marca visível para o Kauan arrumar, não chute.

## 9. Fechamento de 18/12/2026 (teste regressivo aprovado)

- **Botão Voltar** na barra da partitura (Tocar e Editar), com tooltip do
  destino: abre direto a coleção a que a peça pertence (Hinário 5, coleção
  do usuário ou Minhas transcrições para avulsa; variante volta ao hino
  dela), com a peça destacada e a lista rolada até ela.
- **Imprimir nos cards** (Minhas transcrições, coleções, Hinário 5 e
  variantes): mesmo PDF A4 da tela da partitura, direto do card sem abrir;
  no Hinário imprime a cópia editada se houver, sem criar cópia nova.
- **Rolagem do player restaurada**: no modo Tocar a folha acompanha
  sozinha, sistema tocando no topo da faixa visível, nunca atrás do
  player; clicar num compasso pula pra lá com a rolagem atrás. A causa da
  regressão era rolar a janela quando quem rola é a raiz fixa do app.
- **Zoom só da folha, 50%–300%**: botões +/−, percentual e pinça sobre a
  partitura; toolbox, barra e player ficam no tamanho normal — zoom da
  página inteira bagunça o app e não é o caminho. Clique, seleção e
  arrasto precisos em qualquer zoom, com respiro no fim da folha.
- **Fermata conferida**: valor da nota + 3 tempos/movimentos fixos
  (semínima = 4, mínima = 5, colcheia = 3,5), nunca 3× o valor; outras
  vozes e o metrônomo esperam juntos.
- Teste regressivo completo aprovado pelo Kauan em 18/12/2026; este é o
  estado do check-in final do dia no GitHub (só código e documentação).
