# Formater

## WISEflow

WISEflow sin innholdsbank bygger på Learnosity. Eksporten er en JSON-fil med en liste
over *items*. Ett item er én seksjon i WISEflow. `definition.widgets` gir rekkefølgen på
spørsmålene (`questions`) og funksjonene (`features`, f.eks. passasje) i seksjonen.

Programmet lager nye referanser (UUID) ved hver eksport, så en import lager nye
seksjoner og rører aldri eksisterende.

### Bekreftet mot en ekte eksport fra WISEflow

Feltene under er sammenlignet med en JSON-eksport fra WISEflow (27.11.2026):

| Type | Learnosity-type |
| --- | --- |
| Flervalg (Blokk-UI) | `mcq` med `ui_style.type: "block"` |
| Essay | `longtextV2` |
| Klassifisering | `classification` |
| Merkelappbilde, dra og slipp | `imageclozeassociationV2` |
| Fyll ut tekst | `clozetext` |
| Matchliste (bare import) | `association` → klassifisering |
| Sorteringsliste (bare import) | `sortlist` → klassifisering |

### Ikke prøvd ennå: må testes med import i WISEflow

Bygget etter Learnosity sitt skjema. Lag gjerne én oppgave av hver type i WISEflow,
fyll ut «Kommentar for forfattere», eksporter, og sammenlign.

| Hva | Antakelse |
| --- | --- |
| Matematisk essay | `formulaessayV2`, symbolgrupper `basic` og `greek` |
| Kjemisk essay | `chemistryessayV2` |
| Tegning | `drawing`, med `image.source`, `line_width`, `line_color` |
| Filopplastning | `fileupload`, med `max_files` |
| Merkelappbilde, rullgardin | `imageclozedropdown` |
| Passasje | feature `sharedpassage`, med `heading` og `content` |
| Kommentar for forfattere | `instructor_stimulus` på spørsmålet. Fasiten legges i tillegg i seksjonens `note`. |
| Ordgrense | `max_length` (ord) og `show_word_limit` |
| Bilder | Lagres som `data:`-URL i fila. Om WISEflow ikke godtar det, må bildene lastes opp på nytt etter import. |
| `metadata.created_by` | Utelates, med mindre WISEflow-bruker-ID er satt i Innstillinger |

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
