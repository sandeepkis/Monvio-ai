import {
  Injectable, ConflictException, UnauthorizedException, BadRequestException, Logger, ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { User } from '../users/user.entity';
import { Income } from '../income/income.entity';
import { Streak } from '../streak/streak.entity';
import { BudgetCategory } from '../budget/budget-category.entity';
import { SignUpDto, SignInDto, AuthResponseDto, VerifyEmailDto } from './auth.dto';
import { JwtPayload } from './jwt.strategy';
import { defaultBudgetCategories } from '../budget/budget.defaults';
import { NotificationsService } from '../notifications/notifications.service';
import { randomInt } from 'crypto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly EMAIL_CODE_EXPIRY_MINUTES = 15;

  constructor(
    @InjectRepository(User) private userRepo: Repository<User>,
    @InjectRepository(Income) private incomeRepo: Repository<Income>,
    @InjectRepository(Streak) private streakRepo: Repository<Streak>,
    @InjectRepository(BudgetCategory) private budgetRepo: Repository<BudgetCategory>,
    private jwtService: JwtService,
    private configService: ConfigService,
    private notificationsService: NotificationsService,
  ) {}

  async signUp(dto: SignUpDto): Promise<AuthResponseDto> {
    const existing = await this.userRepo.findOne({ where: { email: dto.email } });
    if (existing) throw new ConflictException('Email already registered');

    const rounds = this.configService.get<number>('jwt.bcryptRounds') ?? 12;
    const passwordHash = await bcrypt.hash(dto.password, rounds);
    const initials = ((dto.fname[0] ?? '') + (dto.lname?.[0] ?? '')).toUpperCase();

    const user = this.userRepo.create({
      email: dto.email, passwordHash, fname: dto.fname,
      lname: dto.lname ?? null, initials: initials || null,
      emailVerified: false,
      trialEndsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
    await this.userRepo.save(user);

    await Promise.all([
      this.seedIncome(user.id, dto.income ?? 0),
      this.seedStreak(user.id),
      this.seedDefaultBudget(user.id, dto.income ?? 0),
    ]);

    await this.issueEmailVerificationCode(user);

    this.logger.log(`New user: ${user.id}`);
    return this.generateTokens(user);
  }

  async signIn(dto: SignInDto): Promise<AuthResponseDto> {
    const user = await this.userRepo.findOne({ where: { email: dto.email, isActive: true } });
    if (!user) throw new UnauthorizedException('Invalid credentials');
    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) throw new UnauthorizedException('Invalid credentials');
    if (!user.emailVerified) await this.issueEmailVerificationCode(user);
    return this.generateTokens(user);
  }

  async signInAdmin(dto: SignInDto): Promise<AuthResponseDto> {
    const user = await this.userRepo.findOne({ where: { email: dto.email, isActive: true } });
    if (!user) throw new UnauthorizedException('Invalid credentials');
    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) throw new UnauthorizedException('Invalid credentials');
    this.assertAdminEmail(user.email);
    return this.generateTokens(user, 'admin');
  }

  async resendEmailVerification(userId: string): Promise<void> {
    const user = await this.userRepo.findOne({ where: { id: userId, isActive: true } });
    if (!user) throw new UnauthorizedException();
    if (user.emailVerified) return;
    await this.issueEmailVerificationCode(user);
  }

  async verifyEmail(userId: string, dto: VerifyEmailDto): Promise<AuthResponseDto> {
    const user = await this.userRepo.findOne({ where: { id: userId, isActive: true } });
    if (!user) throw new UnauthorizedException();
    if (user.emailVerified) return this.generateTokens(user);

    const expiresAt = user.emailVerificationExpiresAt?.getTime() ?? 0;
    if (!user.emailVerificationCodeHash || Date.now() > expiresAt) {
      throw new BadRequestException('Verification code has expired. Please request a new code.');
    }

    const valid = await bcrypt.compare(dto.code, user.emailVerificationCodeHash);
    if (!valid) throw new BadRequestException('Invalid verification code.');

    user.emailVerified = true;
    user.emailVerificationCodeHash = null;
    user.emailVerificationExpiresAt = null;
    await this.userRepo.save(user);
    await this.notificationsService.queueWelcome(user.email, user.fname || 'there');
    return this.generateTokens(user);
  }

  async refreshTokens(userId: string): Promise<AuthResponseDto> {
    const user = await this.userRepo.findOne({ where: { id: userId, isActive: true } });
    if (!user) throw new UnauthorizedException();
    return this.generateTokens(user);
  }

  async refreshAdminTokens(refreshToken: string): Promise<AuthResponseDto> {
    const payload = await this.jwtService.verifyAsync<JwtPayload>(refreshToken, {
      secret: this.configService.get<string>('jwt.refreshSecret') ?? 'dev-refresh',
    });
    const user = await this.validateAdminRefreshToken(payload.sub, refreshToken);
    if (!user) throw new UnauthorizedException('Invalid admin refresh token');
    this.assertAdminEmail(user.email);
    return this.generateTokens(user, 'admin');
  }

  async validateRefreshToken(userId: string, refreshToken: string): Promise<User | null> {
    const user = await this.userRepo.findOne({ where: { id: userId, isActive: true } });
    if (!user?.refreshTokenHash) return null;
    const valid = await bcrypt.compare(refreshToken, user.refreshTokenHash);
    return valid ? user : null;
  }

  async validateAdminRefreshToken(userId: string, refreshToken: string): Promise<User | null> {
    const user = await this.userRepo.findOne({ where: { id: userId, isActive: true } });
    if (!user?.adminRefreshTokenHash) return null;
    const valid = await bcrypt.compare(refreshToken, user.adminRefreshTokenHash);
    return valid ? user : null;
  }

  async signOut(userId: string): Promise<void> {
    await this.userRepo.update(userId, { refreshTokenHash: null });
  }

  async signOutAdmin(refreshToken?: string): Promise<void> {
    if (!refreshToken) return;
    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(refreshToken, {
        secret: this.configService.get<string>('jwt.refreshSecret') ?? 'dev-refresh',
      });
      await this.userRepo.update(payload.sub, { adminRefreshTokenHash: null });
    } catch {
      return;
    }
  }

  private async generateTokens(user: User, sessionType: 'user' | 'admin' = 'user'): Promise<AuthResponseDto> {
    const payload: JwtPayload = { sub: user.id, email: user.email };
    const secret        = this.configService.get<string>('jwt.secret') ?? 'dev';
    const refreshSecret = this.configService.get<string>('jwt.refreshSecret') ?? 'dev-refresh';
    const expiresIn        = this.configService.get<string>('jwt.expiresIn') ?? '15m';
    const refreshExpiresIn = this.configService.get<string>('jwt.refreshExpiresIn') ?? '30d';

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, { secret, expiresIn: expiresIn as never }),
      this.jwtService.signAsync(payload, { secret: refreshSecret, expiresIn: refreshExpiresIn as never }),
    ]);

    const rounds = this.configService.get<number>('jwt.bcryptRounds') ?? 12;
    const refreshTokenHash = await bcrypt.hash(refreshToken, rounds);
    await this.userRepo.update(
      user.id,
      sessionType === 'admin'
        ? { adminRefreshTokenHash: refreshTokenHash }
        : { refreshTokenHash },
    );

    return {
      accessToken, refreshToken,
      user: {
        id: user.id,
        email: user.email,
        fname: user.fname,
        lname: user.lname,
        initials: user.initials,
        emailVerified: user.emailVerified,
        trialEndsAt: user.trialEndsAt,
      },
    };
  }

  private isProduction(): boolean {
    return this.configService.get<string>('app.nodeEnv') === 'production';
  }

  assertAdminEmail(email: string): void {
    const isAdmin = (this.configService.get<string>('admin.emails') ?? '')
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean)
      .includes(email.toLowerCase());
    if (!isAdmin) throw new ForbiddenException('Admin access required.');
  }

  private async issueEmailVerificationCode(user: User): Promise<void> {
    const code = String(randomInt(100000, 1000000));
    const rounds = this.configService.get<number>('jwt.bcryptRounds') ?? 12;
    user.emailVerificationCodeHash = await bcrypt.hash(code, rounds);
    user.emailVerificationExpiresAt = new Date(Date.now() + this.EMAIL_CODE_EXPIRY_MINUTES * 60 * 1000);
    await this.userRepo.save(user);
    await this.notificationsService.queueEmailVerification(
      user.email,
      user.fname,
      code,
      this.EMAIL_CODE_EXPIRY_MINUTES,
    );
  }

  private async seedIncome(userId: string, salary: number): Promise<void> {
    await this.incomeRepo.save(this.incomeRepo.create({
      userId, salary, side: 0, passive: 0,
      savingsGoal: Math.round(salary * 0.1),
      investGoal:  Math.round(salary * 0.05),
    }));
  }

  private async seedStreak(userId: string): Promise<void> {
    await this.streakRepo.save(
      this.streakRepo.create({ userId, days: 0, lastLog: null, graceUsed: false }),
    );
  }

  private async seedDefaultBudget(userId: string, income: number): Promise<void> {
    const cats = defaultBudgetCategories(income).map((c, i) =>
      this.budgetRepo.create({ ...c, userId, sortOrder: i, baseAmount: c.amount }),
    );
    await this.budgetRepo.save(cats);
  }
}
