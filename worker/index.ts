import { createApp, type Services } from './app';
import { printCode, resendEmail } from './email';
import { memoryStore } from './memoryStore';
import { bucketPhotos, memoryPhotos } from './photos';
import { databaseStore } from './store';

interface Env {
  DB: D1Database;
  PHOTOS: R2Bucket;
  AUTH_SECRET?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  ADMIN_EMAILS?: string;
}

const DEV = import.meta.env.DEV;
// `npm run dev:demo` needs no database. DEV is false in every real build.
const demo = DEV && import.meta.env.MODE === 'demo' ? { store: memoryStore(), photos: memoryPhotos() } : null;

const app = createApp((c): Services => {
  const env = c.env as Env;
  const secret = env.AUTH_SECRET || (DEV ? 'development-only' : '');
  if (secret.length < (DEV ? 1 : 32)) throw new Error('Set AUTH_SECRET to at least 32 random characters.');
  return {
    store: demo?.store ?? databaseStore(env.DB),
    photos: demo?.photos ?? bucketPhotos(env.PHOTOS),
    sendCode:
      env.RESEND_API_KEY && env.EMAIL_FROM ? resendEmail(env.RESEND_API_KEY, env.EMAIL_FROM) : DEV ? printCode : null,
    secret,
    admins: (env.ADMIN_EMAILS || (DEV ? 'admin@example.com' : ''))
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  };
});

export default app;
