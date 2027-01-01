import { MessageCircle } from 'lucide-react';
import type { Message } from '../lib/coach/model';
import type { IsoDate } from '../lib/madplan/dates';
import { sundhedDagHref, sundhedVanerHref } from '../lib/routes';
import { Card } from '../ui/card';
import { Icon } from '../ui/icon';

/** The coach's one message now (ADR-18), with a way to where it is done. */
export function CoachCard({ message, today }: { message: Message; today: IsoDate }) {
  const link = message.page === 'dag' ? { href: sundhedDagHref(today), label: 'Åbn dagen' } : message.page === 'vaner' ? { href: sundhedVanerHref(), label: 'Åbn vaner' } : null;
  return (
    <Card role="note" aria-label="Coach" className="flex items-start gap-3">
      <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-sp-primary-tint text-sp-primary"><Icon icon={MessageCircle} size={20} /></span>
      <div className="min-w-0 flex-1">
        <p className="sp-body break-words">{message.text}</p>
        {link && <a href={link.href} className="sp-button-sm inline-flex min-h-sp-target items-center text-sp-primary">{link.label}</a>}
      </div>
    </Card>
  );
}
