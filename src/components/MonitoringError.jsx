export default function MonitoringError({ message, diagnostic, onRetry, retryLabel = 'Retry' }) {
  return <div className="ws-error" role="alert">
    {diagnostic?.title && <strong>{diagnostic.title}</strong>}
    <p>{message}</p>
    {diagnostic?.action && <p>{diagnostic.action}</p>}
    {onRetry && <button className="ws-secondary" onClick={onRetry}>{retryLabel}</button>}
  </div>
}
