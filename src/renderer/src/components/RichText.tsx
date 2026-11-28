import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Baseline,
  Bold,
  Brackets,
  Heading,
  Image as ImageIcon,
  Italic,
  Link,
  List,
  ListOrdered,
  Omega,
  RemoveFormatting,
  Sigma,
  Subscript,
  Superscript,
  Table,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  TextQuote,
  Underline
} from 'lucide-react'
import { decodeEntities, escapeHtml, hasMath, looksLikeHtml, normalizeStyles, sanitizeHtml } from '@shared/html'
import { renderLatex, renderMathInHtml } from '../lib/math'
import { forDisplay, forEditing, fromEditing } from '../lib/features'

/**
 * Rich-text field with what WISEflow's editor offers in the same fields:
 * bold, italic, underline, sub/superscript, text colour, lists, heading,
 * quote, alignment, link, table, image, formula (LaTeX) and special
 * characters. WISEflow pop-ups and file resources show as locked chips. Stores HTML limited
 * to the tags WISEflow keeps; text without markup stays plain text. Pasted
 * formatting is kept, cleaned the same way.
 *
 * compact: a one-line field with a small toolbar (answer options).
 * blanks: adds a button that turns the selection into a cloze blank.
 */
export function RichText({
  value,
  onChange,
  placeholder,
  minHeight = 60,
  allowImages = true,
  compact = false,
  blanks,
  label
}: {
  value: string
  onChange: (html: string) => void
  placeholder?: string
  minHeight?: number
  allowImages?: boolean
  compact?: boolean
  blanks?: 'text' | 'dropdown'
  /** Accessible name of the editable area */
  label?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const lastEmitted = useRef<string | null>(null)
  const saved = useRef<Range | null>(null)
  const [pop, setPop] = useState<null | 'link' | 'table' | 'formula' | 'chars' | 'color'>(null)
  const [focused, setFocused] = useState(false)

  // Only write into the DOM when the value changes from outside
  useEffect(() => {
    const el = ref.current
    if (!el || value === lastEmitted.current) return
    if (looksLikeHtml(value ?? '')) el.innerHTML = forEditing(value)
    else el.textContent = value ?? ''
    lastEmitted.current = value
  }, [value])

  const emit = () => {
    const el = ref.current
    if (!el) return
    let html = fromEditing(normalizeStyles(el.innerHTML))
    if (html === '<br>' || html === '<p><br></p>' || html === '<div><br></div>') html = ''
    // No markup left: store plain text (so "a < b" stays as typed)
    const out = looksLikeHtml(html) ? html : decodeEntities(html.replace(/&nbsp;/g, ' '))
    lastEmitted.current = out
    onChange(out)
  }

  const saveSelection = () => {
    const sel = window.getSelection()
    if (sel && sel.rangeCount && ref.current?.contains(sel.anchorNode)) saved.current = sel.getRangeAt(0).cloneRange()
  }
  const restoreSelection = () => {
    const el = ref.current
    if (!el) return
    el.focus()
    const sel = window.getSelection()
    if (saved.current && sel) {
      sel.removeAllRanges()
      sel.addRange(saved.current)
    }
  }
  const cmd = (c: string, arg?: string) => {
    restoreSelection()
    document.execCommand(c, false, arg)
    emit()
    saveSelection()
  }
  const insertHtml = (html: string) => cmd('insertHTML', html)
  const insertText = (text: string) => cmd('insertText', text)
  /** Colour and alignment as inline styles, the way WISEflow's editor writes them */
  const styled = (c: string, arg?: string) => {
    restoreSelection()
    document.execCommand('styleWithCSS', false, 'true')
    document.execCommand(c, false, arg)
    document.execCommand('styleWithCSS', false, 'false')
    emit()
    saveSelection()
  }
  /** The selected text becomes a blank: [[answer]] or [[answer|wrong choice]] */
  const blank = () => {
    restoreSelection()
    const sel = window.getSelection()?.toString().trim() ?? ''
    const answer = sel || 'svar'
    insertText(blanks === 'dropdown' ? `[[${answer}|galt valg]]` : `[[${answer}]]`)
  }

  async function image() {
    const img = await window.api.pickImage()
    if (img) insertHtml(`<img src="${img.dataUrl}" alt="${escapeHtml(img.name)}">`)
  }
  const toggleBlock = (tag: 'h3' | 'blockquote') => {
    const current = document.queryCommandValue('formatBlock').toLowerCase()
    cmd('formatBlock', current === tag ? 'p' : tag)
  }

  const btn = (title: string, icon: ReactNode, onClick: () => void, active = false) => (
    <button type="button" title={title} aria-label={title} className={active ? 'on' : ''} onClick={onClick}>
      {icon}
    </button>
  )
  const size = compact ? 15 : 17

  return (
    <div className={`richtext ${compact ? 'compact' : ''}`}>
      {(!compact || focused || pop) && (
        <div
          className="rt-toolbar"
          onMouseDown={(e) => {
            // Keep the text selection when a toolbar button is pressed
            if ((e.target as HTMLElement).closest('button')) e.preventDefault()
            saveSelection()
          }}
        >
          {btn('Fet', <Bold size={size} />, () => cmd('bold'))}
          {btn('Kursiv', <Italic size={size} />, () => cmd('italic'))}
          {btn('Understreket', <Underline size={size} />, () => cmd('underline'))}
          {btn('Senket skrift', <Subscript size={size} />, () => cmd('subscript'))}
          {btn('Hevet skrift', <Superscript size={size} />, () => cmd('superscript'))}
          {!compact && btn('Skriftfarge', <Baseline size={size} />, () => setPop(pop === 'color' ? null : 'color'), pop === 'color')}
          {!compact && (
            <>
              <span className="sep" />
              {btn('Punktliste', <List size={size} />, () => cmd('insertUnorderedList'))}
              {btn('Nummerert liste', <ListOrdered size={size} />, () => cmd('insertOrderedList'))}
              {btn('Overskrift', <Heading size={size} />, () => toggleBlock('h3'))}
              {btn('Sitat', <TextQuote size={size} />, () => toggleBlock('blockquote'))}
              {btn('Venstrejuster', <TextAlignStart size={size} />, () => styled('justifyLeft'))}
              {btn('Midtstill', <TextAlignCenter size={size} />, () => styled('justifyCenter'))}
              {btn('Høyrejuster', <TextAlignEnd size={size} />, () => styled('justifyRight'))}
              <span className="sep" />
              {btn('Lenke', <Link size={size} />, () => setPop(pop === 'link' ? null : 'link'), pop === 'link')}
              {btn('Tabell', <Table size={size} />, () => setPop(pop === 'table' ? null : 'table'), pop === 'table')}
              {allowImages && btn('Sett inn bilde', <ImageIcon size={size} />, image)}
            </>
          )}
          {btn('Formel (LaTeX)', <Sigma size={size} />, () => setPop(pop === 'formula' ? null : 'formula'), pop === 'formula')}
          {btn('Spesialtegn', <Omega size={size} />, () => setPop(pop === 'chars' ? null : 'chars'), pop === 'chars')}
          {blanks && btn(blanks === 'dropdown' ? 'Gjør det markerte til en rullgardin' : 'Gjør det markerte til et svarfelt', <Brackets size={size} />, blank)}
          <span className="sep" />
          {btn('Fjern formatering', <RemoveFormatting size={size} />, () => cmd('removeFormat'))}
        </div>
      )}
      {pop === 'link' && <LinkPop onClose={() => setPop(null)} onInsert={(url, text) => (text ? insertHtml(`<a href="${escapeHtml(url)}">${escapeHtml(text)}</a>`) : cmd('createLink', url))} hasSelection={!!saved.current && !saved.current.collapsed} />}
      {pop === 'table' && <TablePop onClose={() => setPop(null)} onInsert={insertHtml} />}
      {pop === 'formula' && <FormulaPop onClose={() => setPop(null)} onInsert={insertText} />}
      {pop === 'chars' && <CharsPop onClose={() => setPop(null)} onInsert={insertText} />}
      {pop === 'color' && (
        <ColorPop
          onClose={() => setPop(null)}
          onPick={(c) => {
            styled('foreColor', c)
            setPop(null)
          }}
        />
      )}
      <div
        ref={ref}
        className="rt-area"
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        role="textbox"
        aria-multiline={!compact}
        aria-label={label ?? placeholder}
        style={{ minHeight: compact ? undefined : minHeight }}
        onInput={emit}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          emit()
          setFocused(false)
        }}
        onKeyUp={saveSelection}
        onMouseUp={saveSelection}
        onPaste={(e) => {
          e.preventDefault()
          const html = e.clipboardData.getData('text/html')
          if (html) document.execCommand('insertHTML', false, sanitizeHtml(html.replace(/^[\s\S]*<!--StartFragment-->|<!--EndFragment-->[\s\S]*$/g, '')))
          else document.execCommand('insertText', false, e.clipboardData.getData('text/plain'))
          emit()
        }}
      />
      {hasMath(value ?? '') && (
        <div className="math-preview">
          <span className="muted small">Slik vises formlene:</span>
          <div className="rich" dangerouslySetInnerHTML={{ __html: renderMathInHtml(looksLikeHtml(value) ? forDisplay(value) : escapeHtml(value)) }} />
        </div>
      )}
    </div>
  )
}

function Pop({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="rt-pop" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="rt-pop-head">
        <strong>{title}</strong>
        <button type="button" className="close" aria-label="Lukk" onClick={onClose}>
          ×
        </button>
      </div>
      {children}
    </div>
  )
}

function LinkPop({ onClose, onInsert, hasSelection }: { onClose: () => void; onInsert: (url: string, text: string) => void; hasSelection: boolean }) {
  const [url, setUrl] = useState('https://')
  const [text, setText] = useState('')
  const ok = /^(https?:\/\/.+|mailto:.+)/i.test(url.trim())
  return (
    <Pop title="Sett inn lenke" onClose={onClose}>
      <label>
        Adresse
        <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} />
      </label>
      {!hasSelection && (
        <label>
          Tekst som vises
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="For eksempel: NVE-veileder 1/2019" />
        </label>
      )}
      <div className="row end">
        <button
          type="button"
          className="primary"
          disabled={!ok || (!hasSelection && !text.trim())}
          onClick={() => {
            onInsert(url.trim(), hasSelection ? '' : text.trim())
            onClose()
          }}
        >
          Sett inn
        </button>
      </div>
    </Pop>
  )
}

function TablePop({ onClose, onInsert }: { onClose: () => void; onInsert: (html: string) => void }) {
  const [rows, setRows] = useState(3)
  const [cols, setCols] = useState(3)
  const [header, setHeader] = useState(true)
  return (
    <Pop title="Sett inn tabell" onClose={onClose}>
      <div className="row">
        <label>
          Rader
          <input type="number" min={1} max={30} value={rows} onChange={(e) => setRows(Math.max(1, Math.min(30, Number(e.target.value) || 1)))} />
        </label>
        <label>
          Kolonner
          <input type="number" min={1} max={12} value={cols} onChange={(e) => setCols(Math.max(1, Math.min(12, Number(e.target.value) || 1)))} />
        </label>
        <label className="inline">
          <input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} /> Første rad er overskrift
        </label>
      </div>
      <div className="row end">
        <button
          type="button"
          className="primary"
          onClick={() => {
            const cell = (tag: string) => `<${tag}>&nbsp;</${tag}>`
            const tr = (tag: string) => `<tr>${Array.from({ length: cols }, () => cell(tag)).join('')}</tr>`
            const head = header ? `<thead>${tr('th')}</thead>` : ''
            const body = `<tbody>${Array.from({ length: header ? Math.max(1, rows - 1) : rows }, () => tr('td')).join('')}</tbody>`
            onInsert(`<table>${head}${body}</table><p><br></p>`)
            onClose()
          }}
        >
          Sett inn
        </button>
      </div>
    </Pop>
  )
}

function FormulaPop({ onClose, onInsert }: { onClose: () => void; onInsert: (text: string) => void }) {
  const [tex, setTex] = useState('')
  const [display, setDisplay] = useState(false)
  const examples: [string, string][] = [
    ['Brøk', '\\frac{a}{b}'],
    ['Potens', 'x^{2}'],
    ['Indeks', 'x_{i}'],
    ['Rot', '\\sqrt{x}'],
    ['Sum', '\\sum_{i=1}^{n} x_i'],
    ['Integral', '\\int_{a}^{b} f(x)\\,dx'],
    ['Enhet', '9{,}81\\ \\mathrm{m/s^2}']
  ]
  return (
    <Pop title="Sett inn formel" onClose={onClose}>
      <label>
        Formel i LaTeX
        <input autoFocus value={tex} onChange={(e) => setTex(e.target.value)} placeholder="For eksempel: Q = A \cdot v" className="mono" />
      </label>
      <div className="row wrap">
        {examples.map(([label, t]) => (
          <button type="button" key={label} onClick={() => setTex((x) => (x ? `${x} ${t}` : t))}>
            {label}
          </button>
        ))}
      </div>
      <label className="inline">
        <input type="checkbox" checked={display} onChange={(e) => setDisplay(e.target.checked)} /> På egen linje
      </label>
      {tex.trim() && <div className="formula-preview" dangerouslySetInnerHTML={{ __html: renderLatex(tex, display) }} />}
      <p className="muted small">
        WISEflow viser formelen likt. Den lagres i teksten mellom {display ? '\\[ og \\]' : '\\( og \\)'}, og kan rettes der.
      </p>
      <div className="row end">
        <button
          type="button"
          className="primary"
          disabled={!tex.trim()}
          onClick={() => {
            onInsert(display ? `\\[${tex.trim()}\\]` : `\\(${tex.trim()}\\)`)
            onClose()
          }}
        >
          Sett inn
        </button>
      </div>
    </Pop>
  )
}

/** Colours from WISEflow's own palette, readable on white */
const COLORS: [string, string][] = [
  ['Svart', '#000000'],
  ['Mørk grå', '#4d4d4d'],
  ['Rød', '#c0392b'],
  ['Oransje', '#d35400'],
  ['Grønn', '#1e8449'],
  ['Blå', '#1f5fa8'],
  ['Mørk blå', '#1b2a6b'],
  ['Lilla', '#7d3c98']
]

function ColorPop({ onClose, onPick }: { onClose: () => void; onPick: (color: string) => void }) {
  return (
    <Pop title="Skriftfarge" onClose={onClose}>
      <div className="colors">
        {COLORS.map(([name, c]) => (
          <button type="button" key={c} onClick={() => onPick(c)} title={name} aria-label={name}>
            <span className="swatch" style={{ background: c }} />
            {name}
          </button>
        ))}
      </div>
      <p className="muted small">Marker teksten først. «Fjern formatering» tar bort fargen igjen.</p>
    </Pop>
  )
}

const CHARS = '° ± × · ÷ − ≤ ≥ ≠ ≈ ∞ √ ∑ ∫ ∂ ∆ π µ Ω α β γ δ ε θ λ ρ σ τ φ ω → ← ↔ ⇒ ⇔ ‰ ² ³ ¹ ½ ¼ ¾ – — « » ’ € £ ∈ ∉ ⊂ ∪ ∩ ∀ ∃'.split(' ')

function CharsPop({ onClose, onInsert }: { onClose: () => void; onInsert: (text: string) => void }) {
  return (
    <Pop title="Spesialtegn" onClose={onClose}>
      <div className="chars">
        {CHARS.map((c) => (
          <button type="button" key={c} onClick={() => onInsert(c)} title={`Sett inn ${c}`}>
            {c}
          </button>
        ))}
      </div>
    </Pop>
  )
}
