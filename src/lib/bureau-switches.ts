import { BUREAU_LABELS, BUREAUS, isIntegrated } from "./bureaus";
import { db } from "./db";

export type BureauSwitchItem = {
  code: string;
  label: string;
  on: boolean;
  /** Active programs that use this bureau. */
  programs: number;
  changedBy: string | null;
  changedAt: Date | null;
};

/**
 * The on/off switch for each bureau an organization can use. Its admins (and a superadmin viewing it) use
 * them to stop all enquiries, e.g. to control spend.
 */
export async function bureauSwitchItems(organizationId: string): Promise<BureauSwitchItem[]> {
  const [settings, programs] = await Promise.all([
    db.bureauSetting.findMany({ where: { organizationId, enabled: true } }),
    db.program.groupBy({ by: ["bureau"], where: { organizationId, active: true }, _count: true }),
  ]);
  return BUREAUS.filter((code) => isIntegrated(code)).flatMap((code) => {
    const setting = settings.find((s) => s.bureau === code);
    if (!setting) return [];
    return [
      {
        code,
        label: BUREAU_LABELS[code],
        on: !setting.switchedOff,
        programs: programs.find((p) => p.bureau === code)?._count ?? 0,
        changedBy: setting.switchedBy,
        changedAt: setting.switchedAt,
      },
    ];
  });
}
