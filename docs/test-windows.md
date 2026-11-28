# Utprøving i Windows 11

Første fulle kjøring mot Copilot er gjort; se [copilot-erfaringer.md](copilot-erfaringer.md).

Sjekkliste for første runde i den virtuelle maskinen. Merk det som ikke virker.

## Installasjon og oppstart

- [x] Zip: pakk ut og start `Oppgaveverksted.exe` som vanlig bruker. Ingen spørsmål om
      administrator (28.11.2026).
- [x] Installasjonsprogram (fra GitHub Actions): installer som vanlig bruker. Ingen
      UAC-spørsmål. Snarvei i Start-menyen og på skrivebordet, avinstallering under
      HKCU, også som oppgradering (28.11.2026, 0.2.0). Installasjonsprogrammet er på norsk,
      bortsett fra siden der man velger «bare for meg» (tekst fra electron-builder).
- [x] Lukk og åpne programmet igjen: prøven er der fortsatt (autolagring).
- [x] Første oppstart med tom profil: velkomsten vises (28.11.2026).

## Kilder

- [ ] Lenke til en emneside: teksten hentes (siden lages med JavaScript, så det kan ta
      noen sekunder).
- [ ] PDF, Word og PowerPoint som pensum: teksten hentes.
- [ ] Stor PDF: settes til «Jeg legger ved fila i Copilot».

## Copilot

- [ ] «Åpne Copilot» åpner Copilot-appen (`ms-copilot:`). Hvis ikke: prøv
      «Microsoft 365 Copilot Chat i nettleseren» under Innstillinger.
- [ ] Lim inn meldingen, velg Think Deeper, send.
- [ ] Klikk Kopier under svaret: programmet henter oppgavene automatisk.
- [ ] Kvalitetskontroll: tilbakemeldingen vises per oppgave, og «Bruk Copilots
      versjon» virker.
- [x] Lange meldinger (opptil 40 000 tegn) sendes av seg selv (27.11.2026, engelsk og norsk Copilot).
- [x] Åtte vedlegg: sendes over to meldinger, Copilot leser alle (engelsk og norsk Copilot).
- [x] Faglig godkjenning, «Revider med Copilot» og «Lag på nytt som en annen type» på valgte oppgaver
      (engelsk og norsk Copilot).
- [x] Fri fordeling (4 oppgaver, 6 poeng) uten kilder: nøyaktig totalsum, skriveoppgaver over 0
      poeng, ingen ekstra runde (28.11.2026, engelsk Copilot).
- [x] Faglig godkjenning med norsk Copilot i 0.2.0 fra installasjonsprogrammet (28.11.2026).
- [ ] Copilot med jobbkonto (Microsoft 365 Copilot Chat): samme knappenavn og samme grense på filer?

## USN-oppsett

- [x] Emnesøk med ekte data fra USN: PB1030 høst 2026 funnet, emneplanen lest (27.11.2026).
- [ ] Et emne med versjon 2 (for eksempel SEMP6301 høst 2026).

## Eksport

- [ ] WISEflow: importer JSON-fila i en innholdsbank. Sjekk særlig typene i
      [formater.md](formater.md) som ikke er prøvd ennå, og at fasiten havner i
      «Kommentar for forfattere».
- [ ] Canvas: importer QTI-pakken i et testemne. Sjekk bilder, poeng og fasit.
- [ ] Word med og uten fasit: åpne i Word og se over.

## WISEflow-import

- [x] Åpne en JSON-eksport fra WISEflow i programmet. Oppgavene vises og kan redigeres
      (28.11.2026, syntetisk eksport med rikt innhold i hvert felt).
- [x] Eksporter den tilbake til WISEflow-JSON: alle felt fra WISEflow er med, malen i
      rullgardin har `{{response}}`, popup og ressurser er med (28.11.2026).
