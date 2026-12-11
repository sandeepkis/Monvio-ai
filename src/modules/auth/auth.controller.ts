import {
  Controller, Post, Get, Body, Res,
  HttpCode, HttpStatus, UseGuards,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthGuard } from '@nestjs/passport';
import { Throttle } from '@nestjs/throttler';
import { AuthService }                                from './auth.service';
import { PasswordResetService, ForgotPasswordDto, ResetPasswordDto } from './password-reset.service';
import { SignUpDto, SignInDto, VerifyEmailDto }        from './auth.dto';
import { Public }       from '../../common/decorators/public.decorator';
import { AllowUnverified } from '../../common/decorators/allow-unverified.decorator';
import { CurrentUser }  from '../../common/decorators/current-user.decorator';
import { User } from '../users/user.entity';

// Cookie security: in production use secure+sameSite:'none' (HTTPS + cross-origin proxy).
// In development use sameSite:'lax' + secure:false so cookies work on plain HTTP.
const IS_PROD = process.env.NODE_ENV === 'production';
const COOKIE_OPTS = (maxAge: number) => ({
  httpOnly: true,
  secure: IS_PROD,
  sameSite: (IS_PROD ? 'none' : 'lax') as 'none' | 'lax',
  path: '/',
  maxAge,
});

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private passwordResetService: PasswordResetService,
  ) {}

  // ── Sign Up ────────────────────────────────────────────────────
  @Public()
  @Post('signup')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Create a new account' })
  async signUp(@Body() dto: SignUpDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.signUp(dto);
    this.setTokenCookies(res, result.accessToken, result.refreshToken);
    return {
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      message: 'Verification code sent to your email.',
    };
  }

  // ── Sign In ────────────────────────────────────────────────────
  @Public()
  @Post('signin')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Sign in with email + password' })
  async signIn(@Body() dto: SignInDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.signIn(dto);
    this.setTokenCookies(res, result.accessToken, result.refreshToken);
    return {
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    };
  }

  @Public()
  @Post('admin/signin')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Sign in to the admin dashboard' })
  async adminSignIn(@Body() dto: SignInDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.signInAdmin(dto);
    this.setAdminTokenCookies(res, result.accessToken, result.refreshToken);
    return {
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    };
  }

  // ── Refresh ────────────────────────────────────────────────────
  @Public()
  @UseGuards(AuthGuard('jwt-refresh'))
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate access + refresh tokens' })
  async refresh(@CurrentUser() user: User, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.refreshTokens(user.id);
    this.setTokenCookies(res, result.accessToken, result.refreshToken);
    return {
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    };
  }

  @Public()
  @Post('admin/refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate admin access + refresh tokens' })
  async adminRefresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const refreshToken =
      (req.cookies as Record<string, string> | undefined)?.admin_refresh_token ??
      (req.body as Record<string, string> | undefined)?.adminRefreshToken;
    if (!refreshToken) throw new UnauthorizedException('Admin refresh token missing');
    const result = await this.authService.refreshAdminTokens(refreshToken);
    this.setAdminTokenCookies(res, result.accessToken, result.refreshToken);
    return {
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    };
  }

  // ── Sign Out ───────────────────────────────────────────────────
  @Post('signout')
  @AllowUnverified()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Invalidate session and clear cookies' })
  async signOut(@CurrentUser() user: User, @Res({ passthrough: true }) res: Response) {
    await this.authService.signOut(user.id);
    const clearOpts = { httpOnly: true, secure: IS_PROD, sameSite: (IS_PROD ? 'none' : 'lax') as 'none' | 'lax', path: '/' };
    res.clearCookie('access_token',  clearOpts);
    res.clearCookie('refresh_token', clearOpts);
  }

  @Public()
  @Post('admin/signout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Invalidate admin session and clear admin cookies' })
  async adminSignOut(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const refreshToken = (req.cookies as Record<string, string> | undefined)?.admin_refresh_token;
    await this.authService.signOutAdmin(refreshToken);
    const clearOpts = { httpOnly: true, secure: IS_PROD, sameSite: (IS_PROD ? 'none' : 'lax') as 'none' | 'lax', path: '/' };
    res.clearCookie('admin_access_token',  clearOpts);
    res.clearCookie('admin_refresh_token', clearOpts);
  }

  // ── Who am I ───────────────────────────────────────────────────
  @Get('me')
  @AllowUnverified()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current authenticated user' })
  me(@CurrentUser() user: User) {
    return {
      id:           user.id,
      email:        user.email,
      fname:        user.fname,
      lname:        user.lname,
      initials:     user.initials,
      emailVerified:user.emailVerified,
      trialEndsAt:  user.trialEndsAt,
      createdAt:    user.createdAt,
    };
  }

  @Get('admin/me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current authenticated admin user' })
  adminMe(@CurrentUser() user: User) {
    this.authService.assertAdminEmail(user.email);
    return {
      id:           user.id,
      email:        user.email,
      fname:        user.fname,
      lname:        user.lname,
      initials:     user.initials,
      emailVerified:user.emailVerified,
      trialEndsAt:  user.trialEndsAt,
      createdAt:    user.createdAt,
      role:         'admin',
    };
  }

  // ── Email verification ─────────────────────────────────────────
  @Post('verify-email')
  @AllowUnverified()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify current user email with a 6-digit code' })
  async verifyEmail(
    @CurrentUser() user: User,
    @Body() dto: VerifyEmailDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.verifyEmail(user.id, dto);
    this.setTokenCookies(res, result.accessToken, result.refreshToken);
    return {
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      message: 'Email verified successfully.',
    };
  }

  @Post('resend-verification')
  @AllowUnverified()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 3, ttl: 15 * 60_000 } })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Resend email verification code to current user' })
  async resendVerification(@CurrentUser() user: User) {
    await this.authService.resendEmailVerification(user.id);
    return { message: 'Verification code sent.' };
  }

  // ── Forgot password ────────────────────────────────────────────
  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  // Tight throttle — 3 attempts per hour to prevent email spam
  @Throttle({ default: { limit: 3, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Request a password reset email (always 200 to prevent enumeration)' })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.passwordResetService.requestReset(dto.email);
    // Return the same response regardless of whether the email exists
    return { message: 'If that email is registered, a reset link has been sent.' };
  }

  // ── Reset password ─────────────────────────────────────────────
  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Set new password using token from reset email' })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.passwordResetService.resetPassword(dto);
    return { message: 'Password updated. Please sign in.' };
  }

  // ── Helpers ────────────────────────────────────────────────────
  private setTokenCookies(res: Response, accessToken: string, refreshToken: string) {
    res.cookie('access_token',  accessToken,  COOKIE_OPTS(15 * 60 * 1000));
    res.cookie('refresh_token', refreshToken, COOKIE_OPTS(30 * 24 * 60 * 60 * 1000));
  }

  private setAdminTokenCookies(res: Response, accessToken: string, refreshToken: string) {
    res.cookie('admin_access_token',  accessToken,  COOKIE_OPTS(15 * 60 * 1000));
    res.cookie('admin_refresh_token', refreshToken, COOKIE_OPTS(30 * 24 * 60 * 60 * 1000));
  }
}
