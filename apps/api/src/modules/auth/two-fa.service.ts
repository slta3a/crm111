import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Secret, TOTP } from 'otpauth';
import QRCode from 'qrcode';
import { CryptoService } from '../../common/crypto/crypto.service';

/**
 * TOTP two-factor authentication (RFC 6238).
 * Secrets are AES-256-GCM encrypted at rest; enrollment completes only
 * after the user proves possession with a valid code.
 */
@Injectable()
export class TwoFaService {
  constructor(private readonly crypto: CryptoService) {}

  async beginSetup(user: { id: string; email: string }) {
    const secret = new Secret({ size: 20 });
    const totp = this.totp(secret.base32, user.email);
    const otpauthUrl = totp.toString();
    const qrDataUrl = await QRCode.toDataURL(otpauthUrl, { margin: 1, width: 240 });
    return { secret: secret.base32, otpauthUrl, qrDataUrl };
  }

  /** Verify a code against an encrypted secret without enabling it. */
  verifyEncrypted(encryptedSecret: string, code: string): boolean {
    const secret = this.crypto.decrypt(encryptedSecret);
    return this.verify(secret, code);
  }

  verify(secretBase32: string, code: string): boolean {
    const totp = new TOTP({ secret: Secret.fromBase32(secretBase32), digits: 6, period: 30 });
    const delta = totp.validate({ token: code, window: 1 });
    return delta !== null;
  }

  /** Encrypt a new secret for storage; caller persists + enables after verification. */
  encryptSecret(secretBase32: string): string {
    return this.crypto.encrypt(secretBase32);
  }

  assertValidCodeOrThrow(encryptedSecret: string, code: string): void {
    if (!this.verifyEncrypted(encryptedSecret, code)) {
      throw new UnauthorizedException({ code: 'MFA_CODE_INVALID', message: 'Invalid verification code' });
    }
  }

  private totp(secretBase32: string, account: string): TOTP {
    return new TOTP({
      issuer: 'Insent CRM',
      label: encodeURIComponent(account),
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: Secret.fromBase32(secretBase32),
    });
  }
}
