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

## Automatisk kjøring (fra 27.11.2026)

Programmet styrer Copilot-appen selv gjennom Windows UI Automation
(`resources/copilot-auto.ps1`). Det som ble prøvd:

| Vei | Resultat |
| --- | --- |
| `ms-copilot:` med tekst i adressen | Ikke mulig: adressen tar ikke imot en melding, og gir «Access is denied». |
| Debug-port (`--remote-debugging-port`) på Copilot-appen | Virker bare med en egen profil, og da må man logge inn på nytt. Forkastet. |
| UI Automation mot appen som er åpen | Virker med innloggingen man har. Skrivefeltet, modellvelgeren, «Upload files» og «Copy Response» er tilgjengelige. Valgt. |

Det man må vite:

- Chromium slår på tilgjengelighetstreet første gang det blir spurt. Skriptet venter til
  skrivefeltet dukker opp.
- Teksten limes inn med utklippstavlen (Ctrl+V); det som lå på utklippstavlen fra før,
  legges tilbake etterpå.
- Copilot må ligge foran mens den jobber: et vindu som er skjult bak andre, tegnes ikke,
  og knappene under svaret kommer ikke. Programmet kommer tilbake selv når svaret er
  hentet.
- Navnene på knappene er på engelsk i appen; skriptet kjenner også de norske.

## Sending, vedlegg og norsk Copilot (27.11.2026)

### Meldingen ble ikke sendt

Innlimingen tar tid. Målt i VM-en tok det 740–890 ms før teksten sto i skrivefeltet
(8 000, 20 000 og 40 000 tegn), og flere sekunder når Copilot var opptatt, for eksempel
rett etter at vedlegg var lastet opp. Programmet trykket Enter etter 700 ms og traff
ofte et tomt felt. Copilot gjør ikke lange innlimte tekster om til vedlegg.

Nå venter programmet til hele teksten står i feltet og har sluttet å endre seg. Deretter
trykker det **Send**-knappen gjennom UI Automation og sjekker at feltet tømmes. Om det
ikke skjer, prøver programmet igjen opptil tre ganger. Til slutt ber det deg trykke Send
selv, og fortsetter når meldingen er sendt.

Programmet skriver aldri med tastaturet når et annet vindu enn Copilot ligger foran. Et
rødt varsel øverst på skjermen («Ikke bruk mus og tastatur nå») vises mens Copilot styres.
Varselet tar ikke fokus og har en Avbryt-knapp.

### Vedlegg: høyst 5 filer per melding

- Copilot (personlig konto) sier: «Copilot currently supports adding up to 5 files at a
  time». Grensen gjelder hvor mange filer som står i meldingsboksen samtidig, ikke hver
  opplasting. Flere opplastinger før én melding hjelper ikke. Noen kontoer tar bare 3.
- Den mest effektive løsningen var å fylle hver melding opp til grensen og sende resten
  i korte meldinger før oppdraget («Her er flere vedlegg … Svar bare: Mottatt»). Åtte
  PDF-er ble sendt i én slik mellomrunde pluss oppdraget, og Copilot leste alle åtte
  (38 sekunder med «Think deeper», 36 uten).
- Sier Copilot nei, leser programmet grensen fra Copilots melding og bruker den fra da
  av. Den huskes i Innstillinger («Filer per melding i Copilot»).
- Fildialogen fylles med vindusmeldinger, ikke tastetrykk. Filene kopieres først til én
  midlertidig mappe, fordi dialogen bare tar flere filer fra samme mappe.
- Fildialogen er et undervindu av Copilot-vinduet. Utforsker har skjulte vinduer med
  samme klassenavn («Microsoft Windows»), så programmet leter bare i Copilot-vinduet.
- Varselet «Uploading from device will send a copy to OneDrive» står fast i boksen og
  betyr ikke at noe lastes opp.

### Norsk Copilot

Copilot-appen har ikke eget språkvalg. Den følger visningsspråket i Windows. For å
prøve den norske utgaven uten norsk språkpakke kan appen startes med `--lang=nb`:

```
"C:\Program Files (x86)\Microsoft\Copilot\Application\copilotapp.exe" --lang=nb
```

Da er det meste på norsk: «Ny chat», «Send melding til Copilot», «Legg til og behandle
kilder», «Last opp filer», «Kopier svar», «Think deeper, modellvelger». Send-knappen
heter «Send» på begge språk. Navnene på modellene («Auto», «Think deeper») er på engelsk
også i den norske utgaven. Begge språk er prøvd med åtte vedlegg og avslag på for mange
filer.
