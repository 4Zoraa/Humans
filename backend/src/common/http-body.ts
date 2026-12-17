import { ErrorRequestHandler, json, urlencoded } from 'express';

/**
 * Request body parsing for the API. The JSON limit is a transport limit
 * (`JSON_BODY_LIMIT`, default 2 MB) and is deliberately separate from DTO and
 * database storage limits for document content.
 */
export function jsonBodyParser(limit: string) {
  return json({ limit });
}

export function urlencodedBodyParser(limit: string) {
  return urlencoded({ extended: true, limit });
}

/** Maps body-parser's 413 onto the API's JSON error envelope. */
export const bodyLimitErrorHandler: ErrorRequestHandler = (
  error,
  req,
  res,
  next,
) => {
  const status =
    error && typeof error.status === 'number' ? (error.status as number) : undefined;
  if (status === 413) {
    res.status(413).json({
      statusCode: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request body exceeds the configured limit',
      timestamp: new Date().toISOString(),
      path: req.originalUrl,
    });
    return;
  }
  next(error);
};
