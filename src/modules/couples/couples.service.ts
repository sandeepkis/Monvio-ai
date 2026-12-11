import { randomBytes } from 'crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { User } from '../users/user.entity';
import { AcceptInviteDto, CreateHouseholdDto, CreateInviteDto, HouseholdEntryDto, HouseholdSettingsDto, MergeBudgetDto } from './couples.dto';
import { Household } from './household.entity';
import { HouseholdEntry } from './household-entry.entity';
import { HouseholdInvite } from './household-invite.entity';
import { HouseholdMember } from './household-member.entity';

const DEFAULT_SETTINGS = { turnNudges: true, showEntryOwner: true, partnerNotifications: true };
const DEMO_DAILY_BUDGET = 230;
const DEMO_ENTRIES = [
  { id: 'demo-1', category: 'Groceries', note: 'Whole Foods run', amount: 72, member: 'Sam', initials: 'SC', time: '9:10 AM' },
  { id: 'demo-2', category: 'Coffee', note: 'Two lattes', amount: 14, member: 'Jordan', initials: 'JC', time: '10:35 AM' },
  { id: 'demo-3', category: 'Transport', note: 'Train pass', amount: 56, member: 'Sam', initials: 'SC', time: '12:14 PM' },
];

@Injectable()
export class CouplesService {
  constructor(
    @InjectRepository(Household) private readonly householdRepo: Repository<Household>,
    @InjectRepository(HouseholdMember) private readonly memberRepo: Repository<HouseholdMember>,
    @InjectRepository(HouseholdInvite) private readonly inviteRepo: Repository<HouseholdInvite>,
    @InjectRepository(HouseholdEntry) private readonly entryRepo: Repository<HouseholdEntry>,
  ) {}

  demoSummary() {
    const totalSpent = DEMO_ENTRIES.reduce((sum, entry) => sum + entry.amount, 0);
    return {
      household: { id: 'demo-household', name: "Sam & Jordan's household", dailyBudget: DEMO_DAILY_BUDGET, mergeStrategy: 'combined', settings: DEFAULT_SETTINGS },
      members: [
        { id: 'demo-sam', name: 'Sam Chen', initials: 'SC', role: 'owner', spentToday: 97, status: 'active' },
        { id: 'demo-jordan', name: 'Jordan Carter', initials: 'JC', role: 'partner', spentToday: 45, status: 'active' },
      ],
      entries: DEMO_ENTRIES,
      safeToSpend: Math.max(0, DEMO_DAILY_BUDGET - totalSpent),
      totalSpent,
      healthScore: 86,
      turnPerson: 'Jordan',
      inviteLink: 'https://monivo.ai/join/hh_demo_invite',
    };
  }

  demoInvite(dto: CreateInviteDto) {
    return {
      email: dto.email.toLowerCase(),
      name: dto.name || 'Partner',
      token: 'hh_demo_invite',
      inviteLink: 'https://monivo.ai/join/hh_demo_invite',
      expiresAt: this.daysFromNow(7),
      status: 'pending',
    };
  }

  demoEntry(dto: HouseholdEntryDto) {
    const summary = this.demoSummary();
    const entry = {
      id: `demo-${Date.now()}`,
      category: dto.category,
      note: dto.note || '',
      amount: dto.amount,
      member: 'Sam',
      initials: 'SC',
      time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
    };
    const totalSpent = summary.totalSpent + dto.amount;
    return { entry, totalSpent, safeToSpend: Math.max(0, DEMO_DAILY_BUDGET - totalSpent), dailyBudget: DEMO_DAILY_BUDGET };
  }

  async create(user: User, dto: CreateHouseholdDto) {
    const existingMembership = await this.memberRepo.findOne({ where: { userId: user.id, status: 'active' } });
    if (existingMembership) throw new ConflictException('User already belongs to an active household');

    const ownerName = this.fullName(user);
    const household = await this.householdRepo.save(this.householdRepo.create({
      name: dto.name || `${ownerName}'s household`,
      ownerUserId: user.id,
      dailyBudget: dto.dailyBudget ?? DEMO_DAILY_BUDGET,
      mergeStrategy: 'combined',
      status: 'active',
      settings: DEFAULT_SETTINGS,
    }));
    await this.memberRepo.save(this.memberRepo.create({
      householdId: household.id,
      userId: user.id,
      email: user.email,
      name: ownerName,
      initials: this.initials(user),
      role: 'owner',
      status: 'active',
      spentToday: 0,
      joinedAt: new Date(),
    }));
    return this.summary(user.id, household.id);
  }

  async current(userId: string) {
    const member = await this.memberRepo.findOne({
      where: { userId, status: 'active' },
      order: { updatedAt: 'DESC' },
    });
    if (!member) return { household: null, members: [], entries: [], totalSpent: 0, safeToSpend: 0, healthScore: null, turnPerson: 'Partner' };
    return this.summary(userId, member.householdId);
  }

  async invite(user: User, householdId: string, dto: CreateInviteDto) {
    const household = await this.assertMember(user.id, householdId);
    if (household.ownerUserId !== user.id) throw new ForbiddenException('Only the household owner can invite partners');

    const email = this.normalizeEmail(dto.email);
    const existingMember = await this.memberRepo.findOne({ where: { householdId, email, status: In(['active', 'invited']) } });
    if (existingMember) throw new ConflictException('Partner is already in this household');
    const pendingInvite = await this.inviteRepo.findOne({ where: { householdId, email, status: 'pending' } });
    if (pendingInvite && pendingInvite.expiresAt >= new Date()) throw new ConflictException('Partner already has a pending invite');

    const token = `hh_${randomBytes(12).toString('hex')}`;
    const invite = await this.inviteRepo.save(this.inviteRepo.create({
      householdId,
      email,
      name: dto.name || null,
      token,
      status: 'pending',
      expiresAt: this.daysFromNow(7),
      acceptedAt: null,
    }));
    await this.memberRepo.save(this.memberRepo.create({
      householdId,
      userId: null,
      email: invite.email,
      name: dto.name || invite.email.split('@')[0],
      initials: this.initialsFromName(dto.name || invite.email),
      role: 'partner',
      status: 'invited',
      spentToday: 0,
      joinedAt: null,
    }));
    return { ...invite, inviteLink: `https://monivo.ai/join/${invite.token}` };
  }

  async accept(user: User, dto: AcceptInviteDto) {
    const invite = await this.inviteRepo.findOne({ where: { token: dto.token } });
    if (!invite) throw new NotFoundException('Invite not found');
    if (invite.status !== 'pending' || invite.expiresAt < new Date()) {
      if (invite.status === 'pending' && invite.expiresAt < new Date()) {
        invite.status = 'expired';
        await this.inviteRepo.save(invite);
      }
      throw new ForbiddenException('Invite is no longer active');
    }
    const household = await this.householdRepo.findOne({ where: { id: invite.householdId } });
    if (!household) throw new NotFoundException('Household not found');
    if (household.status !== 'active') throw new ForbiddenException('Household is not active');
    if (this.normalizeEmail(user.email) !== invite.email) throw new ForbiddenException('Invite email does not match current user');

    invite.status = 'accepted';
    invite.acceptedAt = new Date();
    await this.inviteRepo.save(invite);
    const member = await this.memberRepo.findOne({ where: { householdId: invite.householdId, email: invite.email } });
    if (member) {
      member.userId = user.id;
      member.email = user.email;
      member.name = this.fullName(user);
      member.initials = this.initials(user);
      member.status = 'active';
      member.joinedAt = new Date();
      await this.memberRepo.save(member);
    } else {
      await this.memberRepo.save(this.memberRepo.create({
        householdId: invite.householdId,
        userId: user.id,
        email: this.normalizeEmail(user.email),
        name: this.fullName(user),
        initials: this.initials(user),
        role: 'partner',
        status: 'active',
        spentToday: 0,
        joinedAt: new Date(),
      }));
    }
    return this.summary(user.id, invite.householdId);
  }

  async merge(userId: string, householdId: string, dto: MergeBudgetDto) {
    const household = await this.assertMember(userId, householdId);
    household.mergeStrategy = dto.strategy;
    if (dto.strategy === 'owner') household.dailyBudget = 210;
    if (dto.strategy === 'partner') household.dailyBudget = 250;
    if (dto.strategy === 'combined') household.dailyBudget = 230;
    await this.householdRepo.save(household);
    return this.summary(userId, householdId);
  }

  async summary(userId: string, householdId: string) {
    const household = await this.assertMember(userId, householdId);
    const [members, entries] = await Promise.all([
      this.memberRepo.find({ where: { householdId, status: In(['active', 'invited']) }, order: { role: 'DESC', createdAt: 'ASC' } }),
      this.entryRepo.find({ where: { householdId, entryDate: new Date().toISOString().slice(0, 10) }, order: { entryTs: 'DESC' }, take: 50 }),
    ]);
    const totalSpent = entries.reduce((sum, entry) => sum + Number(entry.amount), 0);
    const activeMemberCount = members.filter((member) => member.status === 'active').length;
    return {
      household,
      members,
      entries,
      totalSpent,
      safeToSpend: Math.max(0, Number(household.dailyBudget) - totalSpent),
      healthScore: this.healthScore(Number(household.dailyBudget), totalSpent, activeMemberCount),
      turnPerson: members.find((member) => member.role === 'partner' && member.status === 'active')?.name?.split(' ')[0] || 'Partner',
    };
  }

  async addEntry(user: User, householdId: string, dto: HouseholdEntryDto) {
    const household = await this.assertMember(user.id, householdId);
    const member = dto.memberId
      ? await this.memberRepo.findOne({ where: { id: dto.memberId, householdId, status: 'active' } })
      : await this.memberRepo.findOne({ where: { userId: user.id, householdId, status: 'active' } });
    if (!member) throw new NotFoundException('Household member not found');
    const entry = await this.entryRepo.save(this.entryRepo.create({
      householdId,
      memberId: member.id,
      userId: user.id,
      amount: dto.amount,
      category: dto.category,
      note: dto.note ?? '',
      entryDate: new Date().toISOString().slice(0, 10),
      entryTs: Date.now(),
    }));
    member.spentToday = Number(member.spentToday) + dto.amount;
    await this.memberRepo.save(member);
    const summary = await this.summary(user.id, household.id);
    return { entry, ...summary };
  }

  async updateSettings(userId: string, householdId: string, dto: HouseholdSettingsDto) {
    const household = await this.assertMember(userId, householdId);
    household.settings = { ...(household.settings ?? DEFAULT_SETTINGS), ...dto };
    await this.householdRepo.save(household);
    return this.summary(userId, householdId);
  }

  async leave(userId: string, householdId: string) {
    await this.assertMember(userId, householdId);
    const member = await this.memberRepo.findOne({ where: { userId, householdId } });
    if (member) {
      member.status = 'left';
      await this.memberRepo.save(member);
    }
    return { status: 'left', message: 'Household copied to personal history. Shared data retained read-only.' };
  }

  async removeMember(userId: string, householdId: string, memberId: string) {
    const household = await this.assertMember(userId, householdId);
    if (household.ownerUserId !== userId) throw new ForbiddenException('Only the owner can remove members');
    const member = await this.memberRepo.findOne({ where: { id: memberId, householdId } });
    if (!member) throw new NotFoundException('Member not found');
    if (member.userId === userId || member.role === 'owner') throw new BadRequestException('Household owner cannot be removed');
    member.status = 'removed';
    await this.memberRepo.save(member);
    return this.summary(userId, householdId);
  }

  private async assertMember(userId: string, householdId: string) {
    const household = await this.householdRepo.findOne({ where: { id: householdId } });
    if (!household) throw new NotFoundException('Household not found');
    if (household.status !== 'active') throw new ForbiddenException('Household is not active');
    const member = await this.memberRepo.findOne({ where: { householdId, userId, status: 'active' } });
    if (!member) throw new ForbiddenException('Household access required');
    return household;
  }

  private normalizeEmail(email: string) {
    return email.trim().toLowerCase();
  }

  private fullName(user: User) {
    return [user.fname, user.lname].filter(Boolean).join(' ') || user.email;
  }

  private initials(user: User) {
    return user.initials || this.initialsFromName(this.fullName(user));
  }

  private initialsFromName(name: string) {
    return name.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'HH';
  }

  private daysFromNow(days: number) {
    return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }

  private healthScore(dailyBudget: number, totalSpent: number, memberCount: number) {
    const usage = totalSpent / Math.max(1, dailyBudget);
    const score = 100 - Math.max(0, usage - 0.55) * 70 + Math.min(memberCount, 2) * 3;
    return Math.max(40, Math.min(99, Math.round(score)));
  }
}
