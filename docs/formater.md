# Formater

## WISEflow

WISEflow sin innholdsbank bygger på Learnosity. Eksporten er en JSON-fil med en liste
over *items*. Ett item er én seksjon i WISEflow. `definition.widgets` gir rekkefølgen på
spørsmålene (`questions`) og funksjonene (`features`, f.eks. passasje) i seksjonen.

Programmet lager nye referanser (UUID) ved hver eksport, så en import lager nye
seksjoner og rører aldri eksisterende.

### Bekreftet mot ekte eksporter fra WISEflow

Feltene under er sammenlignet med to JSON-eksporter fra WISEflow (27.11.2026), og med en eksport med rik tekst i hvert felt (28.11.2026):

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
| Bilder | Nye bilder lagres som `data:`-URL i fila. Om WISEflow ikke godtar det, må bildene lastes opp på nytt etter import. Bilder fra WISEflow beholder adressen sin. |
| `metadata.created_by` | Utelates, med mindre WISEflow-bruker-ID er satt i Innstillinger |

### Tekstfeltene i WISEflow

Bekreftet mot en eksport fra WISEflow med så rik tekst som mulig i hvert felt
(28.11.2026: merkelappbilde, tegning, kjemisk essay, filopplasting med passasje,
matematisk essay og fyll ut med rullgardin), og mot HTML-en fra redigeringssiden.

**Verktøylinja i WISEflow** (full tekstbygger): fet, kursiv, understreket, skriftfarge,
understreket indikator, fjern formatering, skriftstørrelse, nummerert liste, punktliste,
innrykk ut og inn, venstre-, midt-, høyre- og blokkjustering, lenke, fjern lenke, bilde,
matematikk (LaTeX/MathML), tabell, blokksitat, spesialtegn, «Enkel funksjon» (popup),
«Ressurs» (fil som lenke), ARIA-etikett, angre og gjør om, stiler og HTML-kildekode.
Det er ingen knapp for senket og hevet skrift.

| Felt | Hva WISEflow tar imot | Hos oss |
| --- | --- | --- |
| Oppgavetekst (`stimulus`), alle typer | Full tekstbygger | Fet, kursiv, understreket, senket og hevet skrift, skriftfarge, lister, overskrift, sitat, justering, lenke, tabell, bilde, formel og spesialtegn. Popup og ressurser vises som låste brikker og blir med uendret |
| Kommentar for forfattere (`instructor_stimulus`) | Full tekstbygger, også på passasjen | Som oppgaveteksten (fasit og sensorveiledning) |
| Passasje (`sharedpassage.content`) | Full tekstbygger | Som oppgaveteksten |
| Overskrift på passasje | Ren tekst | Ren tekst |
| Teksten i fyll inn (`template`) | Full tekstbygger med `{{response}}` for hvert felt | Samme tekstbygger, med `[[svar\|gale valg]]` for hvert felt og en knapp som gjør det markerte til et felt |
| Valg i rullgardin (fyll inn og merkelappbilde) | Ren tekst | Ren tekst. Fasiten er strengene i `validation.valid_response.value` |
| Svaralternativer i flervalg (`options[].label`) | HTML | Kompakt felt: fet, kursiv, understreket, senket og hevet skrift, formel og spesialtegn |
| Begrunnelse per alternativ (`metadata.distractor_rationale_response_level`) | Tekstbygger, bare for forfattere | Følger med begge veier |
| Forklaring på feil svar (`metadata.distractor_rationale`) | Tekstbygger (matematisk essay, rullgardin) | Redigeres ikke, men følger med uendret |
| Elementer, kolonne- og radtitler i klassifisering, merkelapper | Enkel tekstbygger | Ren tekst |
| Vurderingsveiledning (`stimulus_review`) | Full tekstbygger | Redigeres ikke, men følger med uendret |

#### Bekreftet

- **Formler** står som `\(...\)` rett i teksten, uten innpakning. WISEflow setter
  `is_math: true` på alle spørsmålstyper med formler, også tegning, merkelappbilde og
  rullgardin. Programmet gjør det samme for alle felt.
- **Bilder** lastet opp i WISEflow lagres som
  `https://api.eu.wiseflow.io/link-signer/v1/static/…/images/<uuid>`, som `<img alt src>`
  uten bredde og høyde. Bakgrunnen i tegning ligger i `image.source` (med `alt`, `width`,
  `height`), bildet i merkelappbilde i `image.src` (med `width`, `height` og `title` som
  bildetekst). Programmet leser `title` som alternativ tekst og skriver den tilbake. Bildene
  krever innlogging i WISEflow, så programmet viser bildeteksten i stedet når bildet ikke
  kan hentes.
- **Skriftfarge** lagres som `<span style="color:#rrggbb;">`. Programmet skriver farge på
  samme måte, og justering som `style="text-align:…"` på avsnittet (justering er ikke med
  i eksporten, men er CKEditors vanlige form).
- **Tabeller** får `class="table"`.
- **Ressurs** (fil som lenke):
  `<span class="resource"><a class="lrn_cke_resourcewidget_a" href="…/applications/<uuid>">filnavn</a></span>`,
  noen ganger med `data-widget`, `data-file-name` og `target="_blank"`.
- **Popup** («Enkel funksjon»): `<span class="learnosity-feature" data-type="popup"
  data-display_text="…" data-content="…" data-image_url="…" data-simplefeature_id="…">`.
  Kopieres popupen til et annet felt i WISEflow, mister den dataene og blir en tom
  `span.learnosity-feature`, som WISEflow viser som «Unknown Feature type».
- **Søppel fra CKEditor** som programmet vasker bort ved import: bokmerker
  (`<span id="cke_bm_…">&nbsp;</span>`), tomme `<span>` med null-bredde-mellomrom og
  `<div class="lrn_clearfix">Unknown Feature type</div>`.
- **Andre felt som følger med uendret:** `photo_capture` på filopplasting, `symbols` på
  matematisk og kjemisk essay (for eksempel `["algebra","units_si"]`),
  `response_container.pointer` og `aria_labels` på merkelappbilde, `metadata.lexile`,
  `metadata.flesch_kincaid` og `instructor_stimulus` på passasjen, og `labels` på seksjonen.
- **Poenggivningen** i WISEflow er `partialMatch` med `allow_negative_scores: true` som
  standard. Programmet bytter til manualens regler og sier fra.

#### Det som gjelder alle felt

- **Tillatte tagger:** a, abbr, blockquote, br, caption, code, col, colgroup, div, dl, dt,
  dd, em, figure, figcaption, h1–h6, hr, i, img, li, ol, p, pre, q, section, small, span,
  strong, sub, sup, table, tbody, thead, tfoot, tr, td, th, u, ul og MathML. Innlimt tekst
  fra Word og nettsider renses til denne lista. Av stiler beholdes bare farge og
  skriftstørrelse på `span` og justering på avsnitt, og av klasser bare dem WISEflow bruker
  (`table`, `resource`, `learnosity-feature`, `lrn_cke_resourcewidget_a`).
- **Rundtur:** Ved import tar programmet vare på hele widgeten fra WISEflow. Ved eksport
  legges bare feltene programmet redigerer, over den. Det programmet ikke kjenner
  (vurderingsveiledning, eksempelsvar, oppsett, symbolgrupper, tagger på seksjonen),
  kommer tilbake uendret. Byttes typen, lages delen på nytt.
- **Utenfor WISEflow** (Canvas, Word og meldinger til Copilot) blir popup til teksten med
  innholdet i parentes, og ressurser til vanlige lenker.

#### Åpent

- Om WISEflow viser senket og hevet skrift (`sub`/`sup`) som programmet lager. Taggene er
  tillatt, men verktøylinja har ingen knapp for dem.
- Om `data:`-bilder overlever importen i WISEflow.
- Hva den enkle tekstbyggeren (klassifisering, merkelapper) tillater.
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
