# Oppgaveverksted

Skrivebordsprogram for Windows 11 som hjelper faglærere å lage oppgaver og quizer til
**WISEflow** og **Canvas**, med **Copilot** som KI-hjelper.

- Legg inn emnet (lenke til emnesiden eller PDF) og pensum (lenker og filer).
- Beskriv oppgavene du vil ha: enten antall oppgaver og totalpoeng (Copilot lager en
  variert prøve, også sammensatte oppgaver med deloppgaver), eller nøyaktig antall per
  type. Velg nivå, antall gale alternativer og hvor gode de skal være.
- Programmet lager meldingen du limer inn i Copilot, og henter oppgavene fra svaret.
- Rediger alle oppgavene i programmet.
- **Kontroller kvaliteten**: Copilot leser gjennom settet som en kritisk fagfelle og
  foreslår forbedringer, oppgave for oppgave.
- Eksporter til WISEflow (JSON), Canvas (QTI-pakke) og Word (med eller uten fasit, for
  ekstern kontroll).

## KI bare gjennom Copilot

Programmet kontakter ingen KI-tjeneste selv. All KI-bruk skjer i Copilot, som du er
logget inn i med jobbkontoen din:

1. Programmet lager en melding og kopierer den til utklippstavlen.
2. Du limer den inn i Copilot (velg **Think Deeper** og den beste modellen) og sender.
3. Du klikker **Kopier** under svaret i Copilot. Programmet følger med på
   utklippstavlen og henter svaret selv. Du kan også lime det inn manuelt.

Lange kilder deles opp i flere meldinger. Store filer kan du i stedet legge ved
direkte i Copilot; da nevner meldingen bare filnavnet.

Det eneste programmet henter fra nettet, er sidene du selv legger til som kilder.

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
