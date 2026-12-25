import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class StaffService {
  constructor(private readonly prisma: PrismaService) {}

  listStaff(branchId: string) {
    return this.prisma.user.findMany({
      where: { branchId },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        email: true,
        pin: true,
        isActive: true,
        role: { select: { id: true, name: true } },
      },
    });
  }

  listRoles() {
    return this.prisma.role.findMany({ orderBy: { name: 'asc' } });
  }

  async createStaff(
    branchId: string,
    data: { name: string; email: string; password: string; pin?: string; roleId: string },
  ) {
    const existing = await this.prisma.user.findUnique({ where: { email: data.email } });
    if (existing) throw new ConflictException('Email already exists');
    if (data.pin) {
      const pinUser = await this.prisma.user.findUnique({ where: { pin: data.pin } });
      if (pinUser) throw new ConflictException('PIN already in use');
    }

    const passwordHash = await bcrypt.hash(data.password, 10);
    return this.prisma.user.create({
      data: {
        branchId,
        roleId: data.roleId,
        name: data.name,
        email: data.email,
        passwordHash,
        pin: data.pin || null,
      },
      select: {
        id: true,
        name: true,
        email: true,
        pin: true,
        isActive: true,
        role: { select: { id: true, name: true } },
      },
    });
  }

  async toggleActive(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Staff member not found');
    return this.prisma.user.update({
      where: { id },
      data: { isActive: !user.isActive },
      select: { id: true, isActive: true },
    });
  }
}
