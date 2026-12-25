import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';

export interface JwtPayload {
  sub: string;
  branchId: string;
  role: string;
  permissions: string[];
}

function cookieExtractor(req: Request): string | null {
  return (req?.cookies?.growwvia_token as string) || null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        cookieExtractor,
        ExtractJwt.fromAuthHeaderAsBearerToken(),
      ]),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET || 'growwvia_local_dev_jwt_secret_change_me_32chars',
    });
  }

  async validate(payload: JwtPayload) {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { role: true, branch: true },
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Session invalid or user inactive');
    }
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      branchId: user.branchId,
      branchName: user.branch.name,
      currency: user.branch.currency,
      role: user.role.name,
      permissions: user.role.permissions,
    };
  }
}
