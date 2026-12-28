import { redirect } from 'next/navigation';

/** `/ar` and `/en` land on the dashboard. */
export default function LocaleIndexPage({
  params,
}: {
  params: { locale: string };
}) {
  const locale = params.locale === 'en' ? 'en' : 'ar';
  redirect(`/${locale}/dashboard`);
}
