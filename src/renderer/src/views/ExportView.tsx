import { useState } from 'react'
import { useApp } from '../state'
import { lintProject } from '@shared/lint'
import { projectToWiseflow } from '@shared/formats/wiseflow'
import { projectToQtiZip } from '@shared/formats/qti'
import { projectToDocx } from '@shared/formats/docx'
import { projectPoints } from '@shared/model'
import { fmt } from '@shared/scoring'
import { ask } from '../components/Ask'

function baseName(p: { title: string; courseCode: string }): string {
  return ([p.courseCode, p.title].filter(Boolean).join(' ') || 'prove').replace(/[\\/:*?"<>|]+/g, '-')
}

export function ExportView() {
  const { project, settings, toast, setView, select } = useApp()
  const [busy, setBusy] = useState('')
  const issues = lintProject(project)
  const errors = issues.filter((i) => i.level === 'feil')
  const hasImages = project.tasks.some((t) => t.parts.some((p) => (p.type === 'imagelabel' || p.type === 'drawing') && p.image?.src.startsWith('data:')))
  const hasRaw = project.tasks.some((t) => t.parts.some((p) => p.type === 'raw'))
  const name = baseName(project)

  async function run(label: string, f: () => Promise<string | null>) {
    if (errors.length) {
      const go = await ask({
        title: 'Prøven har feil',
        message: `Prøven har ${errors.length} feil som bør rettes før eksport. De står i lista på denne siden.`,
        buttons: [
          { value: 'cancel', label: 'Rett feilene først', primary: true },
          { value: 'go', label: 'Eksporter likevel' }
        ],
        cancel: 'cancel'
      })
      if (go !== 'go') return
    }
    setBusy(label)
    try {
      const path = await f()
      if (path) toast(`Lagret ${path}`)
    } catch (e) {
      toast(`Eksporten feilet: ${(e as Error).message}`, 'feil')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="page">
      <h1>Eksport</h1>
      <p className="lead">
        {project.tasks.length} oppgaver, {fmt(projectPoints(project))} poeng.
      </p>

      {errors.length > 0 && (
        <section className="card bad-card">
          <h2>Rett dette først</h2>
          <ul className="issues">
            {errors.map((i, k) => {
              const t = project.tasks.find((x) => x.id === i.taskId)
              return (
                <li key={k} className="feil">
                  <button
                    className="link"
                    onClick={() => {
                      select(i.taskId)
                      setView('oppgaver')
                    }}
                  >
                    {t?.title || 'Oppgave'}
                  </button>
                  : {i.message}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <div className="export-grid">
        <section className="card">
          <h2>WISEflow</h2>
          <p>JSON-fil du importerer i innholdsbanken i WISEflow. Hver oppgave blir én seksjon.</p>
          <button
            className="primary"
            disabled={!!busy || !project.tasks.length}
            onClick={() =>
              run('wf', () =>
                window.api.saveFile(
                  `${name} WISEflow.json`,
                  'WISEflow-import (JSON)',
                  ['json'],
                  JSON.stringify(
                    projectToWiseflow(project, { createdBy: settings.wiseflowUserId ?? undefined, answerKeyInNote: settings.answerKeyInNote }),
                    null,
                    1
                  )
                )
              )
            }
          >
            {busy === 'wf' ? 'Lager fila' : 'Lagre WISEflow-fil'}
          </button>
          <div className="checklist">
            <strong>Husk i WISEflow:</strong>
            <ul>
              <li>
                Skru <strong>av</strong> negative poengsummer i oppgavesettet (FLOWmulti).
              </li>
              <li>Fasiten ligger i «Kommentar for forfattere». Bruk aldri vurderingsveiledningen til fasit hvis kandidatene ikke skal se den.</li>
              <li>Forhåndsvis oppgavesettet som deltaker før du lager Flowversjon.</li>
              <li>Rekkefølgen du importerer seksjoner i, styrer rekkefølgen i PDF-eksporten.</li>
              {hasImages && <li>Bildene ligger inne i fila. Sjekk at de vises etter import; last dem opp på nytt i WISEflow om ikke.</li>}
              {hasRaw && <li>Oppgaver av typer programmet ikke kan redigere, blir med uendret.</li>}
            </ul>
          </div>
        </section>

        <section className="card">
          <h2>Canvas</h2>
          <p>QTI-pakke (.zip) for import under Emneinnstillinger → Importer emneinnhold → «QTI .zip-fil».</p>
          <button className="primary" disabled={!!busy || !project.tasks.length} onClick={() => run('qti', () => window.api.saveFile(`${name} Canvas QTI.zip`, 'QTI-pakke', ['zip'], projectToQtiZip(project)))}>
            {busy === 'qti' ? 'Lager fila' : 'Lagre QTI-pakke'}
          </button>
          <div className="checklist">
            <strong>Slik blir typene i Canvas:</strong>
            <ul>
              <li>Flervalg → flervalg (ett riktig) eller flere svar (flere riktige)</li>
              <li>Klassifisering → koble sammen (matching)</li>
              <li>Fyll inn tekst → fyll inn flere felt</li>
              <li>Merkelappbilde → flere nedtrekksmenyer med bildet over</li>
              <li>Essay (alle tre) → essay · Tegning og filopplasting → filopplasting</li>
              <li>Passasje → tekst uten spørsmål</li>
            </ul>
            <span className="muted small">Canvas sine poengregler for delvis riktige svar er ikke de samme som i WISEflow. Sjekk quizinnstillingene etter import.</span>
          </div>
        </section>

        <section className="card">
          <h2>Word for ekstern kontroll</h2>
          <p>Oppgavesettet som Word-dokument, til tilsynssensor eller kollegaer.</p>
          <div className="row">
            <button
              className="primary"
              disabled={!!busy || !project.tasks.length}
              onClick={() => run('docx1', async () => window.api.saveFile(`${name} med fasit.docx`, 'Word-dokument', ['docx'], await projectToDocx(project, { withAnswers: true })))}
            >
              {busy === 'docx1' ? 'Lager fila' : 'Med fasit og poenggivning'}
            </button>
            <button
              disabled={!!busy || !project.tasks.length}
              onClick={() => run('docx2', async () => window.api.saveFile(`${name} uten fasit.docx`, 'Word-dokument', ['docx'], await projectToDocx(project, { withAnswers: false })))}
            >
              {busy === 'docx2' ? 'Lager fila' : 'Uten fasit (slik kandidaten ser det)'}
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
