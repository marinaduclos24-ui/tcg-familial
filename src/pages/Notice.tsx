type Props = { title: string; text: string; actionLabel: string; onAction: () => void }

export default function Notice({ title, text, actionLabel, onAction }: Props) {
  return (
    <div className="screen screen-center">
      <div className="login">
        <h1 className="brand">{title}</h1>
        <p className="muted">{text}</p>
        <button type="button" className="primary" onClick={onAction}>
          {actionLabel}
        </button>
      </div>
    </div>
  )
}
