// The last look before an email goes: how many get it, who doesn't and why, over how many days, and
// whether it goes now or later.
import { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { FormSheet, primaryBtn, secondaryBtn } from '../../../components/shared/FormSheet';
import { Segmented } from '../../../components/shared/Choice';
import { DateTimeInput, Field } from '../../../components/shared/Input';
import { Loader } from '../../../components/shared/Loader';
import { forPeople, waits, type SendCheck } from '../../../services/emailBroadcasts';

/** Names shown before "and 12 more". */
const NAMES_SHOWN = 8;

function LeftOut({ why, names }: { why: string; names: string[] }) {
  if (!names.length) return null;
  const more = names.length - NAMES_SHOWN;
  return (
    <li>
      <p className="text-sm font-medium text-app-text">{why}</p>
      <p className="text-sm text-app-text-muted [overflow-wrap:anywhere]">{names.slice(0, NAMES_SHOWN).join(', ')}{more > 0 ? ` and ${more} more` : ''}</p>
    </li>
  );
}

export function SendSheet({ check, valueLabels, sending, onTime, onSend, onClose }: {
  /** Null while it is being worked out. */
  check: SendCheck | null;
  valueLabels: Record<string, string>;
  sending: boolean;
  /** Another time was chosen: check again when they would go. */
  onTime: (sendAt: string | null) => void;
  onSend: (sendAt: string | null) => void;
  onClose: () => void;
}) {
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const [at, setAt] = useState<string | null>(null);
  const tooEarly = when === 'later' && (!at || new Date(at).getTime() <= Date.now());
  const asked = when === 'later' && !tooEarly ? at : null;
  const held = check ? waits(check, asked ? new Date(asked) : new Date()) : null;
  // The check that opened the sheet was for now.
  const [checkedFor, setCheckedFor] = useState<string | null>(null);
  useEffect(() => {
    if (asked === checkedFor) return;
    setCheckedFor(asked);
    onTime(asked);
  }, [asked, checkedFor, onTime]);
  const missing = check ? [...new Set(check.missing.map((m) => m.value))] : [];
  const left = check ? check.noEmail.length + check.off.length + check.missing.length : 0;

  return (
    <FormSheet
      title="Send this email"
      onClose={onClose}
      footer={(
        <>
          <button type="button" className={secondaryBtn} onClick={onClose}>Back</button>
          <button type="button" className={primaryBtn} disabled={!check || check.willGet === 0 || sending || tooEarly} onClick={() => onSend(when === 'later' ? at : null)}>
            <Send size={15} /> {sending ? 'Sending...' : when === 'later' ? 'Send later' : 'Send now'}
          </button>
        </>
      )}
    >
      {!check && <Loader label="Checking who gets it…" size="section" />}
      {check && (
        <>
          <p className="text-base font-semibold text-app-text">{forPeople(check.willGet)} will get it</p>
          {held && (
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-app-text">
              {held}
            </p>
          )}
          {left > 0 && (
            <div className="rounded-xl border border-app-border p-3">
              <p className="mb-2 text-sm text-app-text-muted">{forPeople(left)} left out</p>
              <ul className="space-y-2">
                <LeftOut why="No email address" names={check.noEmail} />
                <LeftOut why="Turned these emails off, or the address bounced" names={check.off} />
                {missing.map((v) => (
                  <LeftOut key={v} why={`No ${(valueLabels[v] ?? v).toLowerCase()}, which this email uses`} names={check.missing.filter((m) => m.value === v).map((m) => m.name)} />
                ))}
              </ul>
            </div>
          )}
          <Segmented<'now' | 'later'> ariaLabel="When" value={when} onChange={setWhen} options={[{ id: 'now', label: 'Now' }, { id: 'later', label: 'Later' }]} />
          {when === 'later' && (
            <Field label="Date and time" error={at && tooEarly ? 'Choose a time that is still to come.' : undefined}>
              <DateTimeInput value={at} onChange={setAt} />
            </Field>
          )}
        </>
      )}
    </FormSheet>
  );
}

export default SendSheet;
