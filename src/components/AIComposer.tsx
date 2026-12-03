import { SendHorizonal } from 'lucide-react'

interface Props {
  value: string
  disabled?: boolean
  placeholder?: string
  onChange: (value: string) => void
  onSubmit: () => void
}

export default function AIComposer({ value, disabled, placeholder = 'Ask AI, summarize, rewrite…', onChange, onSubmit }: Props) {
  return (
    <form
      className="ai-composer"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      <textarea
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        rows={2}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            onSubmit()
          }
        }}
      />
      <button type="submit" disabled={disabled || !value.trim()} aria-label="Send to AI">
        <SendHorizonal size={16} />
      </button>
    </form>
  )
}
