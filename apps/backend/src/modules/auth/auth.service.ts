import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(email: string, password: string) {
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { role: true, branch: true },
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return this.issueToken(user);
  }

  async pinSwitch(pin: string) {
    const user = await this.prisma.user.findUnique({
      where: { pin },
      include: { role: true, branch: true },
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid PIN');
    }
    return this.issueToken(user);
  }

  private issueToken(user: {
    id: string;
    name: string;
    email: string;
    branchId: string;
    branch: { name: string; currency: string };
    role: { name: string; permissions: string[] };
  }) {
    const token = this.jwtService.sign({
      sub: user.id,
      branchId: user.branchId,
      role: user.role.name,
      permissions: user.role.permissions,
    });
    return {
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        branchId: user.branchId,
        branchName: user.branch.name,
        currency: user.branch.currency,
        role: user.role.name,
        permissions: user.role.permissions,
      },
    };
  }
}
