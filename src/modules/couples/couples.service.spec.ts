import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User } from '../users/user.entity';
import { CouplesService } from './couples.service';
import { HouseholdEntry } from './household-entry.entity';
import { HouseholdInvite } from './household-invite.entity';
import { HouseholdMember } from './household-member.entity';
import { Household } from './household.entity';

const mockRepo = () => ({
  find: jest.fn(),
  findOne: jest.fn(),
  create: jest.fn((value) => value),
  save: jest.fn((value) => Promise.resolve(value)),
});

describe('CouplesService', () => {
  let service: CouplesService;
  let householdRepo: ReturnType<typeof mockRepo>;
  let memberRepo: ReturnType<typeof mockRepo>;
  let inviteRepo: ReturnType<typeof mockRepo>;
  let entryRepo: ReturnType<typeof mockRepo>;

  const owner = {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'owner@example.com',
    fname: 'Sam',
    lname: 'Chen',
    initials: 'SC',
  } as User;

  const partner = {
    id: '22222222-2222-2222-2222-222222222222',
    email: 'Partner@Example.com',
    fname: 'Jordan',
    lname: 'Carter',
    initials: 'JC',
  } as User;

  const household = {
    id: 'household-1',
    ownerUserId: owner.id,
    name: 'Sam household',
    dailyBudget: 230,
    mergeStrategy: 'combined',
    status: 'active',
    settings: null,
  } as Household;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CouplesService,
        { provide: getRepositoryToken(Household), useFactory: mockRepo },
        { provide: getRepositoryToken(HouseholdMember), useFactory: mockRepo },
        { provide: getRepositoryToken(HouseholdInvite), useFactory: mockRepo },
        { provide: getRepositoryToken(HouseholdEntry), useFactory: mockRepo },
      ],
    }).compile();

    service = module.get(CouplesService);
    householdRepo = module.get(getRepositoryToken(Household));
    memberRepo = module.get(getRepositoryToken(HouseholdMember));
    inviteRepo = module.get(getRepositoryToken(HouseholdInvite));
    entryRepo = module.get(getRepositoryToken(HouseholdEntry));
  });

  it('invites another partner and activates that partner when the invite is accepted', async () => {
    const ownerMember = {
      id: 'member-owner',
      householdId: household.id,
      userId: owner.id,
      email: owner.email,
      name: 'Sam Chen',
      role: 'owner',
      status: 'active',
    } as HouseholdMember;
    const invitedMember = {
      id: 'member-partner',
      householdId: household.id,
      userId: null,
      email: 'partner@example.com',
      name: 'Jordan',
      initials: 'J',
      role: 'partner',
      status: 'invited',
    } as HouseholdMember;
    const invite = {
      id: 'invite-1',
      householdId: household.id,
      email: 'partner@example.com',
      name: 'Jordan',
      token: 'hh_token',
      status: 'pending',
      expiresAt: new Date(Date.now() + 60_000),
      acceptedAt: null,
    } as HouseholdInvite;

    householdRepo.findOne
      .mockResolvedValueOnce(household)
      .mockResolvedValueOnce(household)
      .mockResolvedValueOnce(household);
    memberRepo.findOne
      .mockResolvedValueOnce(ownerMember)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(invitedMember)
      .mockResolvedValueOnce({ ...invitedMember, userId: partner.id, status: 'active' });
    inviteRepo.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(invite);
    inviteRepo.save.mockResolvedValueOnce(invite).mockResolvedValueOnce({ ...invite, status: 'accepted' });
    memberRepo.find.mockResolvedValueOnce([
      ownerMember,
      { ...invitedMember, userId: partner.id, name: 'Jordan Carter', initials: 'JC', status: 'active' },
    ]);
    entryRepo.find.mockResolvedValueOnce([]);

    const createdInvite = await service.invite(owner, household.id, { email: 'Partner@Example.com', name: 'Jordan' });
    expect(createdInvite.email).toBe('partner@example.com');
    expect(memberRepo.save).toHaveBeenCalledWith(expect.objectContaining({
      householdId: household.id,
      email: 'partner@example.com',
      role: 'partner',
      status: 'invited',
    }));

    const summary = await service.accept(partner, { token: 'hh_token' });
    expect(invitedMember.userId).toBe(partner.id);
    expect(invitedMember.status).toBe('active');
    expect(invitedMember.name).toBe('Jordan Carter');
    expect(summary.members).toHaveLength(2);
    expect(summary.turnPerson).toBe('Jordan');
  });

  it('rejects accepting an invite from a different email account', async () => {
    const invite = {
      householdId: household.id,
      email: 'partner@example.com',
      token: 'hh_token',
      status: 'pending',
      expiresAt: new Date(Date.now() + 60_000),
    } as HouseholdInvite;

    inviteRepo.findOne.mockResolvedValue(invite);
    householdRepo.findOne.mockResolvedValue(household);

    await expect(service.accept({ ...partner, email: 'wrong@example.com' } as User, { token: 'hh_token' }))
      .rejects
      .toBeInstanceOf(ForbiddenException);
    expect(inviteRepo.save).not.toHaveBeenCalled();
    expect(memberRepo.save).not.toHaveBeenCalled();
  });
});
