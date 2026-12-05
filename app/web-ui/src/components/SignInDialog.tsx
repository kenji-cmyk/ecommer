import { useEffect, useRef } from 'react';
import { SignInForm } from './SignInForm';

export function SignInDialog({ onCancel }: { onCancel: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    element.querySelector<HTMLInputElement>('input')?.focus();
    return () => element.close();
  }, []);
  return (
    <dialog ref={dialog} id="sign-in-dialog" className="auth-card auth-dialog"
      aria-labelledby="sign-in-dialog-title" aria-describedby="sign-in-dialog-description"
      onCancel={event => { event.preventDefault(); onCancel(); }}>
      <button type="button" className="auth-dialog-close" aria-label="Close sign-in dialog" onClick={onCancel}>×</button>
      <p className="auth-kicker">YOUR STYLING BAG</p>
      <h1 id="sign-in-dialog-title">Sign in</h1>
      <p id="sign-in-dialog-description" className="auth-description">Sign in to add your favorite pieces to your styling bag.</p>
      <SignInForm idPrefix="dialog-" />
      <button type="button" className="auth-dialog-cancel" onClick={onCancel}>Continue browsing</button>
    </dialog>
  );
}
