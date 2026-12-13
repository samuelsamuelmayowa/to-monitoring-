// Keep transport errors distinct from empty telemetry and application availability.
export function monitoringDiagnostic(error) {
  const titles = {
    monitoring_migration_required: 'Monitoring migration required',
    monitoring_schema_mismatch: 'Monitoring schema or cache mismatch',
    monitoring_storage_permission_denied: 'Monitoring storage permissions need review',
    monitoring_storage_authentication_failed: 'Monitoring storage configuration needs review',
    monitoring_database_unavailable: 'Monitoring database unavailable',
    monitoring_query_timeout: 'Monitoring query timed out',
    monitoring_api_unavailable: 'Temporary monitoring API failure',
  }
  const code = error?.code || ''
  const status = error?.status
  return {
    code,
    title: titles[code] || (status === 401 ? 'Sign in required' : status === 403 ? 'Insufficient permissions' : status === 404 ? 'Application or monitoring route unavailable' : status === 429 ? 'Monitoring request limit reached' : 'Monitoring request unavailable'),
    action: error?.action || (status === 401 ? 'Sign in again, then retry.' : status === 403 ? 'Verify your application access and the allowed frontend origin.' : status === 404 ? 'Check the selected application and deployed backend version.' : status === 429 ? 'Wait before retrying.' : 'Retry shortly. If this continues, ask an administrator to review backend diagnostics. Storage errors do not establish application availability.'),
    retryable: error?.retryable !== false,
  }
}

export function telemetryEmptyState(status) {
  if (status?.error || typeof status?.data?.has_received !== 'boolean') return {
    title: 'No matching results; connection status unknown',
    message: 'The query returned no captured requests for these filters. Refresh the application status before concluding that no telemetry has been received.',
  }
  if (status.data.has_received === false) return {
    title: 'Application connection not verified',
    message: 'No retained HTTP telemetry has been received. Check the ingestion key, OTLP endpoint, instrumentation startup, and whether the application has handled a request. Older data may have expired.',
  }
  return {
    title: 'No matching results',
    message: status.data.connected ? 'HTTP telemetry has been received, but no captured requests match these filters and time range.' : 'HTTP telemetry was received previously, but none was recent at the last status check. Review filters and generate a request if appropriate. Missing telemetry does not mean the application is offline.',
  }
}
