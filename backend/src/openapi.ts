type Field = { type: string; format?: string; items?: Field };
type Fields = Record<string, Field>;
const str = { type: 'string' };
const date = { type: 'string', format: 'date' };
const time = { type: 'string', description: 'ISO timestamp with offset or YYYY-MM-DDTHH:mm in the venue timezone.' };
const int = { type: 'integer' };
const bool = { type: 'boolean' };
const pagination = { page: int, limit: int };
const filters = { ...pagination, q: str, location: str, sportId: str, min: str, max: str, date, available: str, sort: str };
const bookingQuery = { ...pagination, sort: str, status: str };
const booking = { venueId: str, slotId: str, customerName: str, customerEmail: str, customerPhone: str };
const reason = { reason: str };
const venue = { name: str, sportId: str, location: str, address: str, description: str, rate: str, timezone: str,
  active: bool, images: { type: 'array', items: str }, amenities: { type: 'array', items: str }, hours: { type: 'array', items: { type: 'object', properties: { weekday: int, opens: int, closes: int } } } };
type Options = {
  access?: 'USER' | 'ADMIN' | 'account' | 'cookie';
  query?: Fields;
  requiredQuery?: string[];
  body?: Fields;
  optional?: string[];
  key?: boolean;
  status?: number;
  origin?: boolean;
};
const paths: Record<string, Record<string, unknown>> = {};
function route(method: string, path: string, summary: string, options: Options = {}) {
  const { access, query, body, key, status = 200, origin } = options;
  const swaggerPath = path.replace(/:(\w+)/g, '{$1}');
  const parameters = [...path.matchAll(/:(\w+)/g)].map(row => ({ name: row[1], in: 'path', required: true, schema: str }));
  for (const [name, schema] of Object.entries(query ?? {})) {
    parameters.push({ name, in: 'query', required: options.requiredQuery?.includes(name) ?? false, schema });
  }
  if (key) parameters.push({ name: 'Idempotency-Key', in: 'header', required: true, schema: str });
  const description = [
    access === 'ADMIN' ? 'Administrator role required.' : access === 'USER' ? 'Customer role required.' : '',
    origin ? 'Browser requests must have a configured Origin. Send the application Origin header from an API client.' : '',
  ].filter(Boolean).join(' ');
  const security = access === 'cookie' ? [{ refreshCookie: [] }] : access ? [{ bearerAuth: [] }] : [];
  const response = status === 204 ? { description: 'Success' } : { description: 'Success',
    content: { 'application/json': { schema: { type: 'object', required: ['data'], properties: { data: {} } } } } };
  (paths[swaggerPath] ??= {})[method] = {
    summary, description, tags: [path.split('/')[1]], security, parameters,
    ...(body ? { requestBody: { required: true, content: { 'application/json': { schema: { type: 'object',
      properties: body, required: Object.keys(body).filter(key => !options.optional?.includes(key)), additionalProperties: false,
    } } } } } : {}),
    responses: {
      [status]: response, ...(key ? { 200: { ...response, description: 'Idempotent replay' } } : {}),
      ...Object.fromEntries(Object.entries({ 400: 'Invalid request', 401: 'Authentication required', 403: 'Forbidden', 404: 'Not found',
        409: 'Conflict', 429: 'Rate limit exceeded', 503: 'Service unavailable' }).map(([code, description]) => [code, {
        description, content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
      }])),
    },
  };
}
route('post', '/auth/register', 'Create a customer account', { body: { name: str, email: str, phone: str, password: str }, optional: ['phone'], status: 201, origin: true });
route('post', '/auth/login', 'Start a session', { body: { email: str, password: str }, origin: true });
route('post', '/auth/refresh', 'Rotate the refresh token and issue an access token', { access: 'cookie', origin: true });
route('post', '/auth/logout', 'Revoke this device session', { access: 'cookie', status: 204, origin: true });
route('post', '/auth/logout-all', 'Revoke all sessions', { access: 'account', status: 204, origin: true });
route('get', '/auth/me', 'Get the current account', { access: 'account' });
route('patch', '/auth/change-password', 'Change the password and revoke all sessions', { access: 'account', body: { currentPassword: str, newPassword: str }, status: 204, origin: true });
route('get', '/users/me', 'Get profile', { access: 'account' });
route('patch', '/users/me', 'Update profile', { access: 'account', body: { name: str, phone: str } });
route('get', '/sports', 'List sports');
route('get', '/venues', 'Find public venues', { query: filters });
route('get', '/venues/:venueId', 'Get a public venue');
route('get', '/venues/:venueId/slots', 'List slots by local date', { query: { date }, requiredQuery: ['date'] });
route('post', '/bookings', 'Reserve a slot', { access: 'USER', key: true, body: booking, status: 201 });
route('get', '/bookings/me', 'List personal bookings', { access: 'USER', query: bookingQuery });
route('get', '/bookings/:bookingId', 'Get a personal booking', { access: 'USER' });
route('patch', '/bookings/:bookingId/cancel', 'Cancel a personal booking', { access: 'USER', body: reason });
route('get', '/admin/dashboard', 'Get booking and venue metrics', { access: 'ADMIN' });
route('get', '/admin/venues', 'List venues including inactive records', { access: 'ADMIN', query: filters });
route('get', '/admin/venues/:venueId', 'Get venue including inactive records', { access: 'ADMIN' });
route('post', '/admin/venues', 'Create a venue', { access: 'ADMIN', body: venue, optional: ['active'], status: 201 });
route('patch', '/admin/venues/:venueId', 'Update venue and its images, amenities and schedule', { access: 'ADMIN', body: venue });
route('delete', '/admin/venues/:venueId', 'Deactivate a venue', { access: 'ADMIN', status: 204 });
route('get', '/admin/venues/:venueId/slots', 'List all slot states by local date range', { access: 'ADMIN', query: { date, endDate: date }, requiredQuery: ['date'] });
route('post', '/admin/venues/:venueId/slots', 'Create a single slot', { access: 'ADMIN', body: { startAt: time, endAt: time }, status: 201 });
route('post', '/admin/venues/:venueId/slots/bulk', 'Generate up to seven days of slots', { access: 'ADMIN', body: { date, endDate: date, duration: int }, status: 201 });
route('patch', '/admin/slots/:slotId', 'Update an eligible slot', { access: 'ADMIN', body: { startAt: time, endAt: time, blocked: bool }, optional: ['startAt', 'endAt', 'blocked'] });
route('delete', '/admin/slots/:slotId', 'Delete a future slot without booking history', { access: 'ADMIN', status: 204 });
route('get', '/admin/bookings', 'Find bookings', { access: 'ADMIN', query: { ...bookingQuery, q: str, date, venueId: str, userId: str } });
route('get', '/admin/bookings/:bookingId', 'Get a booking', { access: 'ADMIN' });
route('patch', '/admin/bookings/:bookingId/cancel', 'Cancel an upcoming booking', { access: 'ADMIN', body: reason });
route('get', '/admin/users', 'List accounts and booking counts', { access: 'ADMIN', query: { ...pagination, q: str } });
route('get', '/health', 'Check process liveness');
route('get', '/ready', 'Check database readiness');
export const spec = {
  openapi: '3.1.0', info: { title: 'PlaySlot API', version: '1.0.0' }, servers: [{ url: '/api/v1' }], paths,
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, refreshCookie: { type: 'apiKey', in: 'cookie', name: 'playslot / __Secure-playslot' } },
    schemas: { Error: { type: 'object', properties: { error: { type: 'object', properties: { message: str, requestId: str, issues: { type: 'array', items: { type: 'object' } } } } } } },
  },
};
