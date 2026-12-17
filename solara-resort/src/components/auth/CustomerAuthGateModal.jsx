import React from 'react';
import { useNavigate } from 'react-router-dom';
import { LogIn, UserPlus } from 'lucide-react';
import { Modal } from '../ui/Modal.jsx';
import { Button } from '../ui/Button.jsx';
import { ROUTES } from '../../config/routes.js';

export function buildCustomerAuthReturnPath(fallback = ROUTES.home) {
  if (typeof window === 'undefined') return fallback;
  const { pathname, search, hash } = window.location;
  const current = `${pathname}${search}${hash}`;
  return current || fallback;
}

export function CustomerAuthGateModal({
  isOpen,
  onClose,
  t,
  returnPath,
  titleKey = 'auth.gateTitle',
  descKey = 'auth.gateDesc',
  titleFallback = 'Sign in to continue',
  descFallback = 'Sign in or create a resident account to continue securely.',
}) {
  const navigate = useNavigate();
  const nextPath = returnPath || buildCustomerAuthReturnPath();

  const goLogin = () => {
    const next = encodeURIComponent(nextPath);
    onClose?.();
    navigate(`${ROUTES.login}?next=${next}`);
  };

  const goRegister = () => {
    const next = encodeURIComponent(nextPath);
    onClose?.();
    navigate(`${ROUTES.register}?next=${next}`);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t(titleKey, titleFallback)}
      maxWidth="md"
    >
      <div className="space-y-5 min-w-0 overflow-hidden">
        <p className="text-sm text-muted leading-relaxed font-light">
          {t(descKey, descFallback)}
        </p>
        <div className="flex flex-col gap-3 w-full min-w-0">
          <Button
            variant="gold"
            size="md"
            type="button"
            className="w-full max-w-full min-w-0 h-auto min-h-[42px] px-4 py-2.5 [&_span]:whitespace-normal [&_span]:text-center"
            leftIcon={<LogIn className="w-4 h-4 shrink-0" aria-hidden />}
            onClick={goLogin}
          >
            {t('auth.signInButton', 'Sign In to Account')}
          </Button>
          <Button
            variant="outline"
            size="md"
            type="button"
            className="w-full max-w-full min-w-0 h-auto min-h-[42px] px-4 py-2.5 [&_span]:whitespace-normal [&_span]:text-center"
            leftIcon={<UserPlus className="w-4 h-4 shrink-0" aria-hidden />}
            onClick={goRegister}
          >
            {t('auth.registerButton', 'Create Resident Account')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
