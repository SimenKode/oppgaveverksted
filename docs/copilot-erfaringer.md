# Erfaringer med Copilot-appen

Fra første fulle kjøring i Windows 11 (27.11.2026), med Copilot-appen (personlig konto)
og «Think deeper». Prøven: 15 oppgaver, 25 poeng, fra to veiledere på henholdsvis 86 og
63 sider og en emneplan.

## Det som virker

- Meldinger på over 46 000 tegn godtas. Standardgrensen i programmet er derfor 40 000
  tegn per melding.
- Store PDF-er legges ved i Copilot (plusstegnet → Upload files) i stedet for å limes inn.
  Copilot leste begge veilederne og viste til kapitler og sider i fasitene.
- Oppgaver i runder à 8 ga riktig antall og totalpoeng. Den siste runden fyller opp til
  nøyaktig totalsum.
- Programmet henter svaret fra utklippstavlen selv når man klikker kopier-knappen.

## Det man må vite

- Bruk **kopier-knappen under hele svaret** (to ark, til venstre for tommelen). Ikonet
  øverst i kodeblokken kopierer ikke.
- Kvalitetskontroll av mange oppgaver i én melding fikk Copilot til å feile («something
  happened and you need to reload»). Kontrollen kjøres derfor i grupper à 5.
- `ms-copilot:` gir «Access is denied» på denne Windows-versjonen. Programmet starter da
  appen via app-ID-en; Windows lar den ofte blinke i oppgavelinjen i stedet for å legge den
  foran.
- Copilot kan spørre om tilgang til utklippstavlen. Innliming med Ctrl+V virker uten.
- Copilot ga i første runde litt færre poeng enn bestilt; neste runde kompenserte.

## Kvaliteten

Oppgavene var faglig solide og knyttet til kildene, med realistiske case i de sammensatte
oppgavene. Kvalitetskontrollen fant reelle feil (skrivefeil, sammenslåtte kategorier, et
manglende riktig alternativ), men også falske funn fordi den ikke visste at programmet
legger til «(n rette svar)», hvordan WISEflow retter, og at feil elementer i klassifisering
skal ligge uplassert. Dette står nå i meldingene. Reviderte versjoner fra Copilot kan endre
poengene; sjekk totalsummen etter at du har tatt dem i bruk.
