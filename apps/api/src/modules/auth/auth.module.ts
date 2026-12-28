import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { TokensService } from './tokens.service';
import { TwoFaService } from './two-fa.service';
import { EnvService } from '../../config/env.service';

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: (env: EnvService) => ({ secret: env.jwtAccessSecret }),
      inject: [EnvService],
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, PasswordService, TokensService, TwoFaService],
  exports: [TokensService, PasswordService, TwoFaService],
})
export class AuthModule {}
