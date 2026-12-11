import { ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../users/user.entity';
import { Bill } from './bill.entity';
import { BillCalendarDto, BillNotificationPreferencesDto, CreateBillDto, UpdateBillDto } from './bill-calendar.dto';

export const DEFAULT_BILL_NOTIFICATION_PREFERENCES: BillNotificationPreferencesDto = {
  reminderDays: 3,
  dangerZone: true,
  upcomingBill: true,
  paymentConfirmed: true,
  monthlySummary: false,
  safeToSpend: true,
  quietHours: true,
};

type BillCluster = {
  startDay: number;
  endDay: number;
  days: number[];
  severity: 'red' | 'amber';
  total: number;
  bills: Array<BillCalendarDto['bills'][number] & { actualDay: number }>;
};

@Injectable()
export class BillCalendarService {
  constructor(
    @Optional() @InjectRepository(Bill) private readonly billRepo?: Repository<Bill>,
    @Optional() @InjectRepository(User) private readonly userRepo?: Repository<User>,
  ) {}

  async getNotificationPreferences(userId: string) {
    const user = await this.userRepository().findOne({ where: { id: userId }, select: ['id', 'notificationPreferences'] });
    return { ...DEFAULT_BILL_NOTIFICATION_PREFERENCES, ...(user?.notificationPreferences ?? {}) };
  }

  async updateNotificationPreferences(userId: string, dto: BillNotificationPreferencesDto) {
    const repo = this.userRepository();
    const user = await repo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    user.notificationPreferences = { ...DEFAULT_BILL_NOTIFICATION_PREFERENCES, ...dto };
    await repo.save(user);
    return user.notificationPreferences;
  }

  analyze(dto: BillCalendarDto) {
    const todayDay = dto.todayDay ?? new Date().getDate();
    const total = dto.bills.reduce((sum, bill) => sum + bill.amount, 0);
    const unpaid = dto.bills.filter((bill) => !bill.paid).reduce((sum, bill) => sum + bill.amount, 0);
    const incomePercent = dto.monthlyIncome ? (total / dto.monthlyIncome) * 100 : null;
    const clusters = this.clusters(dto.bills);
    const upcoming = [...dto.bills]
      .filter((bill) => !bill.paid)
      .sort((a, b) => this.daysUntil(a.day, todayDay) - this.daysUntil(b.day, todayDay))
      .slice(0, 5)
      .map((bill) => ({ ...bill, daysFromToday: this.daysUntil(bill.day, todayDay) }));

    return {
      total,
      unpaid,
      count: dto.bills.length,
      incomePercent,
      clusters,
      dangerDays: {
        red: [...new Set(clusters.filter((cluster) => cluster.severity === 'red').flatMap((cluster) => cluster.days))],
        amber: [...new Set(clusters.filter((cluster) => cluster.severity === 'amber').flatMap((cluster) => cluster.days))],
      },
      upcoming,
      insight: this.insight(total, unpaid, incomePercent, clusters.length),
    };
  }

  findBills(userId: string) {
    const repo = this.repository();
    return repo.find({ where: { userId }, order: { day: 'ASC', createdAt: 'ASC' } });
  }

  async createBill(userId: string, dto: CreateBillDto) {
    const repo = this.repository();
    const bill = repo.create({
      userId,
      name: dto.name.trim(),
      amount: dto.amount,
      day: dto.day,
      cat: dto.cat?.trim() || 'other',
      icon: dto.icon?.trim() || '📦',
      recur: dto.recur?.trim() || 'monthly',
      paid: dto.paid ?? false,
    });
    return repo.save(bill);
  }

  async updateBill(userId: string, id: string, dto: UpdateBillDto) {
    const repo = this.repository();
    const bill = await repo.findOne({ where: { id } });
    if (!bill) throw new NotFoundException('Bill not found');
    if (bill.userId !== userId) throw new ForbiddenException();
    if (dto.name !== undefined) bill.name = dto.name.trim();
    if (dto.amount !== undefined) bill.amount = dto.amount;
    if (dto.day !== undefined) bill.day = dto.day;
    if (dto.cat !== undefined) bill.cat = dto.cat.trim() || 'other';
    if (dto.icon !== undefined) bill.icon = dto.icon.trim() || '📦';
    if (dto.recur !== undefined) bill.recur = dto.recur.trim() || 'monthly';
    if (dto.paid !== undefined) bill.paid = dto.paid;
    return repo.save(bill);
  }

  async deleteBill(userId: string, id: string) {
    const repo = this.repository();
    const bill = await repo.findOne({ where: { id } });
    if (!bill) throw new NotFoundException('Bill not found');
    if (bill.userId !== userId) throw new ForbiddenException();
    await repo.remove(bill);
  }

  private clusters(bills: BillCalendarDto['bills']): BillCluster[] {
    const clusters: BillCluster[] = [];
    const seen = new Set<string>();
    for (let day = 1; day <= 31; day++) {
      const windowBills = bills
        .map((bill) => ({ ...bill, actualDay: bill.day }))
        .filter((bill) => bill.actualDay >= day && bill.actualDay <= day + 2);
      if (windowBills.length < 2) continue;
      const key = windowBills.map((bill) => `${bill.id ?? bill.name}-${bill.day}`).sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      clusters.push({
        startDay: day,
        endDay: day + 2,
        days: [day, day + 1, day + 2],
        severity: windowBills.length >= 3 ? 'red' : 'amber',
        total: windowBills.reduce((sum, bill) => sum + bill.amount, 0),
        bills: windowBills,
      });
    }
    return clusters;
  }

  private insight(total: number, unpaid: number, incomePercent: number | null, clusterCount: number) {
    if (incomePercent !== null && incomePercent > 60) return `Fixed bills use ${Math.round(incomePercent)}% of income. Review subscriptions and due dates first.`;
    if (clusterCount > 0) return `${clusterCount} bill cluster${clusterCount > 1 ? 's' : ''} found. Moving one due date can smooth cash flow.`;
    if (unpaid === 0) return 'All bills are marked paid for this cycle.';
    return `${this.money(unpaid)} remains unpaid this cycle.`;
  }

  private money(value: number): string {
    return `$${Math.round(value).toLocaleString('en-US')}`;
  }

  private daysUntil(day: number, todayDay: number): number {
    const daysInMonth = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
    return (day - todayDay + daysInMonth) % daysInMonth;
  }

  private repository(): Repository<Bill> {
    if (!this.billRepo) throw new Error('Bill repository is not configured.');
    return this.billRepo;
  }

  private userRepository(): Repository<User> {
    if (!this.userRepo) throw new Error('User repository is not configured.');
    return this.userRepo;
  }
}
