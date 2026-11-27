import { useEffect, useRef } from 'react'

/**
 * Small rich-text field (bold, italic, underline, lists, sub/superscript, image).
 * Stores simple HTML. Pasted text is inserted as plain text to keep the HTML clean.
 */
export function RichText({
  value,
  onChange,
  placeholder,
  minHeight = 60,
  allowImages = true
}: {
  value: string
  onChange: (html: string) => void
  placeholder?: string
  minHeight?: number
  allowImages?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  // Only write into the DOM when the value changes from outside
  useEffect(() => {
    const el = ref.current
    if (el && el.innerHTML !== value) el.innerHTML = value || ''
  }, [value])

  const emit = () => {
    const el = ref.current
    if (!el) return
    let html = el.innerHTML
    if (html === '<br>' || html === '<p><br></p>') html = ''
    onChange(html)
  }
  const cmd = (c: string, arg?: string) => {
    ref.current?.focus()
    document.execCommand(c, false, arg)
    emit()
  }
  async function image() {
    const img = await window.api.pickImage()
    if (img) cmd('insertHTML', `<img src="${img.dataUrl}" alt="${img.name.replace(/"/g, '')}" style="max-width:100%">`)
  }

  return (
    <div className="richtext">
      <div className="rt-toolbar" onMouseDown={(e) => e.preventDefault()}>
        <button type="button" title="Fet" onClick={() => cmd('bold')}>
          <b>F</b>
        </button>
        <button type="button" title="Kursiv" onClick={() => cmd('italic')}>
          <i>K</i>
        </button>
        <button type="button" title="Understreket" onClick={() => cmd('underline')}>
          <u>U</u>
        </button>
        <button type="button" title="Senket skrift" onClick={() => cmd('subscript')}>
          x<sub>2</sub>
        </button>
        <button type="button" title="Hevet skrift" onClick={() => cmd('superscript')}>
          x<sup>2</sup>
        </button>
        <button type="button" title="Punktliste" onClick={() => cmd('insertUnorderedList')}>
          • liste
        </button>
        <button type="button" title="Nummerert liste" onClick={() => cmd('insertOrderedList')}>
          1. liste
        </button>
        {allowImages && (
          <button type="button" title="Sett inn bilde" onClick={image}>
            Bilde
          </button>
        )}
        <button type="button" title="Fjern formatering" onClick={() => cmd('removeFormat')}>
          Tøm format
        </button>
      </div>
      <div
        ref={ref}
        className="rt-area"
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        style={{ minHeight }}
        onInput={emit}
        onBlur={emit}
        onPaste={(e) => {
          e.preventDefault()
          const text = e.clipboardData.getData('text/plain')
          document.execCommand('insertText', false, text)
        }}
      />
    </div>
  )
}
