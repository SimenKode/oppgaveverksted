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
    const outside = (min !== undefined && parsed < min) || (max !== undefined && parsed > max)
    if (parsed !== value && !outside) setText(show(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <input
      className={`num ${className ?? ''}`}
      inputMode="decimal"
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        const v = parseFloat(e.target.value.replace(',', '.'))
        if (!Number.isFinite(v)) return
        // Only pass values inside the range while typing; the field is
        // corrected when the lecturer leaves it (typing 40000 passes 4 first).
        if ((min !== undefined && v < min) || (max !== undefined && v > max)) return
        onChange(v)
      }}
      onBlur={() => {
        const v = parseFloat(text.replace(',', '.'))
        if (Number.isFinite(v)) {
          const c = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v))
          if (c !== value) onChange(c)
          setText(show(c))
        } else setText(show(value))
      }}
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
