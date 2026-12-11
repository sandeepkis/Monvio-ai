/**
 * Product-ready deterministic test data.
 *
 * Run:
 *   npm run seed:product
 *
 * Admin login requires the server env allowlist to include:
 *   ADMIN_EMAILS=admin@monivo.test
 */
import * as bcrypt from 'bcrypt';
import { AppDataSource } from '../data-source';
import { User } from '../../modules/users/user.entity';
import { Income } from '../../modules/income/income.entity';
import { Streak } from '../../modules/streak/streak.entity';
import { BudgetCategory } from '../../modules/budget/budget-category.entity';
import { Entry } from '../../modules/entries/entry.entity';
import { Subscription } from '../../modules/payments/subscription.entity';
import { TeamAccount } from '../../modules/teams/team-account.entity';
import { TeamMember } from '../../modules/teams/team-member.entity';
import { defaultBudgetCategories } from '../../modules/budget/budget.defaults';

const ACCOUNTS = {
  admin: { email: 'admin@monivo.test', password: 'MonivoAdmin123!', fname: 'Admin', lname: 'Owner', income: 9000 },
  user: { email: 'sam.user@monivo.test', password: 'MonivoUser123!', fname: 'Sam', lname: 'Customer', income: 6400 },
  teamAdmin: { email: 'team.admin@monivo.test', password: 'TeamAdmin123!', fname: 'Tara', lname: 'Lead', income: 7800 },
  memberOne: { email: 'maya.member@monivo.test', password: 'TeamMember123!', fname: 'Maya', lname: 'Patel', income: 5200 },
  memberTwo: { email: 'ravi.member@monivo.test', password: 'TeamMember123!', fname: 'Ravi', lname: 'Shah', income: 5600 },
};

const today = new Date();
const iso = (offset = 0) => {
  const date = new Date(today);
  date.setDate(date.getDate() + offset);
  return date.toISOString().slice(0, 10);
};

function initials(fname: string, lname: string) {
  return `${fname[0] || ''}${lname[0] || ''}`.toUpperCase();
}

async function upsertUser(account: typeof ACCOUNTS[keyof typeof ACCOUNTS]) {
  const userRepo = AppDataSource.getRepository(User);
  const incomeRepo = AppDataSource.getRepository(Income);
  const streakRepo = AppDataSource.getRepository(Streak);
  const budgetRepo = AppDataSource.getRepository(BudgetCategory);
  const passwordHash = await bcrypt.hash(account.password, 10);

  let user = await userRepo.findOne({ where: { email: account.email } });
  user = await userRepo.save(userRepo.create({
    id: user?.id,
    email: account.email,
    passwordHash,
    fname: account.fname,
    lname: account.lname,
    initials: initials(account.fname, account.lname),
    emailVerified: true,
    emailVerificationCodeHash: null,
    emailVerificationExpiresAt: null,
    isActive: true,
    trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
    refreshTokenHash: null,
    adminRefreshTokenHash: null,
    featureOverrides: null,
  }));

  const income = await incomeRepo.findOne({ where: { userId: user.id } });
  await incomeRepo.save(incomeRepo.create({
    id: income?.id,
    userId: user.id,
    salary: account.income,
    side: account.email === ACCOUNTS.user.email ? 650 : 0,
    passive: account.email === ACCOUNTS.user.email ? 150 : 0,
    savingsGoal: Math.round(account.income * 0.12),
    investGoal: Math.round(account.income * 0.06),
  }));

  await streakRepo.save(streakRepo.create({
    userId: user.id,
    days: account.email === ACCOUNTS.memberTwo.email ? 4 : 9,
    lastLog: iso(0),
    graceUsed: false,
  }));

  await budgetRepo.delete({ userId: user.id });
  await budgetRepo.save(defaultBudgetCategories(account.income).map((category, index) => budgetRepo.create({
    ...category,
    userId: user.id,
    sortOrder: index,
  })));

  return user;
}

async function replaceEntries(userId: string, entries: Array<{ amount: number; category: string; note: string; offset: number }>) {
  const entryRepo = AppDataSource.getRepository(Entry);
  await entryRepo.delete({ userId });
  await entryRepo.save(entries.map((entry, index) => {
    const date = iso(entry.offset);
    return entryRepo.create({
      userId,
      amount: entry.amount,
      category: entry.category,
      entryDate: date,
      entryTs: new Date(`${date}T12:00:00.000Z`).getTime() + index * 60_000,
      note: entry.note,
      plaidTransactionId: null,
    });
  }));
}

async function upsertSubscription(user: User) {
  const repo = AppDataSource.getRepository(Subscription);
  const existing = await repo.findOne({ where: { userId: user.id } });
  const periodEnd = new Date();
  periodEnd.setFullYear(periodEnd.getFullYear() + 1);
  return repo.save(repo.create({
    id: existing?.id,
    userId: user.id,
    email: user.email,
    name: `${user.fname} ${user.lname || ''}`.trim(),
    plan: 'premium',
    billing: 'annual',
    status: 'active',
    paymentProvider: 'admin',
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    stripePriceId: null,
    paypalSubscriptionId: null,
    paypalPlanId: null,
    currentPeriodEnd: periodEnd,
  }));
}

async function seedTeam(teamAdmin: User, memberOne: User, memberTwo: User) {
  const teamRepo = AppDataSource.getRepository(TeamAccount);
  const memberRepo = AppDataSource.getRepository(TeamMember);
  const existing = await teamRepo.findOne({ where: { adminEmail: teamAdmin.email } });
  if (existing) await memberRepo.delete({ teamId: existing.id });
  const periodEnd = new Date();
  periodEnd.setMonth(periodEnd.getMonth() + 1);

  const team = await teamRepo.save(teamRepo.create({
    id: existing?.id,
    companyName: 'Nimbus Finance Group',
    adminName: 'Tara Lead',
    adminEmail: teamAdmin.email,
    plan: 'growth',
    billing: 'monthly',
    status: 'active',
    seatCount: 7,
    pricePerSeatCents: 1000,
    senderName: 'Nimbus People Team',
    notes: 'Seeded product test team with active and pending employees.',
    currentPeriodEnd: periodEnd,
  }));

  await memberRepo.save([
    memberRepo.create({
      teamId: team.id,
      userId: memberOne.id,
      email: memberOne.email,
      name: 'Maya Patel',
      status: 'active',
      streakDays: 9,
      joinedAt: new Date(`${iso(-12)}T10:00:00.000Z`),
      invitedAt: new Date(`${iso(-14)}T10:00:00.000Z`),
      inviteExpiresAt: new Date(`${iso(7)}T10:00:00.000Z`),
    }),
    memberRepo.create({
      teamId: team.id,
      userId: memberTwo.id,
      email: memberTwo.email,
      name: 'Ravi Shah',
      status: 'active',
      streakDays: 4,
      joinedAt: new Date(`${iso(-5)}T10:00:00.000Z`),
      invitedAt: new Date(`${iso(-7)}T10:00:00.000Z`),
      inviteExpiresAt: new Date(`${iso(7)}T10:00:00.000Z`),
    }),
    memberRepo.create({
      teamId: team.id,
      userId: null,
      email: 'pending.one@monivo.test',
      name: 'Pending One',
      status: 'pending',
      streakDays: 0,
      joinedAt: null,
      invitedAt: new Date(`${iso(-1)}T10:00:00.000Z`),
      inviteExpiresAt: new Date(`${iso(6)}T10:00:00.000Z`),
    }),
    memberRepo.create({
      teamId: team.id,
      userId: null,
      email: 'pending.two@monivo.test',
      name: 'Pending Two',
      status: 'pending',
      streakDays: 0,
      joinedAt: null,
      invitedAt: new Date(`${iso(0)}T10:00:00.000Z`),
      inviteExpiresAt: new Date(`${iso(7)}T10:00:00.000Z`),
    }),
  ]);

  return team;
}

async function ensureTeamMemberUserColumn() {
  await AppDataSource.query(`ALTER TABLE "team_members" ADD COLUMN IF NOT EXISTS "user_id" uuid`);
  await AppDataSource.query(`
    CREATE INDEX IF NOT EXISTS "idx_team_members_user_status"
    ON "team_members" ("user_id", "status")
  `);
}

async function seed() {
  await AppDataSource.initialize();
  try {
    await ensureTeamMemberUserColumn();

    const admin = await upsertUser(ACCOUNTS.admin);
    const user = await upsertUser(ACCOUNTS.user);
    const teamAdmin = await upsertUser(ACCOUNTS.teamAdmin);
    const memberOne = await upsertUser(ACCOUNTS.memberOne);
    const memberTwo = await upsertUser(ACCOUNTS.memberTwo);

    await upsertSubscription(user);
    await upsertSubscription(teamAdmin);

    await replaceEntries(user.id, [
      { amount: 4.75, category: 'coffee', note: 'Morning coffee', offset: 0 },
      { amount: 18.5, category: 'lunch', note: 'Lunch bowl', offset: 0 },
      { amount: 62.35, category: 'groceries', note: 'Weekly groceries', offset: -1 },
      { amount: 22.0, category: 'transport', note: 'Rideshare', offset: -2 },
      { amount: 89.99, category: 'shopping', note: 'Running shoes', offset: -5 },
    ]);
    await replaceEntries(memberOne.id, [
      { amount: 12.5, category: 'lunch', note: 'Team member lunch log', offset: 0 },
      { amount: 31.2, category: 'groceries', note: 'Groceries', offset: -1 },
    ]);
    await replaceEntries(memberTwo.id, [
      { amount: 7.25, category: 'coffee', note: 'Coffee', offset: 0 },
      { amount: 18.75, category: 'transport', note: 'Train pass', offset: -2 },
    ]);

    const team = await seedTeam(teamAdmin, memberOne, memberTwo);

    console.log('\nMONIVO product test data ready\n');
    console.log('Admin Dashboard');
    console.log(`  email:    ${ACCOUNTS.admin.email}`);
    console.log(`  password: ${ACCOUNTS.admin.password}`);
    console.log('  start server with: ADMIN_EMAILS=admin@monivo.test npm run start:prod');
    console.log('\nNormal Premium User');
    console.log(`  email:    ${ACCOUNTS.user.email}`);
    console.log(`  password: ${ACCOUNTS.user.password}`);
    console.log('\nTeam Admin');
    console.log(`  email:    ${ACCOUNTS.teamAdmin.email}`);
    console.log(`  password: ${ACCOUNTS.teamAdmin.password}`);
    console.log(`  team:     ${team.companyName}`);
    console.log(`  seats:    ${team.seatCount}`);
    console.log('\nActive Team Members');
    console.log(`  ${ACCOUNTS.memberOne.email} / ${ACCOUNTS.memberOne.password}`);
    console.log(`  ${ACCOUNTS.memberTwo.email} / ${ACCOUNTS.memberTwo.password}`);
    console.log('\nPending Invites');
    console.log('  pending.one@monivo.test');
    console.log('  pending.two@monivo.test\n');
  } finally {
    await AppDataSource.destroy();
  }
}

void seed().catch((error) => {
  console.error('Product seed failed:', error);
  process.exit(1);
});
