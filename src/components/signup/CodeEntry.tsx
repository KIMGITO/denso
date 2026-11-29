// src/components/signup/CodeEntry.tsx
// The one place a business code goes in: 8 boxes (ABCD-EFGH), or scan its QR code with the camera,
// or choose a picture of it (a join-code image shared on WhatsApp). Used before sign-in (Join tab)
// and after (start screen, "Join another business").
import React, { useRef, useState } from 'react';
import { ImageIcon, ScanLine } from 'lucide-react';
import { OtpInput } from '../OtpInput';
import QrScanner, { readQrFromFile } from '../shared/QrScanner';
import { OutlineButton } from '../../app/auth/AuthKit';
import { CODE_HALF, CODE_LENGTH, codeFrom } from '../../services/joinCodes';

export default function CodeEntry({
  value,
  onChange,
  onComplete,
  onProblem,
  disabled,
  invalid,
}: {
  readonly value: string;
  readonly onChange: (code: string) => void;
  /** All 8 filled (typed, pasted, scanned or read from a picture). */
  readonly onComplete: (code: string) => void;
  /** A scan or picture without a code in it. */
  readonly onProblem: (message: string) => void;
  readonly disabled?: boolean;
  readonly invalid?: boolean;
}): React.JSX.Element {
  const [scanning, setScanning] = useState(false);
  const picture = useRef<HTMLInputElement>(null);

  const found = (text: string | null): void => {
    const code = text ? codeFrom(text) : null;
    if (!code) {
      onProblem(text ? 'That QR code is not a business code.' : 'No QR code found in that picture. Try a clearer one.');
      return;
    }
    onChange(code);
    onComplete(code);
  };

  return (
    <div className="flex flex-col gap-4">
      <OtpInput
        length={CODE_LENGTH}
        groupAfter={CODE_HALF}
        alphanumeric
        label="Business code"
        value={value}
        onChange={onChange}
        onComplete={onComplete}
        disabled={disabled}
        invalid={invalid}
      />
      <div className="flex items-center gap-3 text-sm text-app-text-muted" aria-hidden>
        <span className="h-px flex-1 bg-app-border" />
        or
        <span className="h-px flex-1 bg-app-border" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <OutlineButton onClick={() => setScanning(true)} disabled={disabled}>
          <ScanLine size={18} aria-hidden /> Scan QR code
        </OutlineButton>
        <OutlineButton onClick={() => picture.current?.click()} disabled={disabled}>
          <ImageIcon size={18} aria-hidden /> Use a picture
        </OutlineButton>
      </div>
      <input
        ref={picture}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          // The same picture can be chosen again after a failed read.
          if (picture.current) picture.current.value = '';
          if (f) found(await readQrFromFile(f));
        }}
      />
      {scanning && (
        <QrScanner
          title="Scan the code"
          onClose={() => setScanning(false)}
          onResult={(text) => {
            setScanning(false);
            found(text);
          }}
        />
      )}
    </div>
  );
}
