import express, { type ErrorRequestHandler } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { pinoHttp } from 'pino-http';
import { randomUUID } from 'node:crypto';
import swagger from 'swagger-ui-express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { config, db, HttpError, send } from './core.js';
import { auth, users } from './auth.js';
import { bookings } from './bookings.js';
import { sports, venues } from './venues.js';
import { admin } from './admin.js';
import { spec } from './openapi.js';
import { fileURLToPath } from 'node:url';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.TRUST_PROXY);
app.use(pinoHttp({
  genReqId: (_req, res) => { const id = randomUUID(); res.setHeader('X-Request-Id', id); return id; },
  serializers: { req: req => ({ id: req.id, method: req.method }), res: res => ({ statusCode: res.statusCode }) },
  wrapSerializers: true,
  autoLogging: config.NODE_ENV !== 'test',
}));
app.use(helmet({ contentSecurityPolicy: {
  directives: { scriptSrc: ["'self'"], upgradeInsecureRequests: config.COOKIE_SECURE ? [] : null },
}, strictTransportSecurity: config.COOKIE_SECURE ? undefined : false }));
app.use(cors({
  origin: (origin, callback) => callback(null, Boolean(origin && config.APP_ORIGIN.includes(origin))),
  credentials: true, allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key'],
}));
app.use(rateLimit({
  windowMs: 60_000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.NODE_ENV === 'test',
  handler: (_req, res) => res.status(429).json({ error: { message: 'Too many requests. Try again in a minute.' } }),
}));
app.use(express.json({ limit: '32kb' }));
app.use(cookieParser());

const api = express.Router();
api.get('/health', (_req, res) => send(res, { status: 'ok' }));
api.get('/ready', async (_req, res) => {
  try { await db.$queryRaw`SELECT 1`; }
  catch { throw new HttpError(503, 'Database is unavailable.'); }
  return send(res, { status: 'ready' });
});
api.get('/openapi.json', (_req, res) => res.json(spec));
api.use('/docs', swagger.serve, swagger.setup(spec, { customSiteTitle: 'PlaySlot API' }));
api.use('/auth', auth);
api.use('/users', users);
api.use('/sports', sports);
api.use('/venues', venues);
api.use('/bookings', bookings);
api.use('/admin', admin);
app.use('/api/v1', api);
app.use('/api/v1', (_req, res) => res.status(404).json({ error: { message: 'Endpoint not found.' } }));
if (process.env.SERVE_WEB === 'true') {
  const webRoot = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));
  app.use(express.static(webRoot));

  app.get(/.*/, (req, res, next) => {
    if (!req.accepts('html') || /^\/(?:api|assets|images)(?:\/|$)/.test(req.path)) {
      return next();
    }
    res.sendFile('index.html', { root: webRoot });
  });
}
app.use((_req, res) => res.status(404).json({ error: { message: 'Endpoint not found.' } }));

const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  let status = 500;
  let message = 'Something went wrong. Try again.';
  let issues;
  if (error instanceof HttpError) ({ status, message } = error);
  else if (error instanceof z.ZodError) {
    status = 400;
    message = 'Check the information you provided.';
    issues = error.issues.map(issue => ({ path: issue.path.join('.'), message: issue.message }));
  } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') { status = 409; message = 'This record conflicts with an existing record.'; }
    if (error.code === 'P2025') { status = 404; message = 'Record not found.'; }
    if (error.code === 'P2003') { status = 409; message = 'A related record is missing or still in use.'; }
    if (error.code === 'P2034') { status = 409; message = 'Another request changed this record. Try again.'; }
  } else if (error?.type === 'entity.too.large') { status = 413; message = 'Request is too large.'; }
  else if (error?.type === 'entity.parse.failed') { status = 400; message = 'Request contains invalid JSON.'; }
  if (status === 500) req.log.error({ type: error?.name, code: error?.code }, 'Request failed');
  return res.status(status).json({ error: { message, requestId: req.id, ...(issues ? { issues } : {}) } });
};
app.use(errorHandler);
