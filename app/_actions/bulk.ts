// Bulk operations triggered from the /admin page:
//
//   rolloverMeals       — end-of-week chore. Resets every member's
//                         weeklyPlan back to their defaultPlan. As a side
//                         effect, for out-of-house members who didn't mark
//                         Out, increments lunchesOwed / dinnersOwed so the
//                         treasurer can bill them separately.
//   resetMeals          — nuclear option. Rebuilds plans for everyone based
//                         on house status and zeroes out owed counts. Used
//                         at the start of a semester / after a break.
//   promoteNewMembers   — flips every NewMember to InHouse (after initiation).
//
// All three check the admin session themselves (app/_lib/adminGuard.ts).
// Server actions can be called with a direct POST, so middleware.ts alone
// isn't enough to guard them.

"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/app/_lib/prisma";
import { isAdmin, NOT_ADMIN } from "@/app/_lib/adminGuard";
import {
  LUNCH_SLOTS,
  DINNER_SLOTS,
  MEAL_VALUES,
  SLOT_COUNT,
  defaultPlanForStatus,
} from "@/app/_lib/meals";

export type BulkResult = { ok: true; message: string } | { ok: false; error: string };

// Rollover: for each out-of-house member, walks their weeklyPlan and
// increments lunchesOwed / dinnersOwed for any slot they DIDN'T mark "Out"
// (because that means they ate at the house). The treasurer reads those
// counts off /treasurer and bills the member separately — this action
// itself doesn't touch money.
//
// After tallying, copies each member's permanent defaultPlan back into
// their current weeklyPlan to prepare for the next week. It deliberately
// leaves the chicken count alone: that resets itself every Saturday 00:00
// via the week tag (chickenWeekOf), so rollover timing can't disturb it.
//
// Note the billing loop below is deliberately blind to the healthy option: a
// chicken meal is a swap, not a skip, so it's still an attended meal and still
// billable.
//
// We bucket the increments by meal type (lunch vs dinner) using the
// LUNCH_SLOTS / DINNER_SLOTS lookup sets from app/_lib/meals.ts so the
// treasurer report can show them separately.
//
// Everything happens inside one transaction — if any update fails, none
// of them apply, so counts can't get partially stranded.
export async function rolloverMeals(): Promise<BulkResult> {
  if (!(await isAdmin())) return NOT_ADMIN;

  const members = await prisma.member.findMany({
    select: {
      id: true,
      houseStatus: true,
      weeklyPlan: true,
      defaultPlan: true,
    },
  });
  const lunchSet = new Set<number>(LUNCH_SLOTS);
  const dinnerSet = new Set<number>(DINNER_SLOTS);

  await prisma.$transaction(
    members.map((m) => {
      let lunchInc = 0;
      let dinnerInc = 0;
      // Only out-of-house members get billed; in-house members already
      // paid for the meal plan as part of room-and-board.
      if (m.houseStatus === "OutOfHouse") {
        for (let i = 0; i < SLOT_COUNT; i++) {
          if (m.weeklyPlan[i] !== MEAL_VALUES.Out) {
            if (lunchSet.has(i)) lunchInc += 1;
            else if (dinnerSet.has(i)) dinnerInc += 1;
          }
        }
      }
      return prisma.member.update({
        where: { id: m.id },
        data: {
          weeklyPlan: m.defaultPlan,
          lunchesOwed: { increment: lunchInc },
          dinnersOwed: { increment: dinnerInc },
        },
      });
    }),
  );

  revalidatePath("/plates");
  revalidatePath("/treasurer");
  revalidatePath("/this-week");
  return { ok: true, message: `Rolled over ${members.length} member(s).` };
}

// Reset: rebuild both plan arrays for everyone and zero out owed counts.
// InHouse + NewMember get all-In (they default to eating); everyone else
// (OutOfHouse, Alumni) gets all-Out. Typically run at the start of a
// semester or after the site comes back from a break.
export async function resetMeals(): Promise<BulkResult> {
  if (!(await isAdmin())) return NOT_ADMIN;

  const members = await prisma.member.findMany({
    select: { id: true, houseStatus: true },
  });
  await prisma.$transaction(
    members.map((m) => {
      const plan = defaultPlanForStatus(m.houseStatus);
      return prisma.member.update({
        where: { id: m.id },
        data: {
          weeklyPlan: plan,
          defaultPlan: plan,
          lunchesOwed: 0,
          dinnersOwed: 0,
          healthyQuota: 0,
          defaultHealthyQuota: 0,
          healthySlots: [],
          healthyWeekOf: null,
        },
      });
    }),
  );

  revalidatePath("/plates");
  revalidatePath("/treasurer");
  return { ok: true, message: `Reset ${members.length} member(s).` };
}

// Promote: simple bulk update — every "NewMember" becomes "InHouse".
// Run after initiation each semester. Their meal plans are unaffected because
// NewMembers and InHouse members both default to eating all meals.
export async function promoteNewMembers(): Promise<BulkResult> {
  if (!(await isAdmin())) return NOT_ADMIN;

  const result = await prisma.member.updateMany({
    where: { houseStatus: "NewMember" },
    data: { houseStatus: "InHouse" },
  });
  revalidatePath("/admin/roster");
  return { ok: true, message: `Promoted ${result.count} new member(s).` };
}
