import { useEffect, useState } from 'react'
import { useApp } from '../state'
import { COPILOT_TARGET_LABELS, copilotUri, defaultSettings, type CopilotTarget } from '@shared/settings'
import { NumberInput } from '../components/NumberInput'

export function SettingsView() {
  const { settings, setSettings, toast } = useApp()
  const [info, setInfo] = useState<{ version: string; userData: string } | null>(null)
  useEffect(() => {
    void window.api.appInfo().then(setInfo)
  }, [])
  const set = (patch: Partial<typeof settings>) => setSettings({ ...settings, ...patch })

  return (
    <div className="page narrow">
      <h1>Innstillinger</h1>

      <section className="card">
        <h2>USN-oppsett</h2>
        <label className="inline">
          <input type="checkbox" checked={settings.usn} onChange={(e) => set({ usn: e.target.checked })} />
          Bruk USN-oppsett
        </label>
        <p className="muted small">
          Farger og skrift i tråd med USNs visuelle profil, og et emnesøk under «Emne og pensum»: velg emnekode, år og semester, så bygges lenken til emneplanen.
          Søket henter emnelisten fra USNs egne emneplansider. Skriftene er frie erstatninger (Fraunces og Inter), ikke USNs egne.
        </p>
      </section>

      <section className="card">
        <h2>Copilot</h2>
        <label className="inline">
          <input type="checkbox" checked={settings.autoCopilot} onChange={(e) => set({ autoCopilot: e.target.checked })} />
          La programmet kjøre Copilot-appen selv (sende meldingen og hente svaret)
        </label>
        <label className="inline">
          <input type="checkbox" checked={settings.thinkDeeper} onChange={(e) => set({ thinkDeeper: e.target.checked })} />
          Velg «Think deeper» i Copilot
        </label>
        <label>
          «Åpne Copilot» åpner
          <select value={settings.copilotTarget} onChange={(e) => set({ copilotTarget: e.target.value as CopilotTarget })}>
            {(Object.keys(COPILOT_TARGET_LABELS) as CopilotTarget[]).map((k) => (
              <option key={k} value={k}>
                {COPILOT_TARGET_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
        {settings.copilotTarget === 'custom' && (
          <label>
            Adresse (begynner med ms-copilot: eller https://)
            <input value={settings.copilotCustom} onChange={(e) => set({ copilotCustom: e.target.value })} />
          </label>
        )}
        <div className="row">
          <button
            onClick={async () => {
              try {
                await window.api.openCopilot(copilotUri(settings))
              } catch (e) {
                toast((e as Error).message, 'feil')
              }
            }}
          >
            Prøv å åpne Copilot
          </button>
          <span className="muted small">Bruk Copilot med jobbkontoen din (Entra ID), slik universitetet krever.</span>
        </div>
        <label>
          Maks tegn per melding
          <NumberInput value={settings.maxMessageChars} min={2000} step={1000} onChange={(v) => set({ maxMessageChars: v })} />
          <span className="muted small">Lengre meldinger deles opp. Senk tallet hvis Copilot sier at meldingen er for lang.</span>
        </label>
        <label>
          Maks tegn kildetekst per bestilling
          <NumberInput value={settings.maxSourceChars} min={0} step={5000} onChange={(v) => set({ maxSourceChars: v })} />
          <span className="muted small">Lengre pensum kortes ned. Legg heller ved store filer direkte i Copilot.</span>
        </label>
        <label>
          Oppgaver per runde
          <NumberInput value={settings.perRound} min={1} max={50} step={1} onChange={(v) => set({ perRound: v })} />
          <span className="muted small">Copilot kan kutte svar som blir for lange. 8–12 er trygt.</span>
        </label>
        <label>
          Oppgaver per kvalitetskontroll
          <NumberInput value={settings.reviewBatch} min={1} max={50} step={1} onChange={(v) => set({ reviewBatch: v })} />
          <span className="muted small">Copilot kan feile når svaret blir svært langt. Kontrollen deles i grupper av denne størrelsen.</span>
        </label>
        <label>
          Filer per melding i Copilot
          <NumberInput value={settings.filesPerMessage} min={1} max={20} step={1} onChange={(v) => set({ filesPerMessage: v })} />
          <span className="muted small">
            Copilot tar bare noen få vedlegg i hver melding (5 eller 3, avhengig av kontoen). Flere filer sendes i korte meldinger før selve oppdraget.
            Programmet setter tallet ned selv hvis Copilot sier nei.
          </span>
        </label>
        <label className="inline">
          <input type="checkbox" checked={settings.sourcesInReview} onChange={(e) => set({ sourcesInReview: e.target.checked })} />
          Ta med emne og pensum i kvalitetskontrollen
        </label>
        <label className="inline">
          <input type="checkbox" checked={settings.watchClipboard} onChange={(e) => set({ watchClipboard: e.target.checked })} />
          Hent svaret fra Copilot automatisk fra utklippstavlen
        </label>
      </section>

      <section className="card">
        <h2>WISEflow</h2>
        <label className="inline">
          <input type="checkbox" checked={settings.answerKeyInNote} onChange={(e) => set({ answerKeyInNote: e.target.checked })} />
          Legg også fasiten i seksjonens forfatternotat
        </label>
        <label>
          WISEflow-bruker-ID (valgfritt)
          <input
            value={settings.wiseflowUserId ?? ''}
            placeholder="Står som created_by i en eksport fra WISEflow"
            onChange={(e) => {
              const n = parseInt(e.target.value, 10)
              set({ wiseflowUserId: Number.isFinite(n) ? n : null })
            }}
          />
        </label>
      </section>

      <div className="row">
        <button onClick={() => setSettings(defaultSettings())}>Tilbakestill innstillingene</button>
      </div>
      {info && (
        <p className="muted small">
          Oppgaveverksted {info.version}. Innstillinger og autolagring: {info.userData}. Fri programvare (GPL-3.0-or-later).
        </p>
      )}
    </div>
  )
}
