import type { NextFunction, Request, Response } from 'express';

/**
 * IP allowlist for the owner console (defense in depth behind nginx).
 * Accepts exact IPs and simple /prefix CIDRs (e.g. 197.35.10.0/24).
 * Empty allowlist = allow all (logged as a warning at boot).
 */
export class IpAllowlistMiddleware {
  constructor(private readonly allowlist: string[]) {}

  use = (req: Request, res: Response, next: NextFunction): void => {
    if (this.allowlist.length === 0 || req.method === 'OPTIONS') return next();

    const ip = (req.ip ?? '').replace('::ffff:', '');
    const allowed = this.allowlist.some((entry) => this.matches(ip, entry.trim()));
    if (!allowed) {
      res.status(403).json({
        statusCode: 403,
        code: 'IP_NOT_ALLOWED',
        message: 'This console is restricted.',
      });
      return;
    }
    next();
  };

  private matches(ip: string, entry: string): boolean {
    if (entry === ip) return true;
    if (entry.includes('/')) {
      const [base, bitsStr] = entry.split('/');
      const bits = Number(bitsStr);
      const toNum = (addr: string): number =>
        addr
          .split('.')
          .map(Number)
          .reduce((acc, oct) => (acc << 8) + oct, 0) >>> 0;
      if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip) || !/^\d+\.\d+\.\d+\.\d+$/.test(base)) return false;
      const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
      return (toNum(ip) & mask) === (toNum(base) & mask);
    }
    return false;
  }
}
