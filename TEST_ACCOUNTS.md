# MONIVO Test Accounts

Run the seed:

```bash
npm run seed:product
```

Admin route requires:

```bash
ADMIN_EMAILS=admin@monivo.test npm run start:prod
```

## Admin

- URL: `/admin/`
- Email: `admin@monivo.test`
- Password: `MonivoAdmin123!`

## Normal Premium User

- URL: `/`
- Email: `sam.user@monivo.test`
- Password: `MonivoUser123!`
- Data: Premium annual subscription, income, budget, streak, and spending entries.

## Team Admin

- URL: `/teams.html`
- Email: `team.admin@monivo.test`
- Password: `TeamAdmin123!`
- Team: `Nimbus Finance Group`
- Seats: `7`
- Expected dashboard: 2 active members, 2 pending invites, 4 used seats, 3 remaining seats.

## Active Team Members

- Email: `maya.member@monivo.test`
- Password: `TeamMember123!`
- Expected team status: active, streak 9.

- Email: `ravi.member@monivo.test`
- Password: `TeamMember123!`
- Expected team status: active, streak 4.

## Pending Invites

- `pending.one@monivo.test`
- `pending.two@monivo.test`

These pending emails intentionally do not have accounts yet. Sign up with either same email to test invite acceptance.
