import { Body, Controller, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { ContactsService, ContactSubmissionSchema } from './contacts.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { Public } from '../../common/decorators/auth.decorators';

@Controller('contacts')
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  @Post()
  submit(
    @Body(new ZodValidationPipe(ContactSubmissionSchema)) dto: unknown,
    @Req() req: Request,
  ) {
    return this.contacts.submit(dto as never, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
