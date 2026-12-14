// One shared dictionary for every monitoring screen. Each entry is
// [plain-English meaning, concrete example]. Keep entries to a sentence or two:
// the longer lessons live in Learn Monitoring.
export const glossary = Object.freeze({
  API: ['An agreement for how software asks other software to do work.', 'An online checkout can ask an API to look up a product.'],
  Endpoint: ['One address and HTTP method an API handles.', 'GET /orders/:id fetches one order, with :id standing in for its identifier.'],
  HTTP: ['The protocol browsers and services use to send requests and receive responses.', 'Opening a page sends an HTTP request; the server sends back an HTTP response.'],
  'HTTP status codes': ['A three-digit number that reports how a request ended.', '200 is success, 304 reuses a cached copy, 401 asks for sign-in, 404 means not found, and 500 or above is a server failure. A 4xx code is often expected behaviour, not a defect.'],
  Latency: ['How long an operation took, measured from the point that recorded it.', 'A database call that took 80 ms may include waiting and network time.'],
  Throughput: ['How many operations were observed in a given period.', '120 recorded requests in one minute means two were recorded each second on average.'],
  P50: ['The middle recorded duration. Half the measured operations took this long or less.', 'A P50 of 80 ms means half of the timed requests finished in 80 ms or less.'],
  P95: ['A duration at or below which about 95% of measured operations finished.', 'A high P95 can reveal slow requests even when the middle request is fast.'],
  P99: ['A duration near the slow end of the measured work. Small samples make it unstable.', 'With only ten requests, P99 mostly reflects the slowest request.'],
  Trace: ['A set of related timed operations that helps explain how work moved through a system.', 'One checkout trace may include an incoming request, a database call, and an outbound payment request.'],
  Span: ['One timed operation within a trace.', 'A span can represent a single database call. Its parent identifies the operation that started it.'],
  Telemetry: ['The events and measurements an application records and sends for investigation.', 'Logs tell you what was recorded. Traces show timed relationships. Some activity may go unrecorded.'],
  Log: ['A short record an application writes when something happens.', '"checkout.failed" with a time and a service name is a log. It says what the application noticed, not necessarily why it happened.'],
  'Database operation': ['A request to read or change information in a database.', 'A query may read an order. A recorded client duration can include time waiting for a connection.'],
  'Error rate': ['The fraction of measured operations counted as failures for that specific view.', 'Five failed requests among 100 recorded requests is 5% of the recorded sample.'],
  Dependency: ['Another component an operation calls to get work done.', 'An API might call a database or a service outside its team. The destination name may be unavailable.'],
  Deployment: ['A recorded change that delivered a version to an environment.', 'A latency change after a deployment is a reason to compare evidence, without assuming the deployment caused it.'],
  'Log severity': ['A label chosen by the application to convey the importance of a recorded event.', 'A worker can report WARN while retrying. An ERROR log may describe one failed task while the service continues running.'],
  Instrumentation: ['Code or configuration that records what an application does.', 'Without database instrumentation, the database can still be active even if traces contain no database spans.'],
  Service: ['One running program with a name, such as an API or a background worker.', 'A shop may have a storefront service and an inventory service that call each other.'],
  Environment: ['A separate place where the application runs.', 'Developers try changes in staging before real customers use them in production.'],
  'Application version': ['The release number the application reports about itself.', 'If errors appear only in version 1.4.0, start by reviewing what changed in that release.'],
})

// Public T.O. Analytics pages. Each path is a route in the t-o-analytics
// application and is listed in its sitemap; check both before adding another.
export const learningResources = Object.freeze({
  logs: { label: 'Splunk course: searching and reading logs', href: 'https://www.to-analytics.com/courses/splunk' },
  servers: { label: 'Linux course: working with servers', href: 'https://www.to-analytics.com/courses/linux' },
})
