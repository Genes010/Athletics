# Manfred Camera Analyse

Desktop-app (Windows, Electron) om bij **atletiekwedstrijden tot 5 camera's
synchroon af te spelen** en de beelden te analyseren. Gebaseerd op het
ChatGPT-prototype *Atletiek Review*, uitgebreid naar 5 camera's met
automatische synchronisatie en analysetools.

## Werkwijze

1. **Filmen** — geef bij de start een **lichtflits** én een **handklap** die alle
   camera's zien/horen.
2. **Video's openen** — selecteer alle bestanden tegelijk, of sleep ze in de app
   of op een cameravak. MP4/MOV (H.264, telefoons, GoPro) en WebM.
3. **⚡ Synchroniseren** — klik *Zoek flits (alle)* en/of *Zoek klap (alle)*.
   Na afloop toont tijd **0** bij elke camera het syncmoment. Controleer met
   *Naar syncpunt*; stel zo nodig per camera ±1 frame bij.
4. **Analyseren** — afspelen, frame voor frame, vertragen, tekenen, markers.

### Synchronisatie

| Methode | Hoe | Nauwkeurigheid |
|---|---|---|
| ⚡ Flits | grootste helderheidssprong tussen twee frames | exact frame |
| 👏 Klap | scherpste stijging in het geluid | < 1 ms, maar geluid reist 2,9 ms/m — vul de **afstand** van klap tot camera in |
| Handmatig | syncframe invullen, ±1/±10, of *Zet op huidig beeld* | — |

Zijn beide gevonden, dan kiest de app de flits (licht heeft geen vertraging) en
toont het verschil met de klap als controle. Houd het **zoekvenster** kort
rond het syncmoment, zodat een startschot niet als klap wordt gezien.

De framerate per camera wordt uit het bestand gelezen (MP4/MOV-header) en is
handmatig aan te passen. Frame 0 is het eerste beeld.

### Analyse

- Gezamenlijke tijdlijn (tijd in seconden t.o.v. het syncmoment) met per camera
  het beschikbare stuk opname, markers en begin/eind-bereik.
- Frameteller aan het einde van de tijdlijn (frame 0 = begin tijdlijn).
- Frame-stappen (←/→, Shift = 10) volgen het frameraster van de camera in focus,
  of anders van de camera met de hoogste fps.
- Snelheid 10%–200%, herhalen tussen begin en eind, **Δ-tijd** begin→eind.
- Weergave: **Raster** (alleen camera's met video, past zich aan 1–5 aan),
  **Focus** (één camera groot met eigen afspeelbalk) en **Overlap**.
  Dubbelklik of 1–5 voor focus, Esc terug. Extra camera erbij met
  **+ Camera** in de werkbalk.
- **Overlap**: twee camera's (A en B) over elkaar, synchroon. Blend-modi:
  *Doorzichtig*, *Rood / cyaan* (gelijk = grijs, verschil kleurt op),
  *Verschil*, *Oplichten* en *Schuif* (links A, rechts B). Sleep om B te
  verplaatsen en scroll om B te schalen, zodat de beelden op elkaar passen.
  Kies bij *Bijstellen* camera A of B en verschuif die per pixel met de
  pijlknoppen of **Alt + pijltjes** (Shift = 10 px), of pas de grootte per 1% aan.
- Zoomen (scrollen) en verschuiven per camera.
- Tekenen: lijn (met hoek t.o.v. horizontaal), **hoek meten** (3 klikken),
  pijl, cirkel, vrije lijn. Ctrl+Z = ongedaan.
- **Per clip syncen**: in de kop van elke camera −1 / +1 frame, zonder dat de
  tijdlijn verspringt (ook in de overlap).
- **Focus**: de camera speelt los van de rest af met eigen bediening
  (play, frame-stappen, schuifbalk, snelheid). Wissel je van camera of ga je
  terug naar alle camera's, dan springen die naar het moment waar je was.
- Markers (M) met naam en tijdsverschil; lijst via de knop *Markers*.
- 📷 Snapshot: huidig frame + tekeningen als PNG op volle resolutie.
- **Analyse opslaan/openen** (`.mca.json`): sync, fps, markers en tekeningen.
  Na openen de video's opnieuw kiezen — ze worden op bestandsnaam gekoppeld.
- Geluid van één camera tegelijk (🔊).

## Sneltoetsen

| Toets | Actie |
|---|---|
| Spatie | afspelen / pauze |
| ← / → | 1 frame (Shift: 10) |
| Home | naar syncpunt |
| I / O | begin / eind zetten |
| M | marker |
| 1–5 / Esc | camera in focus / terug naar raster |
| V L A R C P | verschuiven, lijn, hoek, pijl, cirkel, pen |

## Ontwikkelen

```bash
npm install
npm run dev        # desktop-app met hot-reload
npm run web        # zelfde app in de browser (Chrome) op http://localhost:5173
```

## Browserversie (GitHub Pages)

Bij elke push zet GitHub Actions de browserversie op
**https://genes010.github.io/Athletics/** (eenmalig aanzetten: Settings →
Pages → Source: *GitHub Actions*). Werkt in Chrome en Edge; video's blijven
op de eigen computer.

## .exe bouwen

```bash
npm run build:win  # installer + portable in release/ (op Windows uitvoeren)
```

Bij elke push bouwt GitHub Actions automatisch de Windows-installer en
portable .exe (tab *Actions* → laatste run → *Artifacts*).

Op iPad/Safari stelt de app de afspeelsnelheid niet bij (Safari hapert
daarvan); camera's die te ver achterlopen worden teruggezet. Zwart beeld of
haperende video op een oudere laptop? Start de app met
`--no-gpu`.

## Techniek

Electron + React + TypeScript + Zustand (electron-vite). De flitsdetectie
analyseert elk frame (frames die de browser overslaat worden alsnog exact
opgezocht); de klapdetectie leest alleen het stukje audio rond het
zoekvenster uit het MP4-bestand en decodeert het met WebCodecs, zodat ook
GoPro-bestanden van meerdere GB snel gaan.
