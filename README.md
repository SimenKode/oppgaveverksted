# Oppgaveverksted

Skrivebordsprogram for Windows 11 som hjelper faglærere å lage oppgaver og prøver til
**WISEflow** og **Canvas**, med **Copilot** som KI-hjelper.

![Oppgavelista med lesevisning, fasit og poeng](docs/bilder/oppgaver.png)

Programmet har et eget oppsett for Universitetet i Sørøst-Norge (USN), men er **ikke et
offisielt USN-produkt**, og USN står ikke bak det. Det er fri programvare
(GPL-3.0-or-later), og alle kan bruke det.

## Hva programmet gjør

- Du legger inn emnebeskrivelsen og pensumet (lenker og filer: PDF, Word, PowerPoint).
- Du bestiller oppgaver: antall og totalpoeng (Copilot lager en variert prøve, også
  sammensatte oppgaver med passasje og deloppgaver), eller nøyaktig antall per oppgavetype.
  Du velger nivå, vanskegrad og hvor mange og hvor gode de gale alternativene skal være.
- Programmet sender bestillingen til Copilot-appen og henter oppgavene fra svaret.
- Du leser oppgavene slik kandidaten ser dem, med fasit og poeng i et eget felt, og
  redigerer dem med en tekstbygger som har det samme som WISEflow: fet, kursiv, farge,
  lister, justering, tabeller, bilder, lenker, formler (LaTeX) og spesialtegn.
- Du velger oppgaver og ber Copilot om **faglig godkjenning** (én og én oppgave i en egen
  samtale), om å **revidere** dem eller **lage dem på nytt som en annen oppgavetype**.
- **Kvalitetskontroll**: Copilot leser hele settet som en kritisk fagfelle. Faglige
  merknader (innhold, korrekthet, fasit) og oppgavestrukturelle merknader (type, gale
  alternativer, formulering, poeng, oppsett i WISEflow) vises hver for seg.
- Du eksporterer til WISEflow (JSON-fil til innholdsbanken), Canvas (QTI-pakke) og Word
  (med eller uten fasit, for ekstern kontroll).
- Du kan åpne en JSON-eksport fra WISEflow, redigere oppgavene og sende dem tilbake.
  Felt programmet ikke redigerer, blir med uendret.

![Redigering av en fyll inn-oppgave med rullgardin](docs/bilder/redigering.png)

## Hva programmet ikke gjør

- Det laster ikke opp noe til WISEflow eller Canvas selv. Du importerer fila der.
- Det tar ikke stilling til om oppgavene er faglig riktige. Copilot kan ta feil: les alle
  oppgaver og fasiter før de brukes.
- Det lager ikke bilder. Merkelappbilde og tegning trenger et bilde du legger inn selv.
- Bilder som ligger i WISEflow, krever innlogging der. Programmet viser bildeteksten i
  stedet, men bildet følger med tilbake til WISEflow.

## Installere

Last ned siste versjon fra
[Releases](https://github.com/SimenKode/oppgaveverksted/releases):

- **Installasjonsprogram** (`Oppgaveverksted-x.y.z-oppsett.exe`): installerer for din bruker
  i `%LOCALAPPDATA%\Programs`, med snarvei på skrivebordet og i Start-menyen.
- **Zip** (`Oppgaveverksted-x.y.z-win.zip`): pakk ut hvor som helst og start
  `Oppgaveverksted.exe`.

Ingen administratorrettigheter trengs, verken ved installasjon eller bruk.

Programmet er ikke kodesignert, så Windows SmartScreen kan si «Windows beskyttet PC-en».
Velg **Mer informasjon → Kjør likevel**. Vil du sjekke fila, står SHA-256-summene i
`SHA256SUMS.txt` ved siden av nedlastingene.

Innstillinger og autolagring ligger i `%APPDATA%\Oppgaveverksted`. Prøvene lagrer du som
`.oppgaver.json` der du vil.

## Første gang med Copilot

1. Sørg for at **Copilot**-appen er installert (den følger med mange Windows 11-maskiner,
   ellers finner du den i Microsoft Store). Åpne den og logg inn.
2. Start Oppgaveverksted, legg inn emne og pensum, og trykk **Lag oppgaver med Copilot**
   under Bestilling.
3. Programmet åpner Copilot, starter en ny samtale med **Think deeper**, legger ved filene,
   limer inn meldingen og sender den. Når Copilot er ferdig, henter programmet svaret og
   viser hva som ble lagt til.

**Ikke bruk mus og tastatur mens programmet styrer Copilot.** Et rødt varsel øverst på
skjermen viser når det pågår, og har en Avbryt-knapp. Du ser alt som skjer i Copilot.

Godt å vite:

- Copilot kan spørre om lov til å bruke utklippstavlen. Det er ditt valg; programmet virker
  uten.
- Copilot tar bare noen få vedlegg per melding (5 med personlig konto). Flere filer sendes i
  korte meldinger før selve oppdraget. Programmet leser grensen fra Copilot og husker den.
- Programmet styrer appen gjennom Windows' tilgjengelighetsfunksjon (UI Automation), den
  samme som skjermlesere bruker. Det kjenner knappene både i engelsk og norsk Copilot.
- Vil du heller gjøre det selv, velg **Gjør det selv i Copilot i stedet**: da kopierer du
  meldingen inn i Copilot og svaret tilbake, og programmet henter svaret fra
  utklippstavlen.
- Copilot med jobbkonto (Microsoft 365 Copilot Chat) er ikke prøvd ennå.

Se [docs/copilot-erfaringer.md](docs/copilot-erfaringer.md) for erfaringene fra utprøvingen.

## Personvern

- **KI bare gjennom Copilot.** Programmet kontakter ingen KI-tjeneste selv. Alt som
  sendes til KI, går gjennom Copilot-appen du er logget inn i, og du ser det skje.
- **Det som sendes til Copilot**, er meldingene programmet lager: bestillingen, teksten fra
  kildene du har tatt med (eller filene, når de legges ved), og oppgavene du ber Copilot
  se på. Hva Microsoft gjør med det, følger av kontoen du bruker i Copilot. Følg
  institusjonens regler for KI og eksamensmateriale, og bruk helst kontoen institusjonen
  anbefaler.
- **Programmets egen nettrafikk** er bare dette: sidene og dokumentene du selv legger til
  som kilder (sidene lastes som i en nettleser), og USNs åpne emneplandata når du bruker
  emnesøket eller legger til en emneplan fra USN. Programmet har ingen statistikk, sporing
  eller automatisk oppdatering.
- Prøvene, innstillingene og autolagringen ligger bare på din maskin.

## USN-oppsett

Slå på **USN-oppsett** under Innstillinger. Da får programmet farger i tråd med USNs
visuelle profil (med frie skrifter i stedet for USNs lisensierte), og «Emne og pensum» får
et emnesøk: skriv emnekode eller navn, velg år og semester, og programmet finner emneplanen
og bygger lenken, for eksempel
`https://www.usn.no/studier/studie-og-emneplaner/#/emne/PB1030_1_2026_HØST`.

- `PB1030` er emnekoden, `1` er emneplanens versjon i Felles studentsystem (FS), og
  `2026_HØST` er når undervisningen starter (`HØST` eller `VÅR`). Versjonen er nesten alltid
  1; noen emner som er endret mye, har 2.
- Søket bruker de samme åpne dataene som USNs egne emneplansider. Emneplanen leses også
  derfra, så teksten blir ren og kommer raskt.

## Oppgavetyper

Typene følger forfattermanualen for WISEflow:

| I programmet | WISEflow | Canvas |
| --- | --- | --- |
| Flervalg | Flervalg, Blokk-UI | Flervalg / Flere svar |
| Essay | Essay | Essay |
| Matematisk essay | Matematisk essay | Essay |
| Kjemisk essay | Kjemisk essay | Essay |
| Klassifisering | Klassifisering | Koble sammen |
| Fyll inn tekst (skriv eller rullgardin) | Fyll ut tekst / med drop-down | Fyll inn flere felt / flere nedtrekksmenyer |
| Merkelappbilde (dra, rullgardin eller skriv) | Merkelappbilde | Flere nedtrekksmenyer / fyll inn flere felt |
| Tegning | Tegning | Filopplasting |
| Filopplasting | Filopplastning | Filopplasting |
| Passasje | Passasje | Tekst uten spørsmål |

Poenggivningen følger manualen automatisk: flervalg med ett riktig svar gir nøyaktig
treff uten minuspoeng; flere riktige gir delvis treff med minuspoeng lik maks poeng;
klassifisering, fyll inn og merkelappbilde gir delvis treff uten minuspoeng; ingen
avrunding. Fasiten legges i «Kommentar for forfattere», aldri i vurderingsveiledningen.
Matchliste og sorteringsliste fra WISEflow blir gjort om til klassifisering, slik manualen
anbefaler. Typer programmet ikke kan redigere, blir med uendret tilbake til WISEflow.

![Bestilling med antall per oppgavetype](docs/bilder/bestilling.png)

## Status

Versjon 0.2. Alt er prøvd i Windows 11 mot Copilot-appen på engelsk og norsk, og
WISEflow-formatet er sammenlignet med ekte eksporter, også med rikt innhold i hvert felt.
Import av filene i WISEflow og Canvas er ikke prøvd ennå. Se
[docs/formater.md](docs/formater.md) for detaljene og
[docs/test-windows.md](docs/test-windows.md) for hva som er prøvd.

## For utviklere

Electron, React og TypeScript. Kode og commits på engelsk, grensesnitt på bokmål; se
[AGENTS.md](AGENTS.md).

```bash
npm install
npm run dev        # start programmet
npm run dev:web    # bare vinduet i en nettleser, med en stand-in for Electron
npm test           # tester
npm run typecheck
npm run dist:win   # Windows-zip (installasjonsprogrammet bygges på Windows, se under)
```

Installasjonsprogrammet (NSIS) må bygges på Windows. GitHub-arbeidsflyten
**Windows-bygg** gjør det: kjør den fra Actions-fanen for å få filene, eller push en tagg
`v*` for å lage en GitHub Release med installasjonsprogram, zip og sjekksummer.

Avhengigheter og lisenser: [docs/stakk.md](docs/stakk.md).

## Lisens

GPL-3.0-or-later. Se [LICENSE](LICENSE).
