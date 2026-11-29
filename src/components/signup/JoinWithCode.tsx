// src/components/signup/JoinWithCode.tsx
// Joining another business while signed in (start screen, or "Join another business" in the
// profile menu): the code, then straight in (invitation) or a request a manager approves (join
// code). A second try while a request waits says "Request already sent" instead of asking again;
// the request uses the account's own name, email and phone.
import React, { useState } from 'react';
import CodeEntry from './CodeEntry';
import { Actions, Notice, PrimaryButton, StepTitle } from '../../app/auth/AuthKit';
import { CODE_LENGTH, clearPendingCode, codeUseMessage, readPendingCode, useCode, type CodeUse } from '../../services/joinCodes';
import { useAuthStore } from '../../stores/authStore';

export default function JoinWithCode({
  onDone,
  onBack,
  showTitle = true,
}: {
  /** Off inside a sheet that has its own title. */
  readonly showTitle?: boolean;
  /** After the code was used: joined, request sent, or already waiting. */
  readonly onDone: (result: CodeUse) => void;
  readonly onBack?: () => void;
}): React.JSX.Element {
  const [code, setCode] = useState(readPendingCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [wrong, setWrong] = useState(false);
  const [result, setResult] = useState<CodeUse | null>(null);

  const submit = async (value: string): Promise<void> => {
    setBusy(true);
    setError('');
    setWrong(false);
    const res = await useCode(value);
    clearPendingCode();
    if (!res.ok) {
      setBusy(false);
      setWrong(true);
      setError(res.error);
      return;
    }
    if (res.data.status === 'joined') await useAuthStore.getState().refreshSession();
    setBusy(false);
    setCode('');
    setResult(res.data);
    onDone(res.data);
  };

  return (
    <form
      className="flex flex-1 flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(code);
      }}
    >
      {showTitle ? (
        <StepTitle title="Join a business" onBack={onBack}>
          Enter the 8-character code from your invitation email or the shop's QR picture. Your name, email and phone go with the request.
        </StepTitle>
      ) : (
        <p className="text-sm leading-relaxed text-app-text-muted">
          Enter the 8-character code from your invitation email or the shop's QR picture. Your name, email and phone go with the request.
        </p>
      )}
      {result && <Notice tone="success">{codeUseMessage(result)}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      <CodeEntry
        value={code}
        onChange={(v) => {
          setCode(v);
          setWrong(false);
          setResult(null);
        }}
        onComplete={(v) => void submit(v)}
        onProblem={setError}
        disabled={busy}
        invalid={wrong}
      />
      <Actions>
        <PrimaryButton busy={busy} busyText="Checking the code…" disabled={code.length !== CODE_LENGTH}>
          Join
        </PrimaryButton>
      </Actions>
    </form>
  );
}
