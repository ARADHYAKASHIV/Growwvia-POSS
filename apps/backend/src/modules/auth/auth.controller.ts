import { BadRequestException, Body, Controller, Get, Post, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request, Response } from 'express';
import { LoginSchema, PinSwitchSchema } from '@growwvia/types';
import { AuthService } from './auth.service';

@Controller('v1/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  async login(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const { token, user } = await this.authService.login(parsed.data.email, parsed.data.password);
    this.setCookie(res, token);
    return { user };
  }

  @Post('pin-switch')
  async pinSwitch(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = PinSwitchSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const { token, user } = await this.authService.pinSwitch(parsed.data.pin);
    this.setCookie(res, token);
    return { user };
  }

  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie('growwvia_token', { path: '/' });
    return { ok: true };
  }

  @Get('me')
  @UseGuards(AuthGuard('jwt'))
  me(@Req() req: Request) {
    return { user: req.user };
  }

  private setCookie(res: Response, token: string) {
    res.cookie('growwvia_token', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.COOKIE_SECURE === 'true',
      path: '/',
      maxAge: 12 * 60 * 60 * 1000,
    });
  }
}
