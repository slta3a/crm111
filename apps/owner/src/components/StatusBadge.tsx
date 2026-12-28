import { Badge, companyStatusTone, paymentStatusTone } from './Badge';
import { dictValue } from '@/lib/i18n';
import type { Dictionary } from '@/dictionaries/ar';

export function CompanyStatusBadge({
  dict,
  status,
}: {
  dict: Dictionary;
  status?: string | null;
}) {
  return (
    <Badge tone={companyStatusTone(status)}>
      {dictValue(dict, `companies.status.${status ?? ''}`) ??
        status ??
        dict['common.dash']}
    </Badge>
  );
}

export function PaymentStatusBadge({
  dict,
  status,
}: {
  dict: Dictionary;
  status?: string | null;
}) {
  return (
    <Badge tone={paymentStatusTone(status)}>
      {dictValue(dict, `payments.status.${status ?? ''}`) ??
        status ??
        dict['common.dash']}
    </Badge>
  );
}
