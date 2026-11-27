# Stakk og lisenser

Alle avhengigheter er fri programvare. Programmet selv er GPL-3.0-or-later.

## Følger med i programmet (dependencies)

Lastes av hovedprosessen når programmet kjører.

| Navn | Versjon | Lisens | Hvorfor |
| --- | --- | --- | --- |
| pdfjs-dist | 6.5 | Apache-2.0 | Leser tekst fra PDF (emnebeskrivelse, pensum) |
| mammoth | 1.13 | BSD-2-Clause | Leser tekst fra Word-filer (.docx) |
| fflate | 0.8 | MIT | Leser PowerPoint-filer og lager QTI-pakken (zip) |

## Bygges inn i vinduet (devDependencies, buntet av Vite)

| Navn | Versjon | Lisens | Hvorfor |
| --- | --- | --- | --- |
| react, react-dom | 19.3 | MIT | Brukergrensesnittet |
| immer | 11.2 | MIT | Endringer i quizen med angre/gjør om |
| docx | 9.16 | MIT | Word-eksport for ekstern kontroll |
| lucide-react | 1.82 | ISC | Ikoner i verktøylinjene (bilde, lister, tabell, formel og så videre) |
| katex | 0.19 | MIT | Viser formler (LaTeX) i lesevisningen og i formelfeltet |
| @fontsource-variable/inter | 5.3 | OFL-1.1 | Brødtekst i USN-oppsettet (fri erstatning for USNs lisensierte skrift) |
| @fontsource-variable/fraunces | 5.3 | OFL-1.1 | Overskrifter i USN-oppsettet (fri erstatning for USNs lisensierte skrift) |

## Verktøy for utvikling og bygging

| Navn | Versjon | Lisens | Hvorfor |
| --- | --- | --- | --- |
| electron | 45.5 | MIT | Skrivebordsprogrammet |
| electron-vite | 6.0 | MIT | Bygger hovedprosess, preload og vindu |
| electron-builder | 26.18 | MIT | Lager zip og installasjonsprogram for Windows |
| vite, @vitejs/plugin-react | 8.4 / 6.3 | MIT | Bygging av vinduet |
| typescript | 6.0 | Apache-2.0 | Typesjekk |
| vitest | 5.1 | MIT | Tester |
| @types/node, @types/react, @types/react-dom | – | MIT | Typer |
