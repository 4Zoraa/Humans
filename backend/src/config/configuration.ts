export interface AppConfig {
  port: number;
  frontendUrl: string;
  nodeEnv: string;
  appTimezone: string;
  trustProxy: boolean;
  database: {
    url: string | undefined;
  };
  jwt: {
    accessSecret: string | undefined;
    refreshSecret: string | undefined;
    accessTtl: string;
    refreshTtl: string;
    refreshRememberTtl: string;
    issuer: string;
    audience: string;
  };
  auth: {
    initialAdminSetupSecret: string | undefined;
  };
  cookie: {
    secure: boolean;
    sameSite: 'lax' | 'strict' | 'none';
    domain: string | undefined;
    csrfName: string;
    refreshName: string;
  };
  throttle: {
    ttlMs: number;
    limit: number;
    loginTtlMs: number;
    loginLimit: number;
  };
  google: {
    clientId: string | undefined;
    clientSecret: string | undefined;
    redirectUri: string | undefined;
  };
  security: {
    tokenEncryptionKey: string | undefined;
  };
}

const toInt = (value: string | undefined, fallback: number): number => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const toBool = (value: string | undefined, fallback: boolean): boolean => {
  if (value === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
};

const toSameSite = (value: string | undefined): 'lax' | 'strict' | 'none' => {
  if (value === 'strict' || value === 'none' || value === 'lax') return value;
  return 'lax';
};

export default (): AppConfig => {
  const nodeEnv = process.env.NODE_ENV || 'development';
  return {
    port: toInt(process.env.BACKEND_PORT, 3000),
    frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
    nodeEnv,
    appTimezone: process.env.APP_TIMEZONE || 'Asia/Jakarta',
    trustProxy: toBool(process.env.TRUST_PROXY, false),
    database: {
      url: process.env.DATABASE_URL,
    },
    jwt: {
      accessSecret: process.env.JWT_ACCESS_SECRET,
      refreshSecret: process.env.JWT_REFRESH_SECRET,
      accessTtl: process.env.JWT_ACCESS_TTL || '15m',
      refreshTtl: process.env.JWT_REFRESH_TTL || '1d',
      refreshRememberTtl: process.env.JWT_REFRESH_REMEMBER_TTL || '30d',
      issuer: process.env.JWT_ISSUER || 'humans-api',
      audience: process.env.JWT_AUDIENCE || 'humans-web',
    },
    auth: {
      initialAdminSetupSecret: process.env.INITIAL_ADMIN_SETUP_SECRET,
    },
    cookie: {
      secure: toBool(process.env.COOKIE_SECURE, nodeEnv === 'production'),
      sameSite: toSameSite(process.env.COOKIE_SAME_SITE),
      domain: process.env.COOKIE_DOMAIN || undefined,
      csrfName: process.env.CSRF_COOKIE_NAME || 'humans_csrf',
      refreshName: process.env.REFRESH_COOKIE_NAME || 'humans_refresh_token',
    },
    throttle: {
      ttlMs: toInt(process.env.THROTTLE_TTL_MS, 60_000),
      limit: toInt(process.env.THROTTLE_LIMIT, 100),
      loginTtlMs: toInt(process.env.LOGIN_THROTTLE_TTL_MS, 60_000),
      loginLimit: toInt(process.env.LOGIN_THROTTLE_LIMIT, 5),
    },
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      redirectUri: process.env.GOOGLE_REDIRECT_URI,
    },
    security: {
      tokenEncryptionKey: process.env.TOKEN_ENCRYPTION_KEY,
    },
  };
};
