export function applyCors(req, res) {
  const origin = req.headers.origin;
  const configuredOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const allowedOrigins =
    configuredOrigins.length > 0
      ? configuredOrigins
      : process.env.NODE_ENV === 'production'
        ? []
        : ['http://localhost:5173'];
  const isDesktopLoopbackOrigin =
    typeof origin === 'string' && /^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(origin);

  if (origin && !allowedOrigins.includes(origin) && !isDesktopLoopbackOrigin) {
    res.status(403).json({ ok: false, error: 'Origin is not allowed.' });
    return false;
  }

  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return false;
  }

  return true;
}

export function sendServerError(res, error) {
  console.error('Login API request failed:', error);
  const configurationError =
    error?.code === 'FIREBASE_NOT_CONFIGURED' ||
    error?.code === 'FIREBASE_INVALID_CONFIGURATION' ||
    error?.code === 'FIREBASE_WEB_API_KEY_NOT_CONFIGURED';
  return res.status(configurationError ? 503 : 500).json({
    ok: false,
    error: configurationError
      ? 'Firebase Authentication is not configured on the login API.'
      : 'The login API could not complete the request.',
  });
}
