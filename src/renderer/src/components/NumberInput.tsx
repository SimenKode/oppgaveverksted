import { useEffect, useState } from 'react'

/** Number field that accepts both comma and point as decimal separator */
export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  className
}: {
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  step?: number
  className?: string
}) {
  const show = (v: number) => (Number.isFinite(v) ? String(v).replace('.', ',') : '')
  const [text, setText] = useState(show(value))
  useEffect(() => {
    const parsed = parseFloat(text.replace(',', '.'))
    if (parsed !== value) setText(show(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <input
      className={`num ${className ?? ''}`}
      inputMode="decimal"
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        let v = parseFloat(e.target.value.replace(',', '.'))
        if (!Number.isFinite(v)) return
        if (min !== undefined) v = Math.max(min, v)
        if (max !== undefined) v = Math.min(max, v)
        onChange(v)
      }}
      onBlur={() => setText(show(value))}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          let v = value + (e.key === 'ArrowUp' ? step : -step)
          v = Math.round(v * 100) / 100
          if (min !== undefined) v = Math.max(min, v)
          if (max !== undefined) v = Math.min(max, v)
          onChange(v)
        }
      }}
    />
  )
}
