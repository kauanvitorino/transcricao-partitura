#!/usr/bin/env python3
"""Importa os 486 hinos/coros do Hinário 5 (dados estruturados do Guia Musical)
para MusicXML, um arquivo por peça, com metadados completos.

Fonte musical: ~/workspace/hinologia/livro/extracted/*.json (4 vozes SATB já
conferidas contra o hinário impresso de cordas no projeto do Guia Musical).
Barras (ritornelo, dupla, final, casas 1ª/2ª/3ª): os JSONs extraídos e os
LilyPond do livro NÃO as preservam; vêm dos .mscx em
~/workspace/hinologia/github-do/all/*.mscx (BarLine/startRepeat/endRepeat/
Volta do 1º pentagrama; numeração de compassos idêntica à dos JSONs).
Autoridade final é o Hinário Nº 5 (Cordas) impresso: divergências achadas
na conferência amostral de 2026-12-16 estão em CORRECOES_IMPRESSO abaixo.
Metadados: ~/workspace/hinologia/dados_hinos.csv.
Sem letras/poesias: só partitura e metadados, para uso pessoal no app.
Saída: ~/workspace/omr-app/hinario5/ (musicxml/, indice.csv, indice.json)
       e zip de exportação em ~/workspace/your_files/.
NÃO subir os MusicXML gerados para o GitHub público (material da CCB).
"""
import csv, json, re, zipfile, unicodedata
import xml.etree.ElementTree as ET
from pathlib import Path
from xml.sax.saxutils import escape

BASE = Path.home() / "workspace/hinologia"
OUT = Path.home() / "workspace/omr-app/hinario5"
DIV = 480  # divisões por semínima
TYPE = {1: "whole", 2: "half", 4: "quarter", 8: "eighth", 16: "16th", 32: "32nd"}
PARTS = [("P1", "Violino 1 (Soprano)", "S", "G", 2),
         ("P2", "Violino 2 (Contralto)", "A", "G", 2),
         ("P3", "Viola (Tenor)", "T", "C", 3),
         ("P4", "Violoncelo (Baixo)", "B", "F", 4)]

NOTE_RE = re.compile(r"^([a-g])(isis|eses|is|es)?([',]*)(\d+)(\.*)(\\fermata)?(~)?$")
REST_RE = re.compile(r"^r(\d+)(\.*)(\\fermata)?$")
CHORD_RE = re.compile(r"^<([^>]+)>(\d+)(\.*)(\\fermata)?(~)?$")


def parse_pitch(name, acc, octmarks):
    step = name.upper()
    alter = {"is": 1, "isis": 2, "es": -1, "eses": -2}.get(acc, 0)
    octave = 3 + octmarks.count("'") - octmarks.count(",")
    return step, alter, octave


def dur_ticks(denom, dots):
    base = DIV * 4 // denom
    total, add = base, base
    for _ in range(len(dots)):
        add //= 2
        total += add
    return total


def note_xml(step, alter, octave, denom, dots, fermata, tie_start, tie_stop,
             chord=False, breath=False, ticks_override=None, tuplet=None):
    x = ["<note>"]
    if chord:
        x.append("<chord/>")
    x.append(f"<pitch><step>{step}</step>")
    if alter:
        x.append(f"<alter>{alter}</alter>")
    x.append(f"<octave>{octave}</octave></pitch>")
    x.append(f"<duration>{ticks_override or dur_ticks(denom, dots)}</duration>")
    if tie_stop:
        x.append('<tie type="stop"/>')
    if tie_start:
        x.append('<tie type="start"/>')
    x.append("<voice>1</voice>")
    x.append(f"<type>{TYPE[denom]}</type>")
    for _ in dots:
        x.append("<dot/>")
    if tuplet:
        x.append(f"<time-modification><actual-notes>{tuplet[0]}</actual-notes>"
                 f"<normal-notes>{tuplet[1]}</normal-notes></time-modification>")
    notations = []
    if tie_stop:
        notations.append('<tied type="stop"/>')
    if tie_start:
        notations.append('<tied type="start"/>')
    if fermata:
        notations.append("<fermata/>")
    if breath:
        notations.append("<articulations><breath-mark/></articulations>")
    if notations:
        x.append("<notations>" + "".join(notations) + "</notations>")
    x.append("</note>")
    return "".join(x)


def token_xml(tok, tie_stop=False, breath=False):
    """Retorna (xml, ticks, tie_start)."""
    m = re.match(r"^\\tuplet (\d+)/(\d+) \{ (.+) \}$", tok)
    if m:
        actual, normal = int(m.group(1)), int(m.group(2))
        subs = re.findall(r"<[^>]+>\d+\.*(?:\\fermata)?~?|\S+", m.group(3))
        out, total, tie = [], 0, False
        for sub in subs:
            scaled_sub = sub if re.search(r"\*\d+/\d+$", sub) else f"{sub}*{normal}/{actual}"
            xml, ticks, tie = token_xml(scaled_sub, tie_stop=tie_stop and not out)
            out.append(xml); total += ticks
        return "".join(out), total, tie
    m = re.match(r"^([a-g](?:isis|eses|is|es)?[',]*)(\d+)(\.*) ~ (\d+)(\.*)(\\fermata)?$", tok)
    if m:
        nm = NOTE_RE.match(m.group(1) + m.group(2) + m.group(3))
        step, alter, octave = parse_pitch(nm.group(1), nm.group(2), nm.group(3))
        d1, dots, d2 = int(m.group(2)), m.group(3), int(m.group(4))
        dots2 = m.group(5)
        xml = (note_xml(step, alter, octave, d1, dots, False, True, tie_stop)
               + note_xml(step, alter, octave, d2, dots2, bool(m.group(6)), False, True))
        return xml, dur_ticks(d1, dots) + dur_ticks(d2, dots2), False
    if re.match(r"^r\d+\.*( r?\d+\.*)+$", tok):
        tok = " ".join(t if t.startswith("r") else "r" + t for t in tok.split())
        out, total = [], 0
        for sub in tok.split():
            xml, ticks, _ = token_xml(sub)
            out.append(xml); total += ticks
        return "".join(out), total, False
    sm = re.match(r"^(.+?)\*(\d+)/(\d+)$", tok)
    if sm and "tuplet" not in tok:
        xml, ticks, tie = token_xml(sm.group(1), tie_stop=tie_stop, breath=breath)
        scaled = ticks * int(sm.group(2)) // int(sm.group(3))
        xml = xml.replace(f"<duration>{ticks}</duration>", f"<duration>{scaled}</duration>", 1)
        xml = xml.replace("</note>", "<time-modification>"
                          f"<actual-notes>{sm.group(3)}</actual-notes>"
                          f"<normal-notes>{sm.group(2)}</normal-notes>"
                          "</time-modification></note>", 1)
        return xml, scaled, tie
    m = REST_RE.match(tok)
    if m:
        denom, dots, ferm = int(m.group(1)), m.group(2), bool(m.group(3))
        x = (f"<note><rest/><duration>{dur_ticks(denom, dots)}</duration>"
             f"<voice>1</voice><type>{TYPE[denom]}</type>"
             + "<dot/>" * len(dots)
             + ("<notations><fermata/></notations>" if ferm else "")
             + "</note>")
        return x, dur_ticks(denom, dots), False
    m = CHORD_RE.match(tok)
    if m:
        pitches, denom, dots = m.group(1).split(), int(m.group(2)), m.group(3)
        ferm, tie = bool(m.group(4)), bool(m.group(5))
        out = []
        for i, p in enumerate(pitches):
            pm = re.match(r"^([a-g])(isis|eses|is|es)?([',]*)$", p)
            step, alter, octave = parse_pitch(pm.group(1), pm.group(2), pm.group(3))
            out.append(note_xml(step, alter, octave, denom, dots, ferm and i == 0,
                                tie, tie_stop, chord=i > 0, breath=breath and i == 0))
        return "".join(out), dur_ticks(denom, dots), tie
    m = NOTE_RE.match(tok)
    if not m:
        raise ValueError(f"token não reconhecido: {tok!r}")
    step, alter, octave = parse_pitch(m.group(1), m.group(2), m.group(3))
    denom, dots = int(m.group(4)), m.group(5)
    ferm, tie = bool(m.group(6)), bool(m.group(7))
    return (note_xml(step, alter, octave, denom, dots, ferm, tie, tie_stop,
                     breath=breath),
            dur_ticks(denom, dots), tie)


def slugify(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Za-z0-9]+", "-", s).strip("-")[:60]


def bpm_info(faixa):
    nums = [int(n) for n in re.findall(r"\d+", faixa or "")]
    if not nums:
        return None, None
    return round(sum(nums) / len(nums)), faixa.strip()


# Correções conferidas no Hinário Nº 5 (Cordas) impresso, que prevalece
# sobre a fonte estruturada (amostra visual de 18 peças, 2026-12-16):
# - hino-238 (p.265 do PDF): impresso tem ritornelo frontal |: no início do
#   c.1 (antes da anacruse) e barra simples no fim do c.1; o .mscx não tem
#   startRepeat e traz BarLine double no fim do c.1.
# - hino-30 (p.41 do PDF): impresso tem barra dupla no fim do c.8, antes do
#   Coro (c.9); o .mscx não tem BarLine double nessa peça.
CORRECOES_IMPRESSO = {
    "hino-238": [("add_forward_repeat", 1), ("remove_right_style", 1)],
    "hino-30": [("add_double", 8)],
}


def parse_barlines(fid, n_measures):
    """Barras por compasso a partir do .mscx (1º pentagrama).

    Retorna {compasso: {"left": spec, "right": spec}}, spec com chaves
    opcionais style/repeat/times/ending (ending = (tipo, numero, texto)).
    Convenções MusicXML usuais (como MuseScore/Finale exportam):
    frontal |: = left heavy-light + repeat forward; traseiro :| = right
    light-heavy + repeat backward; dupla = right light-light; final =
    right light-heavy. BarLine "normal" (barra simples explícita) não é
    emitida: é a barra implícita entre compassos.
    Casas: o número vem do texto impresso da Volta ("1.2." -> "1,2",
    "3." -> "3"), NÃO do campo <endings> do .mscx, que é inconsistente
    (ex.: hino-372 tem endings 2/3 para casas 1./2.). endHook=1 vira
    ending stop, sem hook vira discontinue. O times do repeat backward é
    a maior casa (1.2./3. = 3 passagens, uma por estrofe; 1./2. = 2),
    não o endRepeat=2 gravado no .mscx, que é o padrão do MuseScore e
    impediria a casa 3 de ser alcançada.
    """
    path = BASE / f"github-do/all/{fid}.mscx"
    bars = {}

    def spec(mi, side):
        return bars.setdefault(mi, {}).setdefault(side, {})

    root = ET.parse(path).getroot()
    staff = root.find("Score").findall("Staff")[0]
    measures = staff.findall("Measure")
    if len(measures) != n_measures:
        raise ValueError(f"{fid}: .mscx tem {len(measures)} compassos, "
                         f"JSON extraído tem {n_measures}")
    volta_numbers = []
    backward = []  # (compasso, times do .mscx)
    for mi, measure in enumerate(measures, start=1):
        for el in measure:
            if el.tag == "BarLine":
                subtype = el.findtext("subtype")
                if subtype == "start-repeat":
                    s = spec(mi, "left")
                    s["style"] = "heavy-light"
                    s["repeat"] = "forward"
                elif subtype == "end-repeat":
                    s = spec(mi, "right")
                    s["style"] = "light-heavy"
                    s["repeat"] = "backward"
                elif subtype == "double":
                    spec(mi, "right")["style"] = "light-light"
                elif subtype == "end":
                    spec(mi, "right")["style"] = "light-heavy"
                elif subtype != "normal":
                    raise ValueError(f"{fid} c.{mi}: BarLine {subtype!r}")
            elif el.tag == "startRepeat":
                s = spec(mi, "left")
                s.setdefault("style", "heavy-light")
                s["repeat"] = "forward"
            elif el.tag == "endRepeat":
                s = spec(mi, "right")
                s.setdefault("style", "light-heavy")
                s["repeat"] = "backward"
                backward.append((mi, int(el.text) if el.text else 2))
            elif el.tag == "Volta":
                text = (el.findtext("beginText/text") or "").strip()
                numbers = [int(n) for n in re.findall(r"\d+", text)]
                if not numbers:
                    raise ValueError(f"{fid} c.{mi}: Volta sem número {text!r}")
                volta_numbers += numbers
                number = ",".join(str(n) for n in numbers)
                spec(mi, "left")["ending"] = ("start", number, text)
                kind = "stop" if el.findtext("endHook") == "1" else "discontinue"
                spec(mi, "right")["ending"] = (kind, number, "")
    for mi, times in backward:
        if volta_numbers:
            times = max(times, max(volta_numbers))
        spec(mi, "right")["times"] = times
    for action, mi in CORRECOES_IMPRESSO.get(fid, []):
        if action == "add_forward_repeat":
            s = spec(mi, "left")
            s["style"] = "heavy-light"
            s["repeat"] = "forward"
        elif action == "remove_right_style":
            bars.get(mi, {}).get("right", {}).pop("style", None)
        elif action == "add_double":
            spec(mi, "right")["style"] = "light-light"
        else:  # pragma: no cover
            raise ValueError(action)
    # descarta lados vazios (ex.: estilo removido pela correção)
    return {mi: {side: s for side, s in sides.items() if s}
            for mi, sides in bars.items()
            if any(sides.values())}


def barline_xml(spec, location):
    """<barline> MusicXML; ordem dos filhos conforme o DTD:
    bar-style, ending, repeat."""
    if not spec:
        return ""
    x = [f'<barline location="{location}">']
    if "style" in spec:
        x.append(f"<bar-style>{spec['style']}</bar-style>")
    if "ending" in spec:
        kind, number, text = spec["ending"]
        x.append(f'<ending number="{number}" type="{kind}">'
                 f"{escape(text)}</ending>")
    if "repeat" in spec:
        times = f' times="{spec["times"]}"' if "times" in spec else ""
        x.append(f'<repeat direction="{spec["repeat"]}"{times}/>')
    x.append("</barline>")
    return "".join(x)


def build_musicxml(meta, data, barlines=None):
    numero = meta["numero"]
    rotulo = f"Coro {numero[2:]}" if numero.startswith("C-") else f"Hino {numero}"
    titulo = f"{rotulo} — {meta['titulo']}"
    compositor = meta["compositor"].strip()
    if compositor in ("", "Não confirmado"):
        compositor = "Não divulgado no hinário"
    bpm, bpm_faixa = bpm_info(meta["andamento_bpm"])
    dinamica = (meta["dinamica_sugerida"].split("—")[0].strip().split(" a ")[0].strip())
    timesigs = {m: t for m, t in data["timesigs"]}
    breaths = {(b["measure"], b["tick"]) for b in data.get("breaths", [])}

    misc = [("numero", numero), ("ocasiao", meta["ocasioes_extenso"]),
            ("expressao", meta["expressao"]), ("tonalidade", meta["tonalidade"]),
            ("andamento_bpm", bpm_faixa or "Não confirmado"),
            ("fonte", "Hinário 5 (CCB), arranjo para cordas do Guia Musical; uso pessoal")]
    x = ['<?xml version="1.0" encoding="UTF-8"?>',
         '<score-partwise version="3.1">',
         f"<work><work-title>{escape(titulo)}</work-title></work>",
         "<identification>",
         f'<creator type="composer">{escape(compositor)}</creator>',
         "<encoding><software>Transcrição de Partitura (importador Hinário 5)</software></encoding>",
         "<miscellaneous>" + "".join(
             f'<miscellaneous-field name="{k}">{escape(v)}</miscellaneous-field>'
             for k, v in misc) + "</miscellaneous>",
         "</identification>",
         "<part-list>" + "".join(
             f'<score-part id="{pid}"><part-name>{escape(name)}</part-name></score-part>'
             for pid, name, *_ in PARTS) + "</part-list>"]

    for pid, name, voice, clef_sign, clef_line in PARTS:
        x.append(f'<part id="{pid}">')
        tie_stop = False
        for mi, measure in enumerate(data["voices"][voice], start=1):
            x.append(f'<measure number="{mi}">')
            left = barline_xml((barlines or {}).get(mi, {}).get("left"), "left")
            if left:
                x.append(left)
            if mi == 1 or mi in timesigs:
                attrs = ["<attributes>"]
                if mi == 1:
                    attrs.append(f"<divisions>{DIV}</divisions>")
                    attrs.append(f"<key><fifths>{data['key_accidental']}</fifths></key>")
                if mi in timesigs:
                    beats, beat_type = timesigs[mi].split("/")
                    attrs.append(f"<time><beats>{beats}</beats>"
                                 f"<beat-type>{beat_type}</beat-type></time>")
                if mi == 1:
                    attrs.append(f"<clef><sign>{clef_sign}</sign>"
                                 f"<line>{clef_line}</line></clef>")
                attrs.append("</attributes>")
                x.append("".join(attrs))
                if mi == 1 and pid == "P1":
                    dirs = []
                    if dinamica in ("pp", "p", "mp", "mf", "f", "ff"):
                        dirs.append(f"<direction><direction-type><dynamics>"
                                    f"<{dinamica}/></dynamics></direction-type></direction>")
                    if bpm:
                        dirs.append(
                            "<direction><direction-type><metronome>"
                            "<beat-unit>quarter</beat-unit>"
                            f"<per-minute>{bpm}</per-minute></metronome>"
                            f"<words>{escape(bpm_faixa)} bpm</words>"
                            "</direction-type>"
                            f'<sound tempo="{bpm}"/></direction>')
                    x.append("".join(dirs))
            tick = 0
            for tok in measure:
                # respiração: marca na última nota antes do tick da vírgula (soprano)
                xml, ticks, tie_start = token_xml(tok, tie_stop=tie_stop)
                tick += ticks
                if voice == "S" and (mi, tick) in breaths and "</note>" in xml:
                    xml = xml.replace("</note>",
                                      "<notations><articulations><breath-mark/>"
                                      "</articulations></notations></note>", 1) \
                        if "<notations>" not in xml else \
                        xml.replace("</notations>",
                                    "<articulations><breath-mark/></articulations>"
                                    "</notations>", 1)
                x.append(xml)
                tie_stop = tie_start
            right_spec = dict((barlines or {}).get(mi, {}).get("right") or {})
            if mi == data["n_measures"]:
                # barra final sempre presente, mesmo se a fonte falhar
                right_spec.setdefault("style", "light-heavy")
            right = barline_xml(right_spec, "right")
            if right:
                x.append(right)
            x.append("</measure>")
        x.append("</part>")
    x.append("</score-partwise>")
    return "\n".join(x), titulo, bpm, bpm_faixa


def main():
    rows = list(csv.DictReader(open(BASE / "dados_hinos.csv", encoding="utf-8")))
    assert len(rows) == 486, len(rows)
    (OUT / "musicxml").mkdir(parents=True, exist_ok=True)
    index = []
    for meta in rows:
        numero = meta["numero"]
        fid = f"coro-{numero[2:]}" if numero.startswith("C-") else f"hino-{numero}"
        data = json.load(open(BASE / f"livro/extracted/{fid}.json", encoding="utf-8"))
        barlines = parse_barlines(fid, data["n_measures"])
        xml, titulo, bpm, bpm_faixa = build_musicxml(meta, data, barlines)
        casas = "/".join(
            barlines[mi]["left"]["ending"][2]
            for mi in sorted(barlines)
            if barlines[mi].get("left", {}).get("ending", ("",))[0] == "start")
        duplas = ",".join(
            str(mi) for mi in sorted(barlines)
            if barlines[mi].get("right", {}).get("style") == "light-light")
        fname = f"{fid}-{slugify(meta['titulo'])}.musicxml"
        (OUT / "musicxml" / fname).write_text(xml, encoding="utf-8")
        index.append({
            "numero": numero, "titulo": meta["titulo"],
            "compositor": (meta["compositor"].strip()
                           if meta["compositor"].strip() not in ("", "Não confirmado")
                           else "Não divulgado no hinário"),
            "bpm_faixa": bpm_faixa or "Não confirmado", "bpm": bpm or "",
            "tonalidade": meta["tonalidade"], "ocasiao": meta["ocasioes_extenso"],
            "expressao": meta["expressao"], "compassos": data["n_measures"],
            "casas": casas, "barra_dupla_compasso": duplas,
            "arquivo": fname})
    with open(OUT / "indice.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(index[0].keys()))
        w.writeheader(); w.writerows(index)
    (OUT / "indice.json").write_text(json.dumps(index, ensure_ascii=False, indent=1),
                                     encoding="utf-8")
    zip_path = Path.home() / "workspace/your_files/hinario-5-486-musicxml.zip"
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
        z.write(OUT / "indice.csv", "indice.csv")
        for item in index:
            z.write(OUT / "musicxml" / item["arquivo"], f"musicxml/{item['arquivo']}")
    com_autor = sum(1 for i in index if i["compositor"] != "Não divulgado no hinário")
    com_casas = sum(1 for i in index if i["casas"])
    com_dupla = sum(1 for i in index if i["barra_dupla_compasso"])
    print(f"OK: {len(index)} peças, {com_autor} com compositor, "
          f"{len(index)-com_autor} sem autor divulgado")
    print(f"barras: {com_casas} peças com ritornelo/casas, "
          f"{com_dupla} com barra dupla")
    print(f"zip: {zip_path} ({zip_path.stat().st_size/1e6:.1f} MB)")


if __name__ == "__main__":
    main()
