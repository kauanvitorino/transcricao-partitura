'use strict';
/* Transcrição de Partitura — versão GitHub Pages (frontend estático).
   Sem build e sem framework. Bibliotecas via CDN: Verovio (desenho da partitura)
   e pdf.js (renderização de PDF). Todo o resto é código próprio. */

/* Endereço do servidor de transcrição: definido em config.js (window.API_BASE).
   No GitHub Pages ele aponta para o motor no Hugging Face Spaces. */
const API_BASE = (window.API_BASE || '').replace(/\/$/, '');
const MOTOR_CONFIGURADO = !!API_BASE && !API_BASE.includes('SEU-USUARIO');

const $ = (id) => document.getElementById(id);
const CHAVE_STORAGE = 'transcricao-partitura:v1';
const MAX_PAGINAS_PDF = 10;
const LADO_MAIOR_PDF = 2600; // px ao renderizar cada página do PDF para a API

const estado = {
  itens: [],              // transcrições salvas no localStorage
  itemAtualId: null,
  titulo: '',
  origem: '',
  xmlDoc: null,           // Document do MusicXML aberto (editado direto no DOM)
  notas: [],              // todas as <note> (com pausas), na ordem "correspondente"
  notasComAltura: [],     // só as com altura, na mesma ordem (casam com o SVG)
  selecionada: -1,        // índice em estado.notas
  mapeamentoOk: false,    // clique no SVG casa com as notas?
  pilhaDesfazer: [],
  bpm: 80,
  vozesSilenciadas: new Set(),
  transposicao: 0,        // semitons em relação ao original
  fotoPendente: null,     // File da foto aguardando transcrição
  pdf: null,              // {doc, nome, totalPaginas}
  transcrevendo: false,
};
const alturaAntesDaPausa = new WeakMap(); // <note> -> {step, alter, octave}

/* ================= utilidades ================= */

function mensagem(id, texto, tipo) {
  const el = $(id);
  if (!el) return;
  el.textContent = texto || '';
  el.className = 'msg' + (tipo ? ' ' + tipo : '');
}
function escaparHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function formatarTempo(segundos) {
  segundos = Math.max(0, Math.round(segundos));
  return Math.floor(segundos / 60) + ':' + String(segundos % 60).padStart(2, '0');
}
function baixarArquivo(nome, conteudo, tipo) {
  const blob = conteudo instanceof Blob ? conteudo : new Blob([conteudo], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function nomeArquivoSeguro(titulo, extensao) {
  const base = (titulo || 'partitura').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 _-]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'partitura';
  return base + '.' + extensao;
}

/* ================= localStorage ================= */

function carregarItens() {
  try {
    const bruto = localStorage.getItem(CHAVE_STORAGE);
    estado.itens = bruto ? JSON.parse(bruto) : [];
    if (!Array.isArray(estado.itens)) estado.itens = [];
  } catch (e) { estado.itens = []; }
}
function salvarItens() {
  try {
    localStorage.setItem(CHAVE_STORAGE, JSON.stringify(estado.itens));
    return true;
  } catch (e) {
    mensagem('msg-edicao', 'Não consegui salvar neste navegador (espaço do localStorage cheio?). Exporte o MusicXML para não perder as edições.', 'erro');
    return false;
  }
}
function adicionarItem(titulo, origem, musicxml) {
  const item = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    titulo: titulo || 'Sem título',
    data: new Date().toISOString(),
    origem: origem,
    musicxml: musicxml,
  };
  estado.itens.unshift(item);
  salvarItens();
  desenharLista();
  return item;
}
function salvarEdicaoAtual() {
  if (!estado.itemAtualId || !estado.xmlDoc) return;
  const item = estado.itens.find((i) => i.id === estado.itemAtualId);
  if (!item) return;
  item.musicxml = serializarXml();
  item.titulo = estado.titulo;
  salvarItens();
  desenharLista();
}

/* ================= navegação ================= */

function mostrarPagina(nome) {
  document.querySelectorAll('.pagina').forEach((p) => p.classList.toggle('ativa', p.id === 'pagina-' + nome));
  document.querySelectorAll('.menu-item').forEach((b) => b.classList.toggle('ativo', b.dataset.pagina === nome));
  fecharMenuCelular();
  if ((nome === 'edicao' || nome === 'estudo') && estado.xmlDoc) desenharPartitura();
}
function fecharMenuCelular() {
  $('menu-lateral').classList.remove('aberto');
  $('veu').hidden = true;
  $('btn-hamburguer').setAttribute('aria-expanded', 'false');
}

/* ================= MusicXML: leitura básica ================= */

function filhos(el, nome) {
  return Array.from(el.children).filter((c) => c.localName === nome);
}
function filho(el, nome) {
  return Array.from(el.children).find((c) => c.localName === nome) || null;
}
function textoFilho(el, nome, padrao) {
  const f = el ? filho(el, nome) : null;
  return f ? f.textContent.trim() : (padrao !== undefined ? padrao : '');
}
function analisarXml(texto) {
  const doc = new DOMParser().parseFromString(texto, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length || !doc.documentElement) {
    throw new Error('O arquivo MusicXML recebido está inválido e não pôde ser lido.');
  }
  return doc;
}
function serializarXml(doc) {
  const d = doc || estado.xmlDoc;
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(d);
}
function tituloDoXml(doc) {
  const titulos = doc.getElementsByTagName('work-title');
  if (titulos.length && titulos[0].textContent.trim()) return titulos[0].textContent.trim();
  const movimento = doc.getElementsByTagName('movement-title');
  if (movimento.length && movimento[0].textContent.trim()) return movimento[0].textContent.trim();
  return '';
}
function partesDoXml(doc) {
  return filhos(doc.documentElement, 'part');
}
function compassosDaParte(parte) {
  return filhos(parte, 'measure');
}

/* ================= alturas ================= */

const PASSOS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SEMITOM_DO_PASSO = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NOME_PT = { C: 'Dó', D: 'Ré', E: 'Mi', F: 'Fá', G: 'Sol', A: 'Lá', B: 'Si' };
const ORDEM_SUSTENIDOS = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const ORDEM_BEMOIS = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

function midiDe(step, alter, octave) {
  return (octave + 1) * 12 + SEMITOM_DO_PASSO[step] + (alter || 0);
}
function alterDaArmadura(step, fifths) {
  if (fifths > 0) return ORDEM_SUSTENIDOS.slice(0, fifths).includes(step) ? 1 : 0;
  if (fifths < 0) return ORDEM_BEMOIS.slice(0, -fifths).includes(step) ? -1 : 0;
  return 0;
}
function nomeDaNota(step, alter, octave) {
  let acidente = '';
  if (alter === 1) acidente = '♯';
  else if (alter === -1) acidente = '♭';
  else if (alter === 2) acidente = '𝄪';
  else if (alter === -2) acidente = '𝄫';
  return NOME_PT[step] + acidente + octave;
}
/* Grafia para um MIDI: prefere manter o passo atual (ex.: Mi♭ -> Mi natural ao
   subir semitom); senão, acidente simples, sustenido subindo e bemol descendo. */
function grafiaParaMidi(midi, passoPreferido, direcao) {
  const candidatos = [];
  for (const step of PASSOS) {
    for (let alter = -2; alter <= 2; alter++) {
      const resto = midi - SEMITOM_DO_PASSO[step] - alter;
      if (resto % 12 !== 0) continue;
      const octave = resto / 12 - 1;
      let custo = Math.abs(alter) * 10;
      if (passoPreferido && step === passoPreferido) custo -= 6;
      if (direcao > 0 && alter < 0) custo += 3;
      if (direcao < 0 && alter > 0) custo += 3;
      candidatos.push({ step, alter, octave, custo });
    }
  }
  candidatos.sort((a, b) => a.custo - b.custo);
  return candidatos[0];
}
function alturaDaNotaEl(notaEl) {
  const pitch = filho(notaEl, 'pitch');
  if (!pitch) return null;
  return {
    step: textoFilho(pitch, 'step', 'C'),
    alter: parseFloat(textoFilho(pitch, 'alter', '0')) || 0,
    octave: parseInt(textoFilho(pitch, 'octave', '4'), 10),
  };
}
function definirAltura(notaEl, step, alter, octave) {
  const doc = notaEl.ownerDocument;
  let pitch = filho(notaEl, 'pitch');
  const pausa = filho(notaEl, 'rest');
  if (pausa) pausa.remove();
  if (!pitch) {
    pitch = doc.createElement('pitch');
    notaEl.insertBefore(pitch, notaEl.firstChild);
  }
  pitch.textContent = '';
  const elStep = doc.createElement('step'); elStep.textContent = step;
  pitch.appendChild(elStep);
  if (alter) {
    const elAlter = doc.createElement('alter'); elAlter.textContent = String(alter);
    pitch.appendChild(elAlter);
  }
  const elOctave = doc.createElement('octave'); elOctave.textContent = String(octave);
  pitch.appendChild(elOctave);
  // O acidente impresso antigo pode não valer mais; o Verovio decide o novo.
  const acidente = filho(notaEl, 'accidental');
  if (acidente) acidente.remove();
}
function temFermata(notaEl) {
  const notations = filho(notaEl, 'notations');
  return !!(notations && filho(notations, 'fermata'));
}

/* Figuras, da maior para a menor (semínima = 1 tempo). */
const FIGURAS = [
  { type: 'whole', nome: 'semibreve', tempos: 4 },
  { type: 'half', nome: 'mínima', tempos: 2 },
  { type: 'quarter', nome: 'semínima', tempos: 1 },
  { type: 'eighth', nome: 'colcheia', tempos: 0.5 },
  { type: '16th', nome: 'semicolcheia', tempos: 0.25 },
  { type: '32nd', nome: 'fusa', tempos: 0.125 },
];
function nomeFigura(type, pontos) {
  const f = FIGURAS.find((x) => x.type === type);
  let nome = f ? f.nome : (type || 'sem figura');
  if (pontos === 1) nome += ' pontuada';
  if (pontos > 1) nome += ' com ' + pontos + ' pontos';
  return nome;
}

/* ================= índice de notas =================
   Ordem "correspondente" à do desenho: compasso a compasso e, dentro do
   compasso, parte a parte (o MusicXML guarda parte a parte, mas o Verovio
   desenha sistema a sistema, compasso a compasso, pauta a pauta).
   É nessa ordem que casamos os elementos .note do SVG com as notas com
   altura do MusicXML. Pausas não viram .note no SVG, por isso ficam fora
   da lista de clique, mas continuam alcançáveis pelas setas ← →. */

function construirIndiceDeNotas() {
  const doc = estado.xmlDoc;
  estado.notas = [];
  estado.notasComAltura = [];
  if (!doc) return;
  const partes = partesDoXml(doc);
  const porParte = partes.map((parte, indiceParte) => {
    let divisions = 1;
    let fifths = 0;
    return compassosDaParte(parte).map((compasso, indiceCompasso) => {
      const entradas = [];
      for (const el of compasso.children) {
        if (el.localName === 'attributes') {
          const d = textoFilho(el, 'divisions');
          if (d) divisions = parseFloat(d) || divisions;
          const key = filho(el, 'key');
          if (key && textoFilho(key, 'fifths') !== '') fifths = parseInt(textoFilho(key, 'fifths'), 10) || 0;
        } else if (el.localName === 'note') {
          entradas.push({
            el: el,
            parte: indiceParte,
            compasso: indiceCompasso,
            numeroCompasso: compasso.getAttribute('number') || String(indiceCompasso + 1),
            voz: textoFilho(el, 'voice', '1'),
            divisions: divisions,
            fifths: fifths,
            indiceComAltura: -1,
          });
        }
      }
      return entradas;
    });
  });
  const totalCompassos = Math.max(0, ...porParte.map((p) => p.length));
  for (let c = 0; c < totalCompassos; c++) {
    for (let p = 0; p < porParte.length; p++) {
      for (const entrada of (porParte[p][c] || [])) {
        entrada.indice = estado.notas.length;
        if (filho(entrada.el, 'pitch')) {
          entrada.indiceComAltura = estado.notasComAltura.length;
          estado.notasComAltura.push(entrada);
        }
        estado.notas.push(entrada);
      }
    }
  }
  estado.totalCompassos = totalCompassos;
  estado.totalPartes = partes.length;
}
function chaveVoz(entrada) { return entrada.parte + ':' + entrada.voz; }
function listaDeVozes() {
  const vistas = new Map();
  for (const n of estado.notas) {
    const chave = chaveVoz(n);
    if (!vistas.has(chave)) {
      vistas.set(chave, estado.totalPartes > 1
        ? 'Parte ' + (n.parte + 1) + ' · voz ' + n.voz
        : 'Voz ' + n.voz);
    }
  }
  return Array.from(vistas.entries()).map(([chave, rotulo]) => ({ chave, rotulo }));
}
function fifthsAtual() {
  const keys = estado.xmlDoc ? estado.xmlDoc.getElementsByTagName('fifths') : [];
  return keys.length ? (parseInt(keys[0].textContent, 10) || 0) : 0;
}

/* ================= Verovio (desenho) ================= */

let verovioToolkit = null;
let verovioFalhou = false;
const verovioPronto = new Promise((resolve) => {
  let tentativas = 0;
  const tentar = () => {
    try {
      if (window.verovio && window.verovio.toolkit) {
        verovioToolkit = new window.verovio.toolkit();
        resolve(true);
        return;
      }
    } catch (e) { /* runtime WASM ainda carregando */ }
    if (++tentativas > 100) { verovioFalhou = true; resolve(false); return; }
    setTimeout(tentar, 150);
  };
  if (window.verovio && window.verovio.module) {
    const anterior = window.verovio.module.onRuntimeInitialized;
    window.verovio.module.onRuntimeInitialized = () => { if (anterior) anterior(); tentar(); };
  }
  tentar();
});

function svgDaPartitura(larguraPx) {
  const escala = 38;
  const largura = Math.max(320, larguraPx || 900);
  verovioToolkit.setOptions({
    scale: escala,
    pageWidth: Math.round(largura * 100 / escala),
    pageHeight: 60000,
    adjustPageHeight: true,
    breaks: 'auto',
    header: 'none',
    footer: 'none',
    spacingLinear: 0.25,
    spacingNonLinear: 0.6,
  });
  if (!verovioToolkit.loadData(serializarXml())) {
    throw new Error('O Verovio não conseguiu ler este MusicXML.');
  }
  return verovioToolkit.renderToSVG(1);
}

async function desenharPartitura() {
  if (!estado.xmlDoc) return;
  construirIndiceDeNotas();
  atualizarPainelNota();
  atualizarVozesPlayer();
  atualizarInfoEstudo();
  const caixaEdicao = $('partitura-edicao');
  const caixaEstudo = $('partitura-estudo');
  const ok = await verovioPronto;
  if (!ok || !verovioToolkit) {
    const aviso = '<p class="partitura-erro">Não consegui carregar o desenhista de partitura (Verovio) — ' +
      'verifique a conexão com a internet e recarregue a página. Edição pelas setas, player e exportação continuam funcionando.</p>';
    caixaEdicao.innerHTML = aviso;
    caixaEstudo.innerHTML = aviso;
    estado.mapeamentoOk = false;
    $('aviso-mapeamento').hidden = false;
    return;
  }
  try {
    const largura = (caixaEdicao.clientWidth || caixaEstudo.clientWidth || 900) - 8;
    const svg = svgDaPartitura(largura);
    caixaEdicao.innerHTML = svg;
    caixaEstudo.innerHTML = svg;
  } catch (e) {
    const aviso = '<p class="partitura-erro">Não consegui desenhar a partitura: ' + escaparHtml(e.message) +
      ' Edição pelas setas, player e exportação continuam disponíveis.</p>';
    caixaEdicao.innerHTML = aviso;
    caixaEstudo.innerHTML = aviso;
    estado.mapeamentoOk = false;
    $('aviso-mapeamento').hidden = false;
    return;
  }
  // Clique -> nota: elementos .note do SVG, na ordem do documento,
  // casados com as notas com altura na ordem correspondente.
  const notasSvgEdicao = caixaEdicao.querySelectorAll('.note');
  estado.mapeamentoOk = notasSvgEdicao.length === estado.notasComAltura.length;
  $('aviso-mapeamento').hidden = estado.mapeamentoOk;
  if (estado.mapeamentoOk) {
    notasSvgEdicao.forEach((elSvg, i) => {
      elSvg.addEventListener('click', () => selecionarNota(estado.notasComAltura[i].indice, false));
    });
    caixaEstudo.querySelectorAll('.note').forEach((elSvg, i) => {
      elSvg.addEventListener('click', () => {
        const entrada = estado.notasComAltura[i];
        $('loop-inicio').value = entrada.compasso + 1;
        if (parseInt($('loop-fim').value, 10) < entrada.compasso + 1) {
          $('loop-fim').value = entrada.compasso + 1;
        }
        mensagem('msg-estudo', 'Compasso inicial do trecho: ' + (entrada.compasso + 1) + '.', 'ok');
      });
    });
  }
  aplicarDestaqueSelecao();
}
function elementosSvgDaNota(caixaId, entrada) {
  if (!entrada || entrada.indiceComAltura < 0 || !estado.mapeamentoOk) return null;
  return $(caixaId).querySelectorAll('.note')[entrada.indiceComAltura] || null;
}
function aplicarDestaqueSelecao() {
  document.querySelectorAll('#partitura-edicao .note.selecionada')
    .forEach((el) => el.classList.remove('selecionada'));
  const entrada = estado.notas[estado.selecionada];
  const elSvg = elementosSvgDaNota('partitura-edicao', entrada);
  if (elSvg) elSvg.classList.add('selecionada');
}

/* ================= seleção e painel ================= */

function selecionarNota(indice, rolar) {
  if (!estado.notas.length) return;
  estado.selecionada = Math.max(0, Math.min(indice, estado.notas.length - 1));
  atualizarPainelNota();
  aplicarDestaqueSelecao();
  if (rolar) {
    const elSvg = elementosSvgDaNota('partitura-edicao', estado.notas[estado.selecionada]);
    if (elSvg && typeof elSvg.scrollIntoView === 'function') elSvg.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}
function atualizarPainelNota() {
  const info = $('nota-info');
  const entrada = estado.notas[estado.selecionada];
  if (!entrada) {
    info.textContent = estado.xmlDoc ? 'Nenhuma nota encontrada nesta partitura.' : 'Clique numa nota da partitura ou use ← →.';
    $('figura-info').textContent = '—';
    return;
  }
  const altura = alturaDaNotaEl(entrada.el);
  const type = textoFilho(entrada.el, 'type');
  const pontos = filhos(entrada.el, 'dot').length;
  const onde = 'compasso ' + entrada.numeroCompasso +
    (estado.totalPartes > 1 ? ' · parte ' + (entrada.parte + 1) : '') + ' · voz ' + entrada.voz;
  info.textContent = altura
    ? nomeDaNota(altura.step, altura.alter, altura.octave) + ' — ' + nomeFigura(type, pontos) +
      (temFermata(entrada.el) ? ' · com fermata (dura 4×)' : '') + ' · ' + onde
    : 'Pausa de ' + nomeFigura(type, pontos) + ' · ' + onde;
  $('figura-info').textContent = 'Figura atual: ' + nomeFigura(type, pontos);
  const selArmadura = $('sel-armadura');
  if (selArmadura.options.length) selArmadura.value = String(fifthsAtual());
}

/* ================= edição ================= */

function editar(mutacao) {
  if (!estado.xmlDoc) return;
  estado.pilhaDesfazer.push(serializarXml());
  if (estado.pilhaDesfazer.length > 100) estado.pilhaDesfazer.shift();
  mutacao();
  salvarEdicaoAtual();
  desenharPartitura();
}
function desfazer() {
  const anterior = estado.pilhaDesfazer.pop();
  if (!anterior) { mensagem('msg-edicao', 'Nada para desfazer.', ''); return; }
  estado.xmlDoc = analisarXml(anterior);
  salvarEdicaoAtual();
  desenharPartitura();
  mensagem('msg-edicao', 'Edição desfeita.', 'ok');
}
function notaSelecionada() { return estado.notas[estado.selecionada] || null; }

function moverSemitons(delta) {
  const entrada = notaSelecionada();
  if (!entrada || !alturaDaNotaEl(entrada.el)) return;
  editar(() => {
    const a = alturaDaNotaEl(entrada.el);
    const g = grafiaParaMidi(midiDe(a.step, a.alter, a.octave) + delta, a.step, Math.sign(delta));
    definirAltura(entrada.el, g.step, g.alter, g.octave);
  });
}
function moverGrau(delta) {
  const entrada = notaSelecionada();
  if (!entrada || !alturaDaNotaEl(entrada.el)) return;
  editar(() => {
    const a = alturaDaNotaEl(entrada.el);
    const posicao = PASSOS.indexOf(a.step) + delta;
    const step = PASSOS[((posicao % 7) + 7) % 7];
    const octave = a.octave + Math.floor(posicao / 7);
    definirAltura(entrada.el, step, alterDaArmadura(step, entrada.fifths), octave);
  });
}
const SEMITONS_INTERVALO = { 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11, 8: 12, 9: 14 };
function moverIntervalo(numero, direcao) {
  const entrada = notaSelecionada();
  if (!entrada || !alturaDaNotaEl(entrada.el)) return;
  editar(() => {
    const a = alturaDaNotaEl(entrada.el);
    const posicao = PASSOS.indexOf(a.step) + direcao * (numero - 1);
    const step = PASSOS[((posicao % 7) + 7) % 7];
    const octave = a.octave + Math.floor(posicao / 7);
    const midiAlvo = midiDe(a.step, a.alter, a.octave) + direcao * SEMITONS_INTERVALO[numero];
    const alter = midiAlvo - ((octave + 1) * 12 + SEMITOM_DO_PASSO[step]);
    definirAltura(entrada.el, step, alter, octave);
  });
}
function ajustarDuracao(entrada) {
  const type = textoFilho(entrada.el, 'type');
  const figura = FIGURAS.find((f) => f.type === type);
  if (!figura) return;
  const pontos = filhos(entrada.el, 'dot').length;
  let fator = 1, parcela = 0.5;
  for (let i = 0; i < pontos; i++) { fator += parcela; parcela /= 2; }
  const doc = entrada.el.ownerDocument;
  let duration = filho(entrada.el, 'duration');
  if (!duration) {
    duration = doc.createElement('duration');
    entrada.el.appendChild(duration);
  }
  duration.textContent = String(Math.max(1, Math.round(entrada.divisions * figura.tempos * fator)));
}
function mudarFigura(delta) {
  const entrada = notaSelecionada();
  if (!entrada) return;
  const atual = FIGURAS.findIndex((f) => f.type === textoFilho(entrada.el, 'type'));
  const novo = Math.max(0, Math.min(FIGURAS.length - 1, (atual < 0 ? 2 : atual) - delta));
  if (novo === atual) return;
  editar(() => {
    const doc = entrada.el.ownerDocument;
    let type = filho(entrada.el, 'type');
    if (!type) { type = doc.createElement('type'); entrada.el.appendChild(type); }
    type.textContent = FIGURAS[novo].type;
    ajustarDuracao(entrada);
  });
}
function alternarPonto() {
  const entrada = notaSelecionada();
  if (!entrada) return;
  editar(() => {
    const pontos = filhos(entrada.el, 'dot');
    if (pontos.length) pontos.forEach((p) => p.remove());
    else {
      const dot = entrada.el.ownerDocument.createElement('dot');
      const type = filho(entrada.el, 'type');
      if (type && type.nextSibling) entrada.el.insertBefore(dot, type.nextSibling);
      else entrada.el.appendChild(dot);
    }
    ajustarDuracao(entrada);
  });
}
function alternarPausa() {
  const entrada = notaSelecionada();
  if (!entrada) return;
  editar(() => {
    const altura = alturaDaNotaEl(entrada.el);
    if (altura) {
      alturaAntesDaPausa.set(entrada.el, altura);
      const pitch = filho(entrada.el, 'pitch');
      const rest = entrada.el.ownerDocument.createElement('rest');
      entrada.el.insertBefore(rest, pitch);
      pitch.remove();
      filhos(entrada.el, 'tie').forEach((t) => t.remove());
      const acidente = filho(entrada.el, 'accidental');
      if (acidente) acidente.remove();
    } else {
      const guardada = alturaAntesDaPausa.get(entrada.el) || { step: 'C', alter: 0, octave: 4 };
      definirAltura(entrada.el, guardada.step, guardada.alter, guardada.octave);
    }
  });
}
function aplicarArmadura(fifths) {
  editar(() => {
    const doc = estado.xmlDoc;
    let achou = false;
    doc.querySelectorAll('key > fifths').forEach((f) => { f.textContent = String(fifths); achou = true; });
    if (!achou) {
      for (const parte of partesDoXml(doc)) {
        const primeiro = compassosDaParte(parte)[0];
        if (!primeiro) continue;
        let attributes = filho(primeiro, 'attributes');
        if (!attributes) {
          attributes = doc.createElement('attributes');
          primeiro.insertBefore(attributes, primeiro.firstChild);
        }
        const key = doc.createElement('key');
        const f = doc.createElement('fifths'); f.textContent = String(fifths);
        key.appendChild(f);
        attributes.appendChild(key);
      }
    }
  });
  mensagem('msg-edicao', 'Armadura alterada. As alturas das notas não mudaram — confira os acidentes.', 'ok');
}
function aplicarDinamica(valor) {
  const entrada = notaSelecionada();
  if (!entrada) { mensagem('msg-edicao', 'Selecione uma nota do compasso primeiro.', 'erro'); return; }
  editar(() => {
    const doc = estado.xmlDoc;
    const parte = partesDoXml(doc)[entrada.parte];
    const compasso = compassosDaParte(parte)[entrada.compasso];
    let existente = null;
    for (const dir of filhos(compasso, 'direction')) {
      const tipo = filho(dir, 'direction-type');
      if (tipo && filho(tipo, 'dynamics')) { existente = dir; break; }
    }
    if (existente) existente.remove();
    if (!valor) return;
    const direction = doc.createElement('direction');
    direction.setAttribute('placement', 'below');
    const tipo = doc.createElement('direction-type');
    const dynamics = doc.createElement('dynamics');
    dynamics.appendChild(doc.createElement(valor));
    tipo.appendChild(dynamics);
    direction.appendChild(tipo);
    const primeiraNota = filho(compasso, 'note');
    if (primeiraNota) compasso.insertBefore(direction, primeiraNota);
    else compasso.appendChild(direction);
  });
  mensagem('msg-edicao', valor ? 'Dinâmica ' + valor + ' aplicada ao compasso.' : 'Dinâmica removida do compasso.', 'ok');
}

/* ================= linha do tempo (player) =================
   Tempos em semínimas. Fermata: o trecho da nota com fermata é esticado 4×
   (valor + 3×) para TODAS as vozes — quem está soando sustenta junto e quem
   vem depois espera. Implementado como um mapa de tempo sobre a partitura. */

function construirLinhaDoTempo() {
  const doc = estado.xmlDoc;
  if (!doc) return null;
  const partes = partesDoXml(doc);
  let batidasPorCompasso = 4, unidadeBatida = 1; // em semínimas
  const lerFormula = (attributes) => {
    const time = filho(attributes, 'time');
    if (time) {
      const beats = parseFloat(textoFilho(time, 'beats', '4')) || 4;
      const beatType = parseFloat(textoFilho(time, 'beat-type', '4')) || 4;
      batidasPorCompasso = beats;
      unidadeBatida = 4 / beatType;
    }
  };
  // 1ª passagem: duração real de cada compasso (maior entre as partes).
  const duracoesCompasso = [];
  const varrerCompasso = (compasso, divisionsInicial, aoNota) => {
    let divisions = divisionsInicial;
    let cursor = 0, fimAnterior = 0, maior = 0;
    for (const el of compasso.children) {
      if (el.localName === 'attributes') {
        const d = textoFilho(el, 'divisions');
        if (d) divisions = parseFloat(d) || divisions;
        lerFormula(el);
      } else if (el.localName === 'backup') {
        cursor -= (parseFloat(textoFilho(el, 'duration', '0')) || 0) / divisions;
      } else if (el.localName === 'forward') {
        cursor += (parseFloat(textoFilho(el, 'duration', '0')) || 0) / divisions;
        maior = Math.max(maior, cursor);
      } else if (el.localName === 'note') {
        const ehAcorde = !!filho(el, 'chord');
        const ehGrace = !!filho(el, 'grace');
        const dur = ehGrace ? 0 : (parseFloat(textoFilho(el, 'duration', '0')) || 0) / divisions;
        const inicioReal = ehAcorde ? (aoNota.ultimoInicio !== undefined ? aoNota.ultimoInicio : cursor) : cursor;
        if (!ehAcorde) aoNota.ultimoInicio = cursor;
        aoNota(el, inicioReal, dur, divisions);
        if (!ehAcorde && !ehGrace) cursor += dur;
        fimAnterior = cursor;
        maior = Math.max(maior, cursor);
      }
    }
    return { maior, divisions };
  };
  partes.forEach((parte) => {
    let divisions = 1;
    compassosDaParte(parte).forEach((compasso, i) => {
      const r = varrerCompasso(compasso, divisions, () => {});
      divisions = r.divisions;
      duracoesCompasso[i] = Math.max(duracoesCompasso[i] || 0, r.maior);
    });
  });
  const nominal = batidasPorCompasso * unidadeBatida;
  for (let i = 0; i < duracoesCompasso.length; i++) {
    if (!duracoesCompasso[i]) duracoesCompasso[i] = nominal;
  }
  const iniciosCompasso = [];
  let acumulado = 0;
  duracoesCompasso.forEach((d) => { iniciosCompasso.push(acumulado); acumulado += d; });
  const totalTempos = acumulado;

  // 2ª passagem: eventos sonoros (ligaduras viram um som só).
  const eventos = [];
  const ligadurasAbertas = new Map();
  const entradaPorEl = new Map(estado.notas.map((n) => [n.el, n]));
  partes.forEach((parte, indiceParte) => {
    let divisions = 1;
    compassosDaParte(parte).forEach((compasso, indiceCompasso) => {
      const base = iniciosCompasso[indiceCompasso] || 0;
      const r = varrerCompasso(compasso, divisions, (el, inicioLocal, dur, div) => {
        const altura = alturaDaNotaEl(el);
        if (!altura || dur <= 0) return;
        const midi = midiDe(altura.step, altura.alter, altura.octave);
        const voz = textoFilho(el, 'voice', '1');
        const chaveLigadura = indiceParte + ':' + voz + ':' + midi;
        const tiposLigadura = filhos(el, 'tie').map((t) => t.getAttribute('type'));
        if (tiposLigadura.includes('stop') && ligadurasAbertas.has(chaveLigadura)) {
          const aberto = ligadurasAbertas.get(chaveLigadura);
          aberto.duracao += dur;
          aberto.fermata = aberto.fermata || temFermata(el);
          if (!tiposLigadura.includes('start')) ligadurasAbertas.delete(chaveLigadura);
          return;
        }
        const evento = {
          inicio: base + inicioLocal,
          duracao: dur,
          midi: midi,
          vozChave: indiceParte + ':' + voz,
          compasso: indiceCompasso,
          entrada: entradaPorEl.get(el) || null,
          fermata: temFermata(el),
        };
        eventos.push(evento);
        if (tiposLigadura.includes('start')) ligadurasAbertas.set(chaveLigadura, evento);
      });
      divisions = r.divisions;
    });
  });

  // Trechos de fermata (fundidos) e mapa de tempo com esticão de 4×.
  const trechos = eventos.filter((e) => e.fermata && e.duracao > 0)
    .map((e) => ({ inicio: e.inicio, fim: e.inicio + e.duracao }))
    .sort((a, b) => a.inicio - b.inicio);
  const trechosFundidos = [];
  for (const t of trechos) {
    const ultimo = trechosFundidos[trechosFundidos.length - 1];
    if (ultimo && t.inicio < ultimo.fim - 1e-9) ultimo.fim = Math.max(ultimo.fim, t.fim);
    else trechosFundidos.push({ inicio: t.inicio, fim: t.fim });
  }
  const mapearTempo = (tempo) => {
    let resultado = tempo;
    for (const t of trechosFundidos) {
      if (tempo >= t.fim) resultado += 3 * (t.fim - t.inicio);
      else if (tempo > t.inicio) resultado += 3 * (tempo - t.inicio);
    }
    return resultado;
  };
  for (const e of eventos) {
    e.inicioMapeado = mapearTempo(e.inicio);
    e.fimMapeado = mapearTempo(e.inicio + e.duracao);
  }
  return {
    eventos: eventos,
    iniciosCompassoMapeados: iniciosCompasso.map(mapearTempo),
    duracoesCompasso: duracoesCompasso,
    totalMapeado: mapearTempo(totalTempos),
    batidasPorCompasso: batidasPorCompasso,
    unidadeBatida: unidadeBatida,
  };
}
function compassoNoTempo(linha, tempoMapeado) {
  let compasso = 0;
  linha.iniciosCompassoMapeados.forEach((inicio, i) => {
    if (tempoMapeado >= inicio - 1e-9) compasso = i;
  });
  return compasso;
}

/* ================= áudio ================= */

let contextoAudio = null;
let ganhoMestre = null;
function garantirAudio() {
  if (!contextoAudio) {
    const AC = window.AudioContext || window.webkitAudioContext;
    contextoAudio = new AC();
    ganhoMestre = contextoAudio.createGain();
    ganhoMestre.gain.value = 0.9;
    ganhoMestre.connect(contextoAudio.destination);
  }
  if (contextoAudio.state === 'suspended' && !player.pausado) contextoAudio.resume();
  return contextoAudio;
}
function frequencia(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }
/* Som sustentado com duração exata: ataque curto, sustenta e fecha no fim. */
function tocarTom(midi, quando, duracaoSeg, volume, destino) {
  const ctx = contextoAudio;
  const ganho = ctx.createGain();
  const ataque = Math.min(0.02, duracaoSeg * 0.2);
  const fechamento = Math.min(0.06, duracaoSeg * 0.3);
  ganho.gain.setValueAtTime(0, quando);
  ganho.gain.linearRampToValueAtTime(volume, quando + ataque);
  ganho.gain.setValueAtTime(volume, Math.max(quando + ataque, quando + duracaoSeg - fechamento));
  ganho.gain.linearRampToValueAtTime(0, quando + duracaoSeg);
  const filtro = ctx.createBiquadFilter();
  filtro.type = 'lowpass'; filtro.frequency.value = 3200;
  ganho.connect(filtro); filtro.connect(destino || ganhoMestre);
  const osc1 = ctx.createOscillator(); osc1.type = 'triangle'; osc1.frequency.value = frequencia(midi);
  const osc2 = ctx.createOscillator(); osc2.type = 'sine'; osc2.frequency.value = frequencia(midi) * 2;
  const ganho2 = ctx.createGain(); ganho2.gain.value = 0.25;
  osc1.connect(ganho); osc2.connect(ganho2); ganho2.connect(ganho);
  osc1.start(quando); osc2.start(quando);
  osc1.stop(quando + duracaoSeg + 0.05); osc2.stop(quando + duracaoSeg + 0.05);
  return [osc1, osc2];
}
function tocarClique(quando, forte) {
  const ctx = contextoAudio;
  const osc = ctx.createOscillator();
  osc.type = 'square';
  osc.frequency.value = forte ? 1568 : 1046;
  const ganho = ctx.createGain();
  ganho.gain.setValueAtTime(forte ? 0.16 : 0.1, quando);
  ganho.gain.exponentialRampToValueAtTime(0.001, quando + 0.07);
  osc.connect(ganho); ganho.connect(ganhoMestre);
  osc.start(quando); osc.stop(quando + 0.09);
  return [osc];
}

/* Motor de reprodução: uma "passagem" de deTempo até ateTempo (tempos já
   mapeados, com fermata). Pausa = suspender o AudioContext (o relógio para). */
const player = {
  tocando: false, pausado: false, modo: null,
  linha: null, bpm: 80, deTempo: 0, ateTempo: 0,
  inicioCtx: 0, contagemSeg: 0, nos: [], raf: 0,
  batidas: [], proximaBatida: 0, aoTerminar: null, caixaPartitura: 'partitura-edicao',
};
function pararNos() {
  for (const no of player.nos) { try { no.stop(); } catch (e) { /* já parou */ } }
  player.nos = [];
}
function limparMarcador() {
  document.querySelectorAll('.partitura .note.soando').forEach((el) => el.classList.remove('soando'));
}
function posicaoAtualTempos() {
  if (!player.tocando) return player.deTempo;
  const segPorTempo = 60 / player.bpm;
  return player.deTempo + (contextoAudio.currentTime - player.inicioCtx - player.contagemSeg) / segPorTempo;
}
function iniciarPassagem(opcoes) {
  garantirAudio();
  pararNos();
  cancelAnimationFrame(player.raf);
  limparMarcador();
  const linha = construirLinhaDoTempo();
  if (!linha || !linha.eventos.length) {
    mensagem(opcoes.modo === 'estudo' ? 'msg-estudo' : 'msg-edicao', 'Não há notas para tocar nesta partitura.', 'erro');
    return false;
  }
  player.linha = linha;
  player.modo = opcoes.modo;
  player.bpm = opcoes.bpm;
  player.deTempo = opcoes.deTempo;
  player.ateTempo = opcoes.ateTempo;
  player.caixaPartitura = opcoes.modo === 'estudo' ? 'partitura-estudo' : 'partitura-edicao';
  player.aoTerminar = opcoes.aoTerminar || null;
  const segPorTempo = 60 / player.bpm;
  const batidaSeg = linha.unidadeBatida * segPorTempo;
  player.contagemSeg = (opcoes.contagemBatidas || 0) * batidaSeg;
  player.inicioCtx = contextoAudio.currentTime + 0.08;
  const t0 = player.inicioCtx + player.contagemSeg;
  player.batidas = [];
  // Contagem de entrada (1 compasso) com metrônomo.
  for (let i = 0; i < (opcoes.contagemBatidas || 0); i++) {
    const quando = player.inicioCtx + i * batidaSeg;
    player.nos.push(...tocarClique(quando, i === 0));
    player.batidas.push({ ctx: quando, forte: i === 0, contagem: i + 1 });
  }
  // Notas do trecho.
  for (const e of linha.eventos) {
    if (e.inicioMapeado < player.deTempo - 1e-9 || e.inicioMapeado >= player.ateTempo - 1e-9) continue;
    if (estado.vozesSilenciadas.has(e.vozChave)) continue;
    const quando = t0 + (e.inicioMapeado - player.deTempo) * segPorTempo;
    const duracao = Math.min(e.fimMapeado, player.ateTempo) - e.inicioMapeado;
    if (duracao <= 0) continue;
    player.nos.push(...tocarTom(e.midi, quando, duracao * segPorTempo, 0.2));
  }
  // Metrônomo do trecho, alinhado aos compassos.
  if (opcoes.metronomo) {
    linha.iniciosCompassoMapeados.forEach((inicioCompasso, i) => {
      const duracaoCompasso = (linha.iniciosCompassoMapeados[i + 1] !== undefined
        ? linha.iniciosCompassoMapeados[i + 1] : linha.totalMapeado) - inicioCompasso;
      for (let b = 0; b * linha.unidadeBatida < duracaoCompasso - 1e-9; b++) {
        const tempo = inicioCompasso + b * linha.unidadeBatida;
        if (tempo < player.deTempo - 1e-9 || tempo >= player.ateTempo - 1e-9) continue;
        const quando = t0 + (tempo - player.deTempo) * segPorTempo;
        player.nos.push(...tocarClique(quando, b === 0));
        player.batidas.push({ ctx: quando, forte: b === 0, contagem: 0 });
      }
    });
  }
  player.batidas.sort((a, b) => a.ctx - b.ctx);
  player.proximaBatida = 0;
  player.tocando = true;
  player.pausado = false;
  if (contextoAudio.state === 'suspended') contextoAudio.resume();
  atualizarBotaoPlay();
  player.raf = requestAnimationFrame(tiquePlayer);
  return true;
}
function tiquePlayer() {
  if (!player.tocando) return;
  const agora = contextoAudio.currentTime;
  // Luz do metrônomo.
  while (player.proximaBatida < player.batidas.length && player.batidas[player.proximaBatida].ctx <= agora) {
    const batida = player.batidas[player.proximaBatida++];
    if (player.modo === 'estudo') {
      const luz = $('metronomo-luz');
      luz.className = 'metronomo-luz ' + (batida.forte ? 'acesa-forte' : 'acesa');
      setTimeout(() => { luz.className = 'metronomo-luz'; }, 130);
      if (batida.contagem && loopEstudo.ativo) {
        $('loop-status').textContent = 'Contagem de entrada: ' + batida.contagem + '…';
      }
    }
  }
  const posicao = posicaoAtualTempos();
  if (posicao >= player.ateTempo) {
    const aoTerminar = player.aoTerminar;
    pararPlayer(true);
    if (aoTerminar) aoTerminar();
    return;
  }
  // Marcador na(s) nota(s) soando.
  if (posicao >= player.deTempo) {
    limparMarcador();
    for (const e of player.linha.eventos) {
      if (e.inicioMapeado <= posicao && posicao < e.fimMapeado) {
        const elSvg = elementosSvgDaNota(player.caixaPartitura, e.entrada);
        if (elSvg) elSvg.classList.add('soando');
      }
    }
  }
  if (player.modo === 'edicao') atualizarProgressoEdicao(Math.max(player.deTempo, posicao));
  player.raf = requestAnimationFrame(tiquePlayer);
}
function pausarOuRetomar() {
  if (!player.tocando) return false;
  if (player.pausado) { contextoAudio.resume(); player.pausado = false; }
  else { contextoAudio.suspend(); player.pausado = true; }
  atualizarBotaoPlay();
  return true;
}
function pararPlayer(manterProgresso) {
  pararNos();
  cancelAnimationFrame(player.raf);
  limparMarcador();
  player.tocando = false;
  player.pausado = false;
  player.aoTerminar = null;
  if (contextoAudio && contextoAudio.state === 'suspended') contextoAudio.resume();
  atualizarBotaoPlay();
  if (!manterProgresso) atualizarProgressoEdicao(0);
}
function atualizarBotaoPlay() {
  $('btn-play').textContent = (player.tocando && !player.pausado && player.modo === 'edicao') ? '⏸' : '▶';
}
function atualizarProgressoEdicao(posicaoTempos) {
  const linha = player.linha || construirLinhaDoTempo();
  if (!linha) return;
  const segPorTempo = 60 / estado.bpm;
  const totalSeg = linha.totalMapeado * segPorTempo;
  const atualSeg = Math.min(totalSeg, Math.max(0, posicaoTempos * segPorTempo));
  const compasso = compassoNoTempo(linha, Math.min(posicaoTempos, linha.totalMapeado - 1e-6)) + 1;
  $('player-progresso-texto').textContent =
    formatarTempo(atualSeg) + ' / ' + formatarTempo(totalSeg) + ' · compasso ' + compasso;
  $('player-barra').style.width = (totalSeg ? (atualSeg / totalSeg) * 100 : 0) + '%';
}
function atualizarVozesPlayer() {
  const caixa = $('player-vozes');
  caixa.innerHTML = '';
  for (const voz of listaDeVozes()) {
    const rotulo = document.createElement('label');
    const caixaSelecao = document.createElement('input');
    caixaSelecao.type = 'checkbox';
    caixaSelecao.checked = !estado.vozesSilenciadas.has(voz.chave);
    caixaSelecao.addEventListener('change', () => {
      if (caixaSelecao.checked) estado.vozesSilenciadas.delete(voz.chave);
      else estado.vozesSilenciadas.add(voz.chave);
    });
    rotulo.appendChild(caixaSelecao);
    rotulo.appendChild(document.createTextNode(voz.rotulo));
    caixa.appendChild(rotulo);
  }
}
function ouvirNotaSelecionada() {
  const entrada = notaSelecionada();
  if (!entrada) return;
  const altura = alturaDaNotaEl(entrada.el);
  if (!altura) { mensagem('msg-edicao', 'A nota selecionada é uma pausa.', ''); return; }
  garantirAudio();
  tocarTom(midiDe(altura.step, altura.alter, altura.octave), contextoAudio.currentTime + 0.02, 0.9, 0.22);
}

/* ================= estudo ================= */

const loopEstudo = { ativo: false, repeticoes: 0, bpmAtual: 60 };
function atualizarInfoEstudo() {
  if (!estado.xmlDoc) return;
  $('estudo-titulo').textContent = estado.titulo + ' · ' + estado.totalCompassos + ' compassos';
  $('loop-inicio').max = estado.totalCompassos;
  $('loop-fim').max = estado.totalCompassos;
  const fifths = fifthsAtual();
  const tonica = grafiaParaMidi(60 + ((fifths * 7) % 12 + 12) % 12, null, fifths < 0 ? -1 : 1);
  $('drone-info').textContent = 'Tonalidade detectada: ' + nomeDaNota(tonica.step, tonica.alter, tonica.octave).replace(/\d+$/, '') +
    ' maior (armadura de ' + Math.abs(fifths) + (fifths === 0 ? ', sem acidentes' : fifths > 0 ? ' sustenido(s)' : ' bemol(óis)') +
    '). Tônica e quinta para tocar junto.';
  $('btn-drone-tonica').textContent = 'Tônica (' + NOME_PT[tonica.step] + (tonica.alter === 1 ? '♯' : tonica.alter === -1 ? '♭' : '') + ')';
  const quinta = grafiaParaMidi(midiDe(tonica.step, tonica.alter, tonica.octave) + 7, null, fifths < 0 ? -1 : 1);
  $('btn-drone-quinta').textContent = 'Quinta (' + NOME_PT[quinta.step] + (quinta.alter === 1 ? '♯' : quinta.alter === -1 ? '♭' : '') + ')';
  atualizarInfoTransposicao();
}
function iniciarLoop() {
  if (!estado.xmlDoc) return;
  const linha = construirLinhaDoTempo();
  if (!linha) return;
  let inicio = Math.max(1, parseInt($('loop-inicio').value, 10) || 1);
  let fim = Math.max(inicio, parseInt($('loop-fim').value, 10) || inicio);
  fim = Math.min(fim, estado.totalCompassos);
  $('loop-inicio').value = inicio;
  $('loop-fim').value = fim;
  const deTempo = linha.iniciosCompassoMapeados[inicio - 1] || 0;
  const ateTempo = fim < linha.iniciosCompassoMapeados.length
    ? linha.iniciosCompassoMapeados[fim] : linha.totalMapeado;
  if (!loopEstudo.ativo) {
    loopEstudo.repeticoes = 0;
    loopEstudo.bpmAtual = Math.max(30, Math.min(200, parseInt($('loop-bpm-inicial').value, 10) || 60));
  }
  loopEstudo.ativo = true;
  $('btn-loop-iniciar').disabled = true;
  $('btn-loop-parar').disabled = false;
  $('loop-status').textContent = 'Repetição ' + (loopEstudo.repeticoes + 1) + ' · ' + loopEstudo.bpmAtual +
    ' bpm · compassos ' + inicio + '–' + fim + ' (contagem de 1 compasso antes).';
  const ok = iniciarPassagem({
    modo: 'estudo',
    bpm: loopEstudo.bpmAtual,
    deTempo: deTempo,
    ateTempo: ateTempo,
    metronomo: $('loop-metronomo').checked,
    contagemBatidas: linha.batidasPorCompasso,
    aoTerminar: () => {
      if (!loopEstudo.ativo) return;
      loopEstudo.repeticoes++;
      const alvo = Math.max(30, Math.min(200, parseInt($('loop-bpm-alvo').value, 10) || loopEstudo.bpmAtual));
      const incremento = Math.max(0, parseInt($('loop-bpm-incremento').value, 10) || 0);
      if (incremento > 0 && loopEstudo.bpmAtual < alvo) {
        loopEstudo.bpmAtual = Math.min(alvo, loopEstudo.bpmAtual + incremento);
      }
      iniciarLoop();
    },
  });
  if (!ok) pararLoop();
}
function pararLoop() {
  loopEstudo.ativo = false;
  if (player.modo === 'estudo') pararPlayer(false);
  $('btn-loop-iniciar').disabled = false;
  $('btn-loop-parar').disabled = true;
  if (loopEstudo.repeticoes) {
    $('loop-status').textContent = 'Loop parado após ' + loopEstudo.repeticoes + ' repetição(ões) completas.';
  }
}

/* Drone e afinador */
const drones = { tonica: null, quinta: null };
function alternarDrone(qual) {
  garantirAudio();
  const botao = $(qual === 'tonica' ? 'btn-drone-tonica' : 'btn-drone-quinta');
  if (drones[qual]) {
    drones[qual].forEach((no) => { try { no.stop(); } catch (e) { /* já parou */ } });
    drones[qual] = null;
    botao.setAttribute('aria-pressed', 'false');
    return;
  }
  const fifths = fifthsAtual();
  const classeTonica = ((fifths * 7) % 12 + 12) % 12;
  let midi = 48 + classeTonica;
  if (midi > 55) midi -= 12;
  if (qual === 'quinta') midi += 7;
  // Duração longa com fechamento suave ao desligar (stop direto é aceitável aqui).
  drones[qual] = tocarTom(midi, contextoAudio.currentTime + 0.02, 3600, 0.1);
  botao.setAttribute('aria-pressed', 'true');
}
function pararDrones() {
  for (const qual of ['tonica', 'quinta']) {
    if (drones[qual]) {
      drones[qual].forEach((no) => { try { no.stop(); } catch (e) { /* já parou */ } });
      drones[qual] = null;
      $(qual === 'tonica' ? 'btn-drone-tonica' : 'btn-drone-quinta').setAttribute('aria-pressed', 'false');
    }
  }
}

/* Transposição */
function atualizarInfoTransposicao() {
  const n = estado.transposicao;
  $('transposicao-info').textContent = n === 0 ? 'original'
    : (n > 0 ? '+' : '') + n + ' semitom' + (Math.abs(n) === 1 ? '' : 's');
  $('btn-transpor-original').disabled = n === 0;
}
function transpor(delta) {
  if (!estado.xmlDoc || !delta) return;
  editar(() => {
    for (const entrada of estado.notasComAltura) {
      const a = alturaDaNotaEl(entrada.el);
      if (!a) continue;
      const g = grafiaParaMidi(midiDe(a.step, a.alter, a.octave) + delta, null, Math.sign(delta));
      definirAltura(entrada.el, g.step, g.alter, g.octave);
    }
    let fifths = fifthsAtual() + delta * 7;
    while (fifths > 7) fifths -= 12;
    while (fifths < -7) fifths += 12;
    estado.xmlDoc.querySelectorAll('key > fifths').forEach((f) => { f.textContent = String(fifths); });
  });
  estado.transposicao += delta;
  atualizarInfoTransposicao();
}

/* ================= exportação ================= */

function exportarMusicXml() {
  if (!estado.xmlDoc) return;
  baixarArquivo(nomeArquivoSeguro(estado.titulo, 'musicxml'), serializarXml(), 'application/vnd.recordare.musicxml+xml');
  mensagem('msg-edicao', 'MusicXML exportado.', 'ok');
}
function bytesVlq(valor) {
  const bytes = [valor & 0x7f];
  valor >>= 7;
  while (valor > 0) { bytes.unshift((valor & 0x7f) | 0x80); valor >>= 7; }
  return bytes;
}
/* MIDI SMF formato 1 gerado em JS: uma trilha por voz, durações escritas
   (sem o esticão da fermata), ligaduras fundidas. */
function exportarMidi() {
  if (!estado.xmlDoc) return;
  const linha = construirLinhaDoTempo();
  if (!linha) return;
  const PPQ = 480;
  const porVoz = new Map();
  for (const e of linha.eventos) {
    if (!porVoz.has(e.vozChave)) porVoz.set(e.vozChave, []);
    porVoz.get(e.vozChave).push(e);
  }
  const trilhas = [];
  // Trilha de andamento/compasso.
  const microsPorSeminima = Math.round(60000000 / estado.bpm);
  const trilhaTempo = [
    ...bytesVlq(0), 0xff, 0x51, 0x03,
    (microsPorSeminima >> 16) & 0xff, (microsPorSeminima >> 8) & 0xff, microsPorSeminima & 0xff,
    ...bytesVlq(0), 0xff, 0x58, 0x04,
    Math.round(linha.batidasPorCompasso), Math.round(Math.log2(4 / linha.unidadeBatida)), 24, 8,
    ...bytesVlq(0), 0xff, 0x2f, 0x00,
  ];
  trilhas.push(trilhaTempo);
  let canal = 0;
  for (const eventos of porVoz.values()) {
    const ch = canal % 16 === 9 ? 10 : canal % 16; // evita o canal de percussão
    canal++;
    const mensagens = [];
    for (const e of eventos) {
      const inicioTick = Math.round(e.inicio * PPQ);
      const fimTick = Math.max(inicioTick + 1, Math.round((e.inicio + e.duracao) * PPQ));
      mensagens.push({ tick: inicioTick, dados: [0x90 | ch, e.midi, 84] });
      mensagens.push({ tick: fimTick, dados: [0x80 | ch, e.midi, 0] });
    }
    mensagens.sort((a, b) => a.tick - b.tick || a.dados[0] - b.dados[0]);
    const trilha = [...bytesVlq(0), 0xc0 | ch, 40]; // programa 40 (0-based) = violino
    let ultimoTick = 0;
    for (const m of mensagens) {
      trilha.push(...bytesVlq(m.tick - ultimoTick), ...m.dados);
      ultimoTick = m.tick;
    }
    trilha.push(...bytesVlq(0), 0xff, 0x2f, 0x00);
    trilhas.push(trilha);
  }
  const bytes = [];
  const texto = (s) => { for (const c of s) bytes.push(c.charCodeAt(0)); };
  const u32 = (v) => bytes.push((v >> 24) & 0xff, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff);
  const u16 = (v) => bytes.push((v >> 8) & 0xff, v & 0xff);
  texto('MThd'); u32(6); u16(1); u16(trilhas.length); u16(PPQ);
  for (const trilha of trilhas) {
    texto('MTrk'); u32(trilha.length); bytes.push(...trilha);
  }
  baixarArquivo(nomeArquivoSeguro(estado.titulo, 'mid'),
    new Blob([new Uint8Array(bytes)], { type: 'audio/midi' }));
  mensagem('msg-edicao', 'MIDI exportado (durações escritas, sem o esticão da fermata).', 'ok');
}

/* ================= abrir partitura / lista ================= */

function abrirItem(item, irParaEdicao) {
  pararLoop();
  pararPlayer(false);
  pararDrones();
  estado.itemAtualId = item.id;
  estado.origem = item.origem;
  estado.xmlDoc = analisarXml(item.musicxml);
  estado.titulo = item.titulo || tituloDoXml(estado.xmlDoc) || 'Sem título';
  estado.pilhaDesfazer = [];
  estado.transposicao = 0;
  estado.vozesSilenciadas = new Set();
  construirIndiceDeNotas();
  const primeiraComAltura = estado.notas.findIndex((n) => n.indiceComAltura >= 0);
  estado.selecionada = primeiraComAltura >= 0 ? primeiraComAltura : 0;
  $('edicao-titulo').textContent = estado.titulo;
  $('edicao-origem').textContent = 'Origem: ' + rotuloOrigem(item.origem) +
    ' · ' + estado.totalCompassos + ' compassos · clique numa nota para corrigir.';
  $('edicao-vazio').hidden = true;
  $('edicao-conteudo').hidden = false;
  $('estudo-vazio').hidden = true;
  $('estudo-conteudo').hidden = false;
  $('loop-inicio').value = 1;
  $('loop-fim').value = Math.min(4, Math.max(1, estado.totalCompassos));
  atualizarInfoTransposicao();
  desenharPartitura().then(() => atualizarProgressoEdicao(0));
  if (irParaEdicao) mostrarPagina('edicao');
}
function rotuloOrigem(origem) {
  return { foto: 'foto', pdf: 'PDF', exemplo: 'exemplo' }[origem] || origem || '—';
}
function desenharLista() {
  const busca = ($('busca-transcricoes').value || '').toLowerCase();
  const lista = $('lista-transcricoes');
  lista.innerHTML = '';
  const visiveis = estado.itens.filter((i) => i.titulo.toLowerCase().includes(busca));
  $('minhas-vazio').hidden = visiveis.length > 0;
  $('minhas-vazio').textContent = estado.itens.length
    ? 'Nenhuma transcrição com esse título.'
    : 'Nenhuma transcrição ainda. Transcreva uma foto/PDF ou abra o exemplo na página Transcrever.';
  for (const item of visiveis) {
    const caixa = document.createElement('div');
    caixa.className = 'item-transcricao';
    const data = new Date(item.data);
    caixa.innerHTML =
      '<div><span class="item-titulo">' + escaparHtml(item.titulo) + '</span>' +
      '<span class="etiqueta">' + escaparHtml(rotuloOrigem(item.origem)) + '</span>' +
      '<div class="item-meta">' + data.toLocaleDateString('pt-BR') + ' às ' +
      data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + '</div></div>';
    const botoes = document.createElement('div');
    botoes.className = 'linha-botoes';
    const btnAbrir = document.createElement('button');
    btnAbrir.className = 'btn btn-primario';
    btnAbrir.textContent = 'Abrir';
    btnAbrir.addEventListener('click', () => {
      try { abrirItem(item, true); }
      catch (e) { mensagem('msg-transcrever', 'Não consegui abrir: ' + e.message, 'erro'); }
    });
    const btnExcluir = document.createElement('button');
    btnExcluir.className = 'btn btn-fantasma';
    btnExcluir.textContent = 'Excluir';
    btnExcluir.addEventListener('click', () => {
      if (!confirm('Excluir "' + item.titulo + '" deste navegador?')) return;
      estado.itens = estado.itens.filter((i) => i.id !== item.id);
      salvarItens();
      desenharLista();
    });
    botoes.appendChild(btnAbrir);
    botoes.appendChild(btnExcluir);
    caixa.appendChild(botoes);
    lista.appendChild(caixa);
  }
}

/* ================= API de transcrição ================= */

async function verificarServidor() {
  const ponto = $('servidor-ponto');
  const texto = $('servidor-texto');
  if (!MOTOR_CONFIGURADO) {
    ponto.className = 'ponto ponto-vermelho';
    texto.textContent = 'Motor de transcrição: não configurado (edite docs/config.js) — exemplo funciona sem ele';
    return false;
  }
  texto.textContent = 'Servidor: verificando…';
  try {
    const resposta = await fetch(API_BASE + '/api/saude');
    const dados = await resposta.json().catch(() => null);
    if (resposta.ok && dados && dados.ok) {
      ponto.className = 'ponto ponto-verde';
      texto.textContent = 'Servidor: no ar';
      return true;
    }
    throw new Error('resposta inesperada');
  } catch (e) {
    ponto.className = 'ponto ponto-vermelho';
    texto.textContent = 'Servidor: fora do ar (exemplo funciona sem ele)';
    return false;
  }
}
async function enviarImagemParaApi(blob, nomeArquivo) {
  if (!MOTOR_CONFIGURADO) {
    throw new Error('O motor de transcrição ainda não foi configurado nesta página. ' +
      'Publique o servidor no Hugging Face (veja deploy/GUIA-PUBLICAR.md no repositório) ' +
      'e coloque o endereço dele em docs/config.js. Enquanto isso, o exemplo do Hino 1 ' +
      'funciona para testar edição, player, estudo e exportação.');
  }
  const formulario = new FormData();
  formulario.append('imagem', blob, nomeArquivo);
  let resposta;
  try {
    resposta = await fetch(API_BASE + '/api/transcrever', { method: 'POST', body: formulario });
  } catch (e) {
    throw new Error('Não foi possível falar com o servidor de transcrição. Verifique se ele está no ar ' +
      '(botão "Verificar servidor" no menu) e tente de novo. O exemplo funciona sem servidor.');
  }
  let dados = null;
  try { dados = await resposta.json(); } catch (e) { /* corpo não-JSON */ }
  if (!dados) {
    throw new Error('O servidor respondeu de forma inesperada (HTTP ' + resposta.status + '). Tente de novo em instantes.');
  }
  if (!dados.ok) {
    throw new Error(dados.erro || 'A transcrição falhou no servidor. Tente uma foto mais reta e nítida.');
  }
  if (!dados.musicxml) throw new Error('O servidor não devolveu a partitura transcrita.');
  return dados;
}
function mostrarProgresso(texto, fracao) {
  $('area-progresso').hidden = false;
  $('progresso-texto').textContent = texto;
  const barra = $('progresso-barra');
  if (fracao === null || fracao === undefined) {
    barra.className = 'barra-progresso-preenchimento indeterminada';
    barra.style.width = '';
  } else {
    barra.className = 'barra-progresso-preenchimento';
    barra.style.width = Math.round(fracao * 100) + '%';
  }
}
function esconderProgresso() { $('area-progresso').hidden = true; }
function travarBotoesTranscricao(travar) {
  estado.transcrevendo = travar;
  for (const id of ['btn-transcrever-foto', 'btn-transcrever-pdf', 'btn-exemplo']) {
    const b = $(id);
    if (b) b.disabled = travar;
  }
}

async function transcreverFoto() {
  if (!estado.fotoPendente || estado.transcrevendo) return;
  travarBotoesTranscricao(true);
  mensagem('msg-transcrever', '');
  mostrarProgresso('Transcrevendo a foto… pode levar 1–2 minutos.', null);
  try {
    const dados = await enviarImagemParaApi(estado.fotoPendente, estado.fotoPendente.name || 'foto.jpg');
    const doc = analisarXml(dados.musicxml);
    const titulo = dados.titulo || tituloDoXml(doc) || 'Transcrição de foto';
    const item = adicionarItem(titulo, 'foto', dados.musicxml);
    esconderProgresso();
    mensagem('msg-transcrever', 'Pronto! Confira e corrija as notas na Edição.', 'ok');
    abrirItem(item, true);
  } catch (e) {
    esconderProgresso();
    mensagem('msg-transcrever', e.message, 'erro');
  } finally {
    travarBotoesTranscricao(false);
  }
}

async function abrirExemplo() {
  if (estado.transcrevendo) return;
  mensagem('msg-transcrever', '');
  try {
    const resposta = await fetch('exemplo/hino-1-exemplo.musicxml');
    if (!resposta.ok) throw new Error('HTTP ' + resposta.status);
    const musicxml = await resposta.text();
    const doc = analisarXml(musicxml);
    const titulo = tituloDoXml(doc) || 'Hino 1 (exemplo)';
    // Reaproveita o exemplo já salvo, para não duplicar a cada abertura.
    let item = estado.itens.find((i) => i.origem === 'exemplo' && i.titulo === titulo);
    if (!item) item = adicionarItem(titulo, 'exemplo', musicxml);
    abrirItem(item, true);
  } catch (e) {
    mensagem('msg-transcrever',
      'Não consegui carregar o arquivo do exemplo (exemplo/hino-1-exemplo.musicxml). ' +
      'Se você abriu esta página direto do disco (file://), sirva a pasta por HTTP — por exemplo: python3 -m http.server — e tente de novo.', 'erro');
  }
}

/* ================= foto e PDF ================= */

function receberArquivo(arquivo) {
  if (!arquivo) return;
  const ehPdf = arquivo.type === 'application/pdf' || /\.pdf$/i.test(arquivo.name || '');
  if (ehPdf) { carregarPdf(arquivo); return; }
  if (arquivo.type && arquivo.type.startsWith('image/')) { prepararFoto(arquivo); return; }
  mensagem('msg-transcrever', 'Arquivo não reconhecido: envie uma foto (JPG/PNG) ou um PDF de partitura.', 'erro');
}
function prepararFoto(arquivo) {
  estado.fotoPendente = arquivo;
  $('area-pdf').hidden = true;
  $('area-foto').hidden = false;
  const url = URL.createObjectURL(arquivo);
  $('foto-preview').src = url;
  $('foto-info').textContent = (arquivo.name || 'imagem colada') + ' · ' +
    Math.max(1, Math.round(arquivo.size / 1024)) + ' KB. Confira se a página está reta e inteira antes de transcrever.';
  mensagem('msg-transcrever', '');
}

async function carregarPdf(arquivo) {
  mensagem('msg-transcrever', '');
  if (!window.pdfjsLib) {
    mensagem('msg-transcrever', 'Não consegui carregar o leitor de PDF (pdf.js) — verifique a conexão e recarregue a página.', 'erro');
    return;
  }
  mostrarProgresso('Abrindo o PDF…', null);
  try {
    const dados = await arquivo.arrayBuffer();
    const doc = await window.pdfjsLib.getDocument({ data: dados }).promise;
    estado.pdf = { doc: doc, nome: arquivo.name || 'partitura.pdf', totalPaginas: doc.numPages };
    estado.fotoPendente = null;
    $('area-foto').hidden = true;
    $('area-pdf').hidden = false;
    $('pdf-info').textContent = estado.pdf.nome + ' · ' + doc.numPages + ' página(s).';
    const caixa = $('pdf-miniaturas');
    caixa.innerHTML = '';
    for (let n = 1; n <= doc.numPages; n++) {
      const pagina = await doc.getPage(n);
      const viewport = pagina.getViewport({ scale: 1 });
      const escala = 190 / viewport.width;
      const vista = pagina.getViewport({ scale: escala });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vista.width);
      canvas.height = Math.round(vista.height);
      await pagina.render({ canvasContext: canvas.getContext('2d'), viewport: vista }).promise;
      const bloco = document.createElement('div');
      bloco.className = 'pdf-pagina';
      const rotulo = document.createElement('label');
      const selecao = document.createElement('input');
      selecao.type = 'checkbox';
      selecao.className = 'pdf-selecao';
      selecao.value = String(n);
      selecao.checked = n <= MAX_PAGINAS_PDF;
      selecao.addEventListener('change', () => {
        const marcadas = document.querySelectorAll('.pdf-selecao:checked');
        if (marcadas.length > MAX_PAGINAS_PDF) {
          selecao.checked = false;
          mensagem('msg-transcrever', 'Limite de ' + MAX_PAGINAS_PDF + ' páginas por vez. Desmarque alguma para trocar.', 'erro');
        }
      });
      rotulo.appendChild(selecao);
      rotulo.appendChild(document.createTextNode('Página ' + n));
      bloco.appendChild(canvas);
      bloco.appendChild(rotulo);
      caixa.appendChild(bloco);
    }
    if (doc.numPages > MAX_PAGINAS_PDF) {
      mensagem('msg-transcrever', 'O PDF tem ' + doc.numPages + ' páginas; marquei as ' + MAX_PAGINAS_PDF +
        ' primeiras (limite por vez). Transcreva o restante depois.', '');
    }
  } catch (e) {
    mensagem('msg-transcrever', 'Não consegui abrir este PDF (' + e.message + '). Ele pode estar protegido por senha ou danificado.', 'erro');
  } finally {
    esconderProgresso();
  }
}
async function renderizarPaginaPdf(numeroPagina) {
  const pagina = await estado.pdf.doc.getPage(numeroPagina);
  const viewport = pagina.getViewport({ scale: 1 });
  const escala = LADO_MAIOR_PDF / Math.max(viewport.width, viewport.height);
  const vista = pagina.getViewport({ scale: escala });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vista.width);
  canvas.height = Math.round(vista.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await pagina.render({ canvasContext: ctx, viewport: vista }).promise;
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('falha ao gerar a imagem da página')), 'image/jpeg', 0.92);
  });
}
/* Assinatura de partes/vozes: páginas só são juntadas se combinarem. */
function assinaturaPartes(doc) {
  return partesDoXml(doc).map((parte) => {
    const vozes = new Set();
    parte.querySelectorAll('note > voice').forEach((v) => vozes.add(v.textContent.trim()));
    return Array.from(vozes).sort().join(',');
  }).join('|');
}
function juntarPaginas(documentos) {
  const base = documentos[0];
  const partesBase = partesDoXml(base);
  for (let d = 1; d < documentos.length; d++) {
    const partes = partesDoXml(documentos[d]);
    partes.forEach((parte, i) => {
      const destino = partesBase[i];
      if (!destino) return;
      compassosDaParte(parte).forEach((compasso, indiceCompasso) => {
        const copia = base.importNode(compasso, true);
        if (indiceCompasso === 0) {
          // Não repete armadura/fórmula/clave no meio da peça; mantém divisions.
          const attributes = filho(copia, 'attributes');
          if (attributes) {
            for (const nome of ['key', 'time', 'clef']) {
              filhos(attributes, nome).forEach((el) => el.remove());
            }
          }
        }
        destino.appendChild(copia);
      });
    });
  }
  partesBase.forEach((parte) => {
    compassosDaParte(parte).forEach((compasso, i) => compasso.setAttribute('number', String(i + 1)));
  });
  return base;
}
async function transcreverPdf() {
  if (!estado.pdf || estado.transcrevendo) return;
  const paginas = Array.from(document.querySelectorAll('.pdf-selecao:checked'))
    .map((c) => parseInt(c.value, 10)).sort((a, b) => a - b);
  if (!paginas.length) {
    mensagem('msg-transcrever', 'Marque pelo menos uma página do PDF.', 'erro');
    return;
  }
  travarBotoesTranscricao(true);
  mensagem('msg-transcrever', '');
  const resultados = [];
  const falhas = [];
  try {
    for (let i = 0; i < paginas.length; i++) {
      mostrarProgresso('Transcrevendo página ' + (i + 1) + ' de ' + paginas.length +
        ' (página ' + paginas[i] + ' do PDF)… 1–2 minutos por página.', i / paginas.length);
      try {
        const blob = await renderizarPaginaPdf(paginas[i]);
        const dados = await enviarImagemParaApi(blob, 'pagina-' + paginas[i] + '.jpg');
        resultados.push({ pagina: paginas[i], titulo: dados.titulo || '', musicxml: dados.musicxml });
      } catch (e) {
        falhas.push('página ' + paginas[i] + ': ' + e.message);
      }
    }
    mostrarProgresso('Terminando…', 1);
    if (!resultados.length) {
      mensagem('msg-transcrever', 'Nenhuma página foi transcrita. ' + falhas.join(' '), 'erro');
      return;
    }
    const documentos = resultados.map((r) => analisarXml(r.musicxml));
    const assinaturas = documentos.map(assinaturaPartes);
    const combinam = assinaturas.every((a) => a === assinaturas[0]);
    let primeiroItem;
    if (combinam && documentos.length > 1) {
      const junto = juntarPaginas(documentos);
      const titulo = resultados[0].titulo || tituloDoXml(junto) || 'Transcrição de PDF';
      primeiroItem = adicionarItem(titulo, 'pdf', serializarXml(junto));
      mensagem('msg-transcrever', 'Pronto! As ' + resultados.length + ' páginas foram juntadas numa transcrição só.' +
        (falhas.length ? ' Falhas: ' + falhas.join(' ') : ''), falhas.length ? 'erro' : 'ok');
    } else {
      resultados.forEach((r, i) => {
        const titulo = (r.titulo || tituloDoXml(documentos[i]) || 'Transcrição de PDF') +
          (resultados.length > 1 ? ' — página ' + r.pagina : '');
        const item = adicionarItem(titulo, 'pdf', r.musicxml);
        if (!primeiroItem) primeiroItem = item;
      });
      mensagem('msg-transcrever', documentos.length > 1
        ? 'As páginas têm números de partes/vozes diferentes, então salvei uma transcrição por página (veja em Minhas transcrições).' +
          (falhas.length ? ' Falhas: ' + falhas.join(' ') : '')
        : 'Pronto! Confira e corrija as notas na Edição.' + (falhas.length ? ' Falhas: ' + falhas.join(' ') : ''),
        falhas.length ? 'erro' : 'ok');
    }
    abrirItem(primeiroItem, true);
  } finally {
    esconderProgresso();
    travarBotoesTranscricao(false);
  }
}

/* ================= teclado ================= */

function aoTeclar(evento) {
  if (!$('pagina-edicao').classList.contains('ativa') || !estado.xmlDoc) return;
  const alvo = evento.target;
  if (alvo && (alvo.tagName === 'INPUT' || alvo.tagName === 'SELECT' || alvo.tagName === 'TEXTAREA' || alvo.isContentEditable)) return;
  const tecla = evento.key;
  if ((evento.ctrlKey || evento.metaKey) && tecla.toLowerCase() === 'z') {
    evento.preventDefault(); desfazer(); return;
  }
  if (evento.ctrlKey || evento.metaKey || evento.altKey) return;
  switch (tecla) {
    case 'ArrowUp': evento.preventDefault(); moverSemitons(evento.shiftKey ? 12 : 1); break;
    case 'ArrowDown': evento.preventDefault(); moverSemitons(evento.shiftKey ? -12 : -1); break;
    case 'ArrowLeft': evento.preventDefault(); selecionarNota(estado.selecionada - 1, true); break;
    case 'ArrowRight': evento.preventDefault(); selecionarNota(estado.selecionada + 1, true); break;
    case '+': case '=': evento.preventDefault(); moverGrau(1); break;
    case '-': case '_': evento.preventDefault(); moverGrau(-1); break;
    case '[': evento.preventDefault(); mudarFigura(-1); break;
    case ']': evento.preventDefault(); mudarFigura(1); break;
    case '.': evento.preventDefault(); alternarPonto(); break;
    case 'r': case 'R': evento.preventDefault(); alternarPausa(); break;
    case 'Enter': evento.preventDefault(); ouvirNotaSelecionada(); break;
    case ' ':
      evento.preventDefault();
      alternarPlayEdicao();
      break;
    default:
      if (/^[2-9]$/.test(tecla)) {
        evento.preventDefault();
        moverIntervalo(parseInt(tecla, 10), evento.shiftKey ? -1 : 1);
      }
  }
}
function alternarPlayEdicao() {
  if (!estado.xmlDoc) return;
  if (player.tocando && player.modo === 'edicao') { pausarOuRetomar(); return; }
  pararLoop();
  const linha = construirLinhaDoTempo();
  if (!linha) return;
  iniciarPassagem({
    modo: 'edicao', bpm: estado.bpm,
    deTempo: 0, ateTempo: linha.totalMapeado,
    metronomo: false, contagemBatidas: 0,
    aoTerminar: () => atualizarProgressoEdicao(0),
  });
}

/* ================= inicialização ================= */

function preencherArmaduras() {
  const nomes = {
    '-7': 'Dó♭ maior (7 bemóis)', '-6': 'Sol♭ maior (6 bemóis)', '-5': 'Ré♭ maior (5 bemóis)',
    '-4': 'Lá♭ maior (4 bemóis)', '-3': 'Mi♭ maior (3 bemóis)', '-2': 'Si♭ maior (2 bemóis)',
    '-1': 'Fá maior (1 bemol)', '0': 'Dó maior (sem acidentes)', '1': 'Sol maior (1 sustenido)',
    '2': 'Ré maior (2 sustenidos)', '3': 'Lá maior (3 sustenidos)', '4': 'Mi maior (4 sustenidos)',
    '5': 'Si maior (5 sustenidos)', '6': 'Fá♯ maior (6 sustenidos)', '7': 'Dó♯ maior (7 sustenidos)',
  };
  const sel = $('sel-armadura');
  for (let f = -7; f <= 7; f++) {
    const opcao = document.createElement('option');
    opcao.value = String(f);
    opcao.textContent = nomes[String(f)];
    sel.appendChild(opcao);
  }
  sel.value = '0';
}

function inicializar() {
  carregarItens();
  preencherArmaduras();
  desenharLista();
  if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }

  document.querySelectorAll('.menu-item').forEach((botao) => {
    botao.addEventListener('click', () => mostrarPagina(botao.dataset.pagina));
  });
  $('btn-hamburguer').addEventListener('click', () => {
    const menu = $('menu-lateral');
    const aberto = menu.classList.toggle('aberto');
    $('veu').hidden = !aberto;
    $('btn-hamburguer').setAttribute('aria-expanded', String(aberto));
  });
  $('veu').addEventListener('click', fecharMenuCelular);
  $('btn-verificar-servidor').addEventListener('click', verificarServidor);

  const zona = $('zona-soltar');
  const inputArquivo = $('input-arquivo');
  zona.addEventListener('click', () => inputArquivo.click());
  zona.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputArquivo.click(); }
  });
  inputArquivo.addEventListener('change', () => {
    receberArquivo(inputArquivo.files[0]);
    inputArquivo.value = '';
  });
  ['dragenter', 'dragover'].forEach((nome) => zona.addEventListener(nome, (e) => {
    e.preventDefault(); zona.classList.add('arrastando');
  }));
  ['dragleave', 'drop'].forEach((nome) => zona.addEventListener(nome, (e) => {
    e.preventDefault(); zona.classList.remove('arrastando');
  }));
  zona.addEventListener('drop', (e) => {
    const arquivo = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    receberArquivo(arquivo);
  });
  document.addEventListener('paste', (e) => {
    if (!$('pagina-transcrever').classList.contains('ativa')) return;
    const itens = (e.clipboardData && e.clipboardData.items) || [];
    for (const item of itens) {
      if (item.type && item.type.startsWith('image/')) {
        const arquivo = item.getAsFile();
        if (arquivo) { prepararFoto(arquivo); e.preventDefault(); }
        break;
      }
    }
  });

  $('btn-exemplo').addEventListener('click', abrirExemplo);
  $('btn-transcrever-foto').addEventListener('click', transcreverFoto);
  $('btn-limpar-foto').addEventListener('click', () => {
    estado.fotoPendente = null;
    $('area-foto').hidden = true;
  });
  $('btn-transcrever-pdf').addEventListener('click', transcreverPdf);
  $('btn-limpar-pdf').addEventListener('click', () => {
    estado.pdf = null;
    $('area-pdf').hidden = true;
    $('pdf-miniaturas').innerHTML = '';
  });
  $('busca-transcricoes').addEventListener('input', desenharLista);

  document.querySelectorAll('[data-acao]').forEach((botao) => {
    botao.addEventListener('click', () => {
      const acoes = {
        'semitom-acima': () => moverSemitons(1),
        'semitom-abaixo': () => moverSemitons(-1),
        'grau-acima': () => moverGrau(1),
        'grau-abaixo': () => moverGrau(-1),
        'oitava-acima': () => moverSemitons(12),
        'oitava-abaixo': () => moverSemitons(-12),
        'figura-maior': () => mudarFigura(1),
        'figura-menor': () => mudarFigura(-1),
        'ponto': alternarPonto,
        'pausa': alternarPausa,
        'ouvir': ouvirNotaSelecionada,
        'desfazer': desfazer,
      };
      const acao = acoes[botao.dataset.acao];
      if (acao) acao();
    });
  });
  $('sel-armadura').addEventListener('change', (e) => aplicarArmadura(parseInt(e.target.value, 10)));
  $('btn-aplicar-dinamica').addEventListener('click', () => aplicarDinamica($('sel-dinamica').value));
  $('btn-exportar-musicxml').addEventListener('click', exportarMusicXml);
  $('btn-exportar-midi').addEventListener('click', exportarMidi);

  $('btn-play').addEventListener('click', alternarPlayEdicao);
  $('btn-parar').addEventListener('click', () => pararPlayer(false));
  const sincronizarBpm = (valor, origem) => {
    estado.bpm = Math.max(30, Math.min(200, parseInt(valor, 10) || 80));
    if (origem !== 'range') $('bpm-range').value = estado.bpm;
    if (origem !== 'numero') $('bpm-numero').value = estado.bpm;
    if (player.tocando && player.modo === 'edicao' && !player.pausado) {
      const posicao = Math.max(0, posicaoAtualTempos());
      const linha = player.linha;
      iniciarPassagem({
        modo: 'edicao', bpm: estado.bpm,
        deTempo: posicao, ateTempo: linha.totalMapeado,
        metronomo: false, contagemBatidas: 0,
        aoTerminar: () => atualizarProgressoEdicao(0),
      });
    } else if (estado.xmlDoc) {
      atualizarProgressoEdicao(0);
    }
  };
  $('bpm-range').addEventListener('input', (e) => sincronizarBpm(e.target.value, 'range'));
  $('bpm-numero').addEventListener('change', (e) => sincronizarBpm(e.target.value, 'numero'));

  $('btn-loop-iniciar').addEventListener('click', () => {
    loopEstudo.ativo = false;
    loopEstudo.repeticoes = 0;
    iniciarLoop();
  });
  $('btn-loop-parar').addEventListener('click', pararLoop);
  $('btn-drone-tonica').addEventListener('click', () => alternarDrone('tonica'));
  $('btn-drone-quinta').addEventListener('click', () => alternarDrone('quinta'));
  document.querySelectorAll('#afinador-botoes [data-corda]').forEach((botao) => {
    botao.addEventListener('click', () => {
      garantirAudio();
      tocarTom(parseInt(botao.dataset.corda, 10), contextoAudio.currentTime + 0.02, 2.8, 0.22);
      botao.setAttribute('aria-pressed', 'true');
      setTimeout(() => botao.setAttribute('aria-pressed', 'false'), 2800);
    });
  });
  $('btn-transpor-acima').addEventListener('click', () => transpor(1));
  $('btn-transpor-abaixo').addEventListener('click', () => transpor(-1));
  $('btn-transpor-original').addEventListener('click', () => transpor(-estado.transposicao));

  document.addEventListener('keydown', aoTeclar);

  let larguraAnterior = window.innerWidth;
  let temporizadorResize = 0;
  window.addEventListener('resize', () => {
    clearTimeout(temporizadorResize);
    temporizadorResize = setTimeout(() => {
      if (Math.abs(window.innerWidth - larguraAnterior) > 60 && estado.xmlDoc) {
        larguraAnterior = window.innerWidth;
        desenharPartitura();
      }
    }, 300);
  });
}
document.addEventListener('DOMContentLoaded', inicializar);
