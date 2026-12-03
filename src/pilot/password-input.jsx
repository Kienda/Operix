import React, { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { t } from './i18n.js';

/** Visibility is local to this field and never changes its value or validation. */
export default function PasswordInput({ id, disabled, ...props }) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  const label = t(visible ? 'auth.hidePassword' : 'auth.showPassword');
  return (
    <div className="px-password">
      <input autoComplete="current-password" {...props} id={inputId}
        disabled={disabled} type={visible ? 'text' : 'password'} />
      <button type="button" className="px-password-toggle" disabled={disabled}
        aria-label={label} title={label} aria-controls={inputId}
        onClick={() => setVisible((value) => !value)}>
        <Icon aria-hidden="true" />
      </button>
    </div>
  );
}
