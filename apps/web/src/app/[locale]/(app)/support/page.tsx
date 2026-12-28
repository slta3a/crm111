'use client';

/**
 * Support — ticket list with threads.
 */
import { useState } from 'react';
import { apiPost } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { useApi } from '@/lib/useApi';
import { formatDateTime } from '@/lib/format';
import { Badge, Button, Card, ErrorState, Field, Input, Select, Skeleton, Textarea } from '@/components/ui/primitives';
import { Modal, useToast } from '@/components/ui/overlays';
import { Drawer } from '@/components/ui/overlays';

interface TicketDto {
  id: string;
  subject: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  priority: string;
  messagesCount: number;
  createdAt: string;
  updatedAt: string;
}

interface TicketDetail {
  id: string;
  subject: string;
  status: string;
  priority: string;
  messages: Array<{ id: string; body: string; isStaffReply: boolean; createdAt: string }>;
}

const TICKET_STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  OPEN: { bg: '#EFF6FF', text: '#1D4ED8' },
  IN_PROGRESS: { bg: '#FFFBEB', text: '#B45309' },
  RESOLVED: { bg: '#ECFDF5', text: '#047857' },
  CLOSED: { bg: '#F8FAFC', text: '#64748B' },
};

export default function SupportPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const toast = useToast();
  const { data, loading, error, reload } = useApi<{ items: TicketDto[] }>('/support/tickets');
  const [showCreate, setShowCreate] = useState(false);
  const [openTicket, setOpenTicket] = useState<string | null>(null);
  const detail = useApi<TicketDetail>(openTicket ? `/support/tickets/${openTicket}` : null);
  const [reply, setReply] = useState('');

  const closeTicket = async (id: string) => {
    try {
      await apiPost(`/support/tickets/${id}/close`);
      toast.success(t('support.closed'));
      reload();
      setOpenTicket(null);
    } catch {
      toast.error(t('error.UNEXPECTED'));
    }
  };

  const sendReply = async () => {
    if (!openTicket || !reply.trim()) return;
    try {
      await apiPost(`/support/tickets/${openTicket}/reply`, { message: reply.trim() });
      setReply('');
      detail.reload();
    } catch {
      toast.error(t('error.UNEXPECTED'));
    }
  };

  if (error) return <ErrorState message={t('error.UNEXPECTED')} onRetry={reload} />;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">{t('support.title')}</h1>
          <p className="mt-0.5 text-xs text-muted">{t('support.subtitle')}</p>
        </div>
        <Button size="sm" onClick={() => setShowCreate(true)}>+ {t('support.create')}</Button>
      </header>

      {loading ? (
        <div className="flex flex-col gap-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
      ) : (data?.items ?? []).length === 0 ? (
        <Card><p className="py-10 text-center text-xs text-muted">{t('support.empty')}</p></Card>
      ) : (
        <div className="flex flex-col gap-2">
          {(data?.items ?? []).map((ticket) => (
            <button
              key={ticket.id}
              onClick={() => setOpenTicket(ticket.id)}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3 text-start transition-colors hover:border-primary/40 hover:bg-primary-soft/30"
            >
              <div>
                <p className="text-sm font-semibold text-ink">{ticket.subject}</p>
                <p className="text-xs text-muted">{formatDateTime(ticket.createdAt, locale)} · {ticket.messagesCount} {t('support.messages')}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge bg="#F8FAFC" text="#475569">{t(`priority.${ticket.priority}`)}</Badge>
                <Badge bg={TICKET_STATUS_COLORS[ticket.status].bg} text={TICKET_STATUS_COLORS[ticket.status].text}>
                  {t(`support.st.${ticket.status}`)}
                </Badge>
              </div>
            </button>
          ))}
        </div>
      )}

      <CreateTicketModal open={showCreate} onClose={() => setShowCreate(false)} locale={locale} onCreated={reload} />

      <Drawer open={openTicket !== null} onClose={() => setOpenTicket(null)} title={detail.data?.subject ?? t('support.title')}>
        {detail.loading || !detail.data ? (
          <div className="flex flex-col gap-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-lg" />)}</div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2.5">
              {detail.data.messages.map((m) => (
                <div key={m.id} className={`max-w-[85%] rounded-xl border p-3 ${m.isStaffReply ? 'border-primary/30 bg-primary-soft self-start' : 'border-line bg-card self-end'}`}>
                  <p className="text-xs text-ink">{m.body}</p>
                  <p className="mt-1 text-[10px] text-muted">
                    {m.isStaffReply ? t('support.staff') : t('support.you')} · {formatDateTime(m.createdAt, locale)}
                  </p>
                </div>
              ))}
            </div>
            {detail.data.status !== 'CLOSED' && (
              <div className="mt-2 flex flex-col gap-2 border-t border-line pt-3">
                <Textarea value={reply} onChange={(e) => setReply(e.target.value)} placeholder={t('support.replyPlaceholder')} className="min-h-[70px]" />
                <div className="flex justify-end gap-2">
                  <Button variant="secondary" size="sm" onClick={() => void closeTicket(detail.data!.id)}>{t('support.closeTicket')}</Button>
                  <Button size="sm" onClick={() => void sendReply()}>{t('support.send')}</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}

function CreateTicketModal({ open, onClose, locale, onCreated }: { open: boolean; onClose: () => void; locale: Locale; onCreated: () => void }) {
  const t = getT(locale);
  const toast = useToast();
  const [subject, setSubject] = useState('');
  const [priority, setPriority] = useState('MEDIUM');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!subject || !message) {
      toast.error(t('pipeline.fillRequired'));
      return;
    }
    setLoading(true);
    try {
      await apiPost('/support/tickets', { subject, priority, message });
      toast.success(t('support.created'));
      onCreated();
      onClose();
      setSubject(''); setMessage(''); setPriority('MEDIUM');
    } catch {
      toast.error(t('error.UNEXPECTED'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('support.create')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={() => void submit()} loading={loading}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('support.subject')} required><Input value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
        <Field label={t('leads.priority')}>
          <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
            {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((p) => <option key={p} value={p}>{t(`priority.${p}`)}</option>)}
          </Select>
        </Field>
        <Field label={t('support.message')} required><Textarea value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
