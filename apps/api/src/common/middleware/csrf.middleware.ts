import type { NextFunction, Request, Response } from 'express';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF protection for cookie-authenticated requests.
 *
 * The access token lives in an HttpOnly cookie, so browsers attach it
 * automatically — exactly why mutations from OTHER origins must be blocked.
 * A mutating request is accepted only when it carries our custom
 * `X-Insent-Client` header (which browsers never send cross-site without CORS
 * preflight approval) AND its Origin, when present, is in the allowlist.
 *
 * Requests that authenticate with an Authorization header instead of the
 * cookie are not cookie-based and skip this check.
 */
export class CsrfMiddleware {
  constructor(private readonly allowedOrigins: string[]) {}

  use = (req: Request, res: Response, next: NextFunction): void => {
    if (!MUTATING.has(req.method)) return next();

    const usesCookie = typeof req.cookies?.insent_at === 'string';
    if (!usesCookie) return next(); // header-authenticated (or anonymous) request

    const clientHeader = req.headers['x-insent-client'];
    if (clientHeader !== 'web') {
      res.status(403).json({
        statusCode: 403,
        code: 'CSRF_REJECTED',
        message: 'Missing anti-CSRF client header',
      });
      return;
    }

    const origin = req.headers.origin;
    if (origin && !this.allowedOrigins.includes(origin)) {
      res.status(403).json({
        statusCode: 403,
        code: 'ORIGIN_REJECTED',
        message: 'Origin not allowed',
      });
      return;
    }

    next();
  };
}
