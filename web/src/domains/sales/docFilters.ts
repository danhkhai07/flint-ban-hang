import { useEffect, useState } from 'react';
import type { Choice, DateRange, FilterField } from '../../kit/filters';
import { dateRange } from '../../kit/filters';
import { useApi } from '../../shared/api';
import { useParam } from '../../shared/router';
import type { App } from '../../shared/types.gen';
import { warehouses as warehouseList } from '../inventory/api';
import { customers as customerList } from './api';
import { PAYMENT, type DocKind } from './labels';

export type DocFilters = ReturnType<typeof useDocFilters>;
/** What a list of quotes or orders can be narrowed down to, whichever way it is drawn. */
export function useDocFilters(kind: DocKind, config: App) {
  const initial = useParam('stage') ?? ''; const isOrder = kind === 'order'; const shop = config.salesPages;
  const [q, setQ] = useState(''); const [stage, setStage] = useState(initial); const [f, setF] = useState({ time: null as DateRange | null, payment: '', customer: '', salesperson: '', channel: '', warehouse: '' });
  useEffect(() => { if (initial) setStage(initial); }, [initial]);
  const { data: customers } = useApi(customerList); const { data: warehouses } = useApi(warehouseList);
  const [from, to] = dateRange(f.time);
  const fields: FilterField<typeof f>[] = [
    { key: 'time', label: 'Thời gian', type: 'daterange' },
    ...(isOrder ? [{ key: 'payment' as const, label: 'Thanh toán', type: 'segmented' as const, options: [...Object.entries(PAYMENT), ['late', 'Nợ quá hạn']] as Choice[] }] : []),
    { key: 'customer', label: config.labels.customer, type: 'select', options: (customers ?? []).map((c) => [c.id, c.name]) },
    { key: 'salesperson', label: 'Nhân viên bán', type: 'select', options: config.salespeople.map((s) => [s, s]) },
    ...(shop ? [{ key: 'channel' as const, label: 'Kênh bán', type: 'select' as const, options: config.channels.map((s): Choice => [s, s]) }] : []),
    ...(isOrder && warehouses && warehouses.length > 1 ? [{ key: 'warehouse' as const, label: config.labels.warehouse, type: 'select' as const, options: warehouses.map((w): Choice => [w.id, w.name]) }] : []),
  ];
  return { q, setQ, stage, setStage, f, setF, fields, params: { ...f, time: '', stage, q, from, to } };
}
