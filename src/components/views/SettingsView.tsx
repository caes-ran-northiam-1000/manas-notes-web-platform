import SettingsDock from '../dock/SettingsDock'

interface Props {
  noteCount: number
  syncStatus: string
  onOpenAssistant: () => void
  onQuickSwitch: () => void
}

export default function SettingsView({ noteCount, syncStatus, onOpenAssistant, onQuickSwitch }: Props) {
  return (
    <div className="settings-view">
      <header className="settings-view__head">
        <h1>Settings</h1>
        <p>Workspace preferences, AI providers, and shortcuts.</p>
      </header>
      <SettingsDock
        noteCount={noteCount}
        syncStatus={syncStatus}
        onOpenAssistant={onOpenAssistant}
        onQuickSwitch={onQuickSwitch}
      />
    </div>
  )
}
