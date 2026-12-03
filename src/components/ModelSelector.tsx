import type { AIProvider } from '../services/ai'

interface Props {
  providers: AIProvider[]
  provider: string
  model: string
  loading?: boolean
  onProviderChange: (id: string) => void
  onModelChange: (model: string) => void
}

export default function ModelSelector({ providers, provider, model, loading, onProviderChange, onModelChange }: Props) {
  const active = providers.find((p) => p.id === provider)
  return (
    <div className="ai-models">
      <label className="ai-model">
        <span>Provider</span>
        <select
          className="ai-select"
          value={provider}
          disabled={loading || providers.length === 0}
          onChange={(e) => onProviderChange(e.target.value)}
          aria-label="AI provider"
        >
          {providers.map((p) => (
            <option key={p.id} value={p.id} disabled={!p.available}>
              {p.label}{p.available ? '' : ' · unavailable'}
            </option>
          ))}
        </select>
      </label>
      <label className="ai-model">
        <span>Model</span>
        <select
          className="ai-select"
          value={model}
          disabled={loading || !active?.available || !active.models.length}
          onChange={(e) => onModelChange(e.target.value)}
          aria-label="AI model"
        >
          {active?.models.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      </label>
    </div>
  )
}
