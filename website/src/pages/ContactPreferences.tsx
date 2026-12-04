import { useEffect, useState } from 'react';
import { friendlyError, supabase } from '../api';
import { ErrorText } from '../ui';
import { Checkbox } from '../Checkbox';

interface Choices {
  service: boolean;
  promotions: boolean;
}

/** What the shop may message this customer about. Saves as soon as a box changes. */
export default function ContactPreferences() {
  const [choices, setChoices] = useState<Choices | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.rpc('get_my_contact_preferences').then(({ data, error: loadError }) => {
      if (loadError) setError(friendlyError(loadError));
      else setChoices(data as Choices);
    });
  }, []);

  const change = async (next: Choices) => {
    const previous = choices;
    setChoices(next);
    setError('');
    const { error: saveError } = await supabase.rpc('update_my_contact_preferences', {
      p_service: next.service,
      p_promotions: next.promotions,
    });
    if (saveError) {
      setChoices(previous);
      setError(friendlyError(saveError));
    }
  };

  return (
    <section className="mt-8 border-t border-line pt-6">
      <h2 className="text-xl font-semibold">Messages from us</h2>
      {choices && (
        <div className="mt-3 space-y-3">
          <Checkbox
            checked={choices.service}
            onChange={(service) => change({ ...choices, service })}
            label="Order updates and reminders"
            description="You can still follow orders here."
          />
          <Checkbox
            checked={choices.promotions}
            onChange={(promotions) => change({ ...choices, promotions })}
            label="Offers and news"
            description="Now and then, never too often."
          />
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
