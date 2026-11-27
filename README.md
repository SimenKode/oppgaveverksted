# Oppgaveverksted

Skrivebordsprogram for Windows 11 som hjelper faglærere å lage oppgaver og quizer til
**WISEflow** og **Canvas**, med **Copilot** som KI-hjelper.

- Legg inn emnet (lenke til emnesiden eller PDF) og pensum (lenker og filer).
- Beskriv oppgavene du vil ha: enten antall oppgaver og totalpoeng (Copilot lager en
  variert prøve, også sammensatte oppgaver med deloppgaver), eller nøyaktig antall per
  type. Velg nivå, antall gale alternativer og hvor gode de skal være.
- Programmet lager meldingen du limer inn i Copilot, og henter oppgavene fra svaret.
- Les oppgavene slik kandidaten ser dem, med fasit og poeng i et eget felt, og rediger dem
  i redigeringsmodus. Tekstfeltene har det samme som WISEflow: lister, tabeller, bilder,
  lenker, formler (LaTeX) og spesialtegn.
- **Kontroller kvaliteten**: Copilot leser gjennom settet som en kritisk fagfelle og
  foreslår forbedringer, oppgave for oppgave. Faglige merknader (innhold, korrekthet,
  fasit) og oppgavestrukturelle merknader (type, gale alternativer, formulering, poeng,
  oppsett i WISEflow) vises hver for seg.
- **Velg oppgaver** i lista og be Copilot om **faglig godkjenning** (én og én oppgave i en
  egen samtale), **revidere** dem eller **lage dem på nytt som en annen oppgavetype**.
- Eksporter til WISEflow (JSON), Canvas (QTI-pakke) og Word (med eller uten fasit, for
  ekstern kontroll).

## KI bare gjennom Copilot

Programmet kontakter ingen KI-tjeneste selv. All KI-bruk skjer i Copilot-appen, der du
er logget inn med kontoen din.

I Windows kjører programmet Copilot-appen for deg når du klikker for eksempel **Lag
oppgaver med Copilot**:

1. Copilot åpnes og legges foran, med en ny samtale og **Think deeper**.
2. Kildefilene legges ved, og meldingen limes inn og sendes.
3. Når Copilot er ferdig, henter programmet svaret og kommer tilbake med resultatet.
   Flere runder (og kvalitetskontroll i grupper) går etter hverandre i samme samtale.

**Ikke bruk mus og tastatur mens programmet styrer Copilot.** Et rødt varsel øverst på
skjermen viser når det pågår, og har en Avbryt-knapp. Copilot tar bare noen få vedlegg per
melding (5 med personlig konto); flere filer sendes i korte meldinger før selve oppdraget.

Du ser alt som skjer i Copilot, og kan avbryte når som helst. Programmet styrer appen
gjennom Windows' egen tilgjengelighetsfunksjon (UI Automation), den samme som
skjermlesere bruker. Det trenger ingen administratorrettigheter og ingen tilgang utover
det du selv har.

Vil du heller gjøre det selv, velg **Gjør det selv i Copilot i stedet**: da kopierer du
meldingen inn i Copilot og svaret tilbake, og programmet henter svaret fra
utklippstavlen.

Det eneste programmet henter fra nettet, er sidene du selv legger til som kilder, og
emnelisten fra USN når du bruker emnesøket i USN-oppsettet.

## USN-oppsett

Slå på **USN-oppsett** under Innstillinger. Da får programmet farger og skrift i tråd med
USNs visuelle profil (med frie skrifter i stedet for USNs lisensierte), og «Emne og
pensum» får et emnesøk: skriv emnekode eller navn, velg år og semester, og programmet
finner emneplanen og bygger lenken, for eksempel
`https://www.usn.no/studier/studie-og-emneplaner/#/emne/PB1030_1_2026_HØST`.

- `PB1030` er emnekoden, `1` er emneplanens versjon i Felles studentsystem (FS), og
  `2026_HØST` er når undervisningen starter (`HØST` eller `VÅR`). Versjonen er nesten alltid
  1; noen emner som er endret mye, har 2.
- Søket bruker de samme åpne dataene som USNs egne emneplansider (alle fakulteter for valgt
  semester). Emneplanen leses også derfra, så teksten blir ren og kommer raskt.

## Installere på Windows

Ingen administratorrettigheter trengs, verken ved installasjon eller bruk.

- **Installasjonsprogram** (`Oppgaveverksted-x.y.z-oppsett.exe`): installerer for din
  bruker i `%LOCALAPPDATA%\Programs`, med snarvei på skrivebordet og i Start-menyen.
- **Zip** (`Oppgaveverksted-x.y.z-win.zip`): pakk ut hvor som helst og start
  `Oppgaveverksted.exe`.

Programmet er ikke kodesignert ennå, så Windows SmartScreen kan si «Windows beskyttet
PC-en». Velg **Mer informasjon → Kjør likevel**.

Innstillinger og autolagring ligger i `%APPDATA%\Oppgaveverksted`. Quizer lagrer du som
`.oppgaver.json` der du vil.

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
avrunding. Fasiten legges i «Kommentar for forfattere», aldri i
vurderingsveiledningen.

Du kan også åpne en JSON-eksport fra WISEflow og redigere oppgavene. Matchliste og
sorteringsliste blir gjort om til klassifisering, slik manualen anbefaler. Typer
programmet ikke kan redigere, blir med uendret tilbake til WISEflow.

Se [docs/copilot-erfaringer.md](docs/copilot-erfaringer.md) for erfaringer fra første kjøring, og [docs/formater.md](docs/formater.md) for detaljene, og hva som ennå ikke er prøvd i
WISEflow og Canvas.

## Status

Versjon 0.1, under utprøving i Windows 11. Se [docs/test-windows.md](docs/test-windows.md)
for hva som skal prøves.

## For utviklere

Electron, React og TypeScript.

```bash
npm install
npm run dev        # start programmet
npm run dev:web    # bare vinduet i en nettleser, med en stand-in for Electron
npm test           # tester
npm run typecheck
npm run dist:win   # Windows-zip (installasjonsprogrammet bygges på Windows, se under)
```

Installasjonsprogrammet (NSIS) må bygges på Windows. GitHub-arbeidsflyten
**Windows-bygg** gjør det: kjør den fra Actions-fanen, eller push en tagg `v*`.

Avhengigheter og lisenser: [docs/stakk.md](docs/stakk.md).

## Lisens

GPL-3.0-or-later. Se [LICENSE](LICENSE).
