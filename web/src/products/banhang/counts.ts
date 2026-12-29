// What waits for someone, for the badges and the opening pages. Only lists this person may read are asked for.
import { customers } from '../../domains/sales/api';
import { docs } from '../../domains/sales/api';
import { items, stock } from '../../domains/inventory/api';
import { ymd } from '../../kit/filters';
import { useApi } from '../../shared/api';
import { can } from '../../shared/session';

const PAPERS = 'sell|money|stock|reports'; const PEOPLE = 'sell|money|reports'; const GOODS = 'sell|stock|prices|reports';
/** Orders that should have been handed over by now, and customers past their due date. `at`: read again when it changes. */
export function useLate(at: string) {
  const { data: open } = useApi(can(PAPERS) ? docs('order', { stage: 'open', limit: 500 }) : null, [at]); const { data: people } = useApi(can(PEOPLE) ? customers : null, [at]); const today = ymd(new Date());
  return { ready: (open !== null || !can(PAPERS)) && (people !== null || !can(PEOPLE)), deliver: open?.count ?? 0, late: open?.rows.filter((d) => d.expected_at && d.expected_at < today).length ?? 0, overdue: people?.filter((c) => c.overdue > 0).length ?? 0, people: people?.filter((c) => c.active).length ?? 0 };
}
export function useStoreCounts() {
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  const { data: fresh } = useApi(can(PAPERS) ? docs('order', { from: midnight.toISOString(), limit: 1 }) : null); const { data: goods } = useApi(can(GOODS) ? items : null); const { data: low } = useApi(can(GOODS) ? stock({ filter: 'low' }) : null);
  return { today: fresh?.count ?? 0, goods: goods?.filter((i) => i.active).length ?? 0, low: low?.length ?? 0 };
}
