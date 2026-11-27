# Formater

## WISEflow

WISEflow sin innholdsbank bygger på Learnosity. Eksporten er en JSON-fil med en liste
over *items*. Ett item er én seksjon i WISEflow. `definition.widgets` gir rekkefølgen på
spørsmålene (`questions`) og funksjonene (`features`, f.eks. passasje) i seksjonen.

Programmet lager nye referanser (UUID) ved hver eksport, så en import lager nye
seksjoner og rører aldri eksisterende.

### Bekreftet mot ekte eksporter fra WISEflow

Feltene under er sammenlignet med to JSON-eksporter fra WISEflow (27.11.2026):

| Type | Learnosity-type |
| --- | --- |
| Flervalg (Blokk-UI) | `mcq` med `ui_style.type: "block"` |
| Essay | `longtextV2` |
| Matematisk essay | `formulaessayV2`, med `is_math`, `formulaEditor` og symbolgrupper (`algebra`, `greek`) |
| Kjemisk essay | `chemistryessayV2`, symbolgrupper `chemistry` og `qwerty` |
| Klassifisering | `classification` |
| Merkelappbilde, dra og slipp | `imageclozeassociationV2` |
| Merkelappbilde, kandidaten skriver | `imageclozetext` (punkter i `response_positions`) |
| Fyll ut tekst | `clozetext` |
| Fyll ut tekst med rullgardin | `clozedropdown` (valg per felt i `possible_responses`) |
| Tegning | `drawing`, med `image.source` og farger som `rgba(...)` i `line_color` |
| Filopplastning | `fileupload`, med `allow_pdf/jpg/gif/png` og `max_files` |
| Passasje | feature `sharedpassage`, med `heading` og `content` |
| Kommentar for forfattere | `instructor_stimulus` |
| Vurderingsveiledning | `stimulus_review` (brukes aldri av programmet) |
| Matchliste (bare import) | `association` → klassifisering |
| Sorteringsliste (bare import) | `sortlist` → klassifisering |

### Ikke prøvd ennå

| Hva | Antakelse |
| --- | --- |
| Merkelappbilde med rullgardin | `imageclozedropdown` |
| Import av hele fila i WISEflow | Feltene er like eksportene, men selve importen er ikke prøvd. |
| Bilder | Lagres som `data:`-URL i fila. Om WISEflow ikke godtar det, må bildene lastes opp på nytt etter import. |
| `metadata.created_by` | Utelates, med mindre WISEflow-bruker-ID er satt i Innstillinger |

### Tekstfeltene i WISEflow

WISEflow bruker tekstbyggeren til Learnosity. Tabellen bygger på Learnosity sitt eget
skjema for spørsmålstypene (`questions.json`, versjon 2.228) og lista over tillatte
HTML-tagger (`html.json`), begge i Learnosity sitt offentlige QTI-verktøy på GitHub,
og på brukerhjelpen deres. Den er ikke prøvd mot en eksport med rikt innhold ennå (se
under).

| Felt | Hva WISEflow tar imot | Hos oss |
| --- | --- | --- |
| Oppgavetekst (`stimulus`), alle typer | Full tekstbygger: fet, kursiv, understreket, farge, skriftstørrelse, lister, innrykk, justering, lenke, bilde, formel, tabell, sitat, spesialtegn, overskrifter, lyd og video | Fet, kursiv, understreket, senket og hevet skrift, lister, overskrift, sitat, lenke, tabell, bilde, formel og spesialtegn |
| Kommentar for forfattere (`instructor_stimulus`) | Full tekstbygger | Som oppgaveteksten (fasit og sensorveiledning) |
| Passasje (`sharedpassage.content`) | Full tekstbygger, også MathML | Som oppgaveteksten |
| Overskrift på passasje | Ren tekst | Ren tekst |
| Svaralternativer i flervalg (`options[].label`) | HTML, også formler, bilder og tabeller | Kompakt felt: fet, kursiv, understreket, senket og hevet skrift, formel og spesialtegn |
| Begrunnelse per alternativ (`metadata.distractor_rationale_response_level`) | Tekstbygger, bare for forfattere | Følger med begge veier |
| Elementer, kolonne- og radtitler i klassifisering, merkelapper | Enkel tekstbygger | Ren tekst |
| Valg i rullgardin (fyll inn og merkelappbilde) | Ren tekst, ikke formler | Ren tekst |
| Teksten i fyll inn (`template`) | Full tekstbygger med svarfelt | Ren tekst med `[[svar]]`. Formatering, tabeller og bilder i teksten går tapt ved import |
| Vurderingsveiledning (`stimulus_review`) | Full tekstbygger | Redigeres ikke, men følger med uendret |

Det som gjelder alle felt:

- **Formler** skrives i LaTeX mellom `\(` og `\)` (i teksten) eller `\[` og `\]` (på egen
  linje). WISEflow viser dem bare når spørsmålet har `is_math`. Programmet setter
  `is_math` på alle spørsmål som har en formel, uansett felt. Formler vises med KaTeX
  under feltet og i lesevisningen.
- **Tillatte tagger:** a, abbr, blockquote, br, caption, code, col, colgroup, div, dl, dt,
  dd, em, figure, figcaption, h1–h6, hr, i, img, li, ol, p, pre, q, section, small, span,
  strong, sub, sup, table, tbody, thead, tfoot, tr, td, th, u, ul og MathML. Gjennomstreking,
  `font` og `style` er ikke med. Innlimt tekst fra Word og nettsider renses til denne lista,
  og stiler fjernes.
- **Rundtur:** Ved import tar programmet vare på hele widgeten fra WISEflow. Ved eksport
  legges bare feltene programmet redigerer, over den. Det programmet ikke kjenner
  (vurderingsveiledning, eksempelsvar, oppsett, tagger på seksjonen), kommer tilbake
  uendret. Byttes typen, lages delen på nytt.

Åpent til vi har en eksport med rikt innhold i hvert felt:

- Om WISEflow bruker Learnosity sin standard verktøylinje, og om senket og hevet skrift
  finnes der. Hva den enkle tekstbyggeren tillater (formler, bilder).
- Hvor WISEflow lagrer opplastede bilder, og om `data:`-bilder overlever importen.
- Hvilke attributter som overlever (`style`, `width`, `class`).
- Nøyaktig hvordan formeleditoren lagrer formler, og om WISEflow setter `is_math` på flervalg.
- Om alternativer pakkes i `<p>`, og om fasiten i klassifisering da også inneholder HTML.
- Hvordan lyd og video lagres.

### Poenggivning

Følger forfattermanualen (`src/shared/scoring.ts`). Hvert spørsmål får
`allow_negative_scores: false`; negative poengsummer må i tillegg skrus av i
oppgavesettet. Når en importert oppgave hadde en annen poenggivning, sier programmet
fra om endringen.

## Canvas (QTI 1.2)

Zip-pakke med `imsmanifest.xml` og én prøve i QTI 1.2, slik Canvas Classic Quizzes
eksporterer. New Quizzes kan også importere den.

Ikke prøvd i Canvas ennå. Antakelser:

- Bilder legges i `web_resources/images/` og vises til som `$IMS-CC-FILEBASE$/images/…`.
- Klassifisering blir «koble sammen». Hver rute (rad × kolonne) blir et valg til høyre.
  Feil elementer får valget «Hører ikke til noen kategori».
- Klassifisering, fyll inn og merkelappbilde gir poeng per riktig svar.
- Merkelappbilde blir flere nedtrekksmenyer med bildet over. Dra-og-slipp-varianten
  tilbyr alle merkelappene i hver meny.
- Fyll inn tekst har ett riktig svar per felt. Canvas skiller ikke mellom store og små
  bokstaver.
- Hver del av en sammensatt oppgave blir et eget Canvas-spørsmål, med «(1/3)» osv. i
  tittelen.
- Fasiten legges i den generelle tilbakemeldingen til spørsmålet. Sjekk
  quizinnstillingene om studentene skal se den.

## Word

To varianter: med fasit, poenggivning og markering av riktige svar (for tilsynssensor),
og uten (slik kandidaten ser oppgavene). Hver oppgave starter på ny side.

## Svarformatet fra Copilot

Copilot svarer med én JSON-kodeblokk. Feltet `oppgaveverksted` er `"oppgaver"` eller
`"kontroll"`, og forteller programmet hva slags svar det er. Nøklene er norske
(`tittel`, `deler`, `oppgavetekst`, `alternativer`, `fasit` …). Malen står i hver melding
programmet lager; se `src/shared/ai/prompts.ts` og `src/shared/ai/schema.ts`.
