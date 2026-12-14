import { OTLP_URL } from './otelSetup.js'

// Pinned to the versions exercised by the backend's end-to-end log test.
export const LOG_INSTALL = 'npm install @opentelemetry/api@1.10.0 @opentelemetry/sdk-logs@3.1.1 @opentelemetry/resources@3.1.1 @opentelemetry/exporter-logs-otlp-http@0.301.2'
export const logsUrl = (traces = OTLP_URL) => traces.replace(/\/v1\/traces$/, '/v1/logs')
export const logEnv = traces => `MONITORING_LOGS_ENABLED=true
MONITORING_LOGS_ENDPOINT=${logsUrl(traces)}
MONITORING_LOGS_KEY=YOUR_PROJECT_SECRET
OTEL_SERVICE_NAME=shopping-api
OTEL_DEPLOYMENT_ENVIRONMENT=development
MONITORING_SERVICE_VERSION=1.0.0`
export const LOG_PINO = `const { createMonitoringLoggerFromEnv, pinoHook } = require('./monitoring-logs.cjs')
const monitor = createMonitoringLoggerFromEnv()
const log = require('pino')({ hooks: { logMethod: pinoHook(monitor) } })

log.info({ eventCode: 'order.created', route: '/orders', status: 201 }, 'Order created')
process.once('SIGTERM', () => monitor.shutdown())`
export const LOG_WINSTON = `const { createMonitoringLoggerFromEnv, winstonTransport } = require('./monitoring-logs.cjs')
const monitor = createMonitoringLoggerFromEnv()
const log = require('winston').createLogger({
  transports: [winstonTransport(require('winston-transport'), monitor)], // keep your existing transports too
})

log.info('Order created', { eventCode: 'order.created', route: '/orders', status: 201 })
process.once('SIGTERM', () => monitor.shutdown())`
