import { useLayoutEffect, useRef } from 'react'

/**
 * A text field that grows with its content, so long answer options,
 * elements and rationales are never cut off. Enter does not add a line
 * break unless multiline is set.
 */
export function GrowText({
  value,
  onChange,
  placeholder,
  className,
  multiline = false
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
  multiline?: boolean
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [value])
  return (
    <textarea
      ref={ref}
      rows={1}
      className={`grow-text ${className ?? ''}`}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(multiline ? e.target.value : e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => {
        if (!multiline && e.key === 'Enter') e.preventDefault()
      }}
    />
  )
}
