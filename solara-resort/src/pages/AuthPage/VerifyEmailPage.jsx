import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Mail } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { resendRegistrationOtp, verifyRegistrationOtp } from '../../services/api/authApi.js';
import { getApiErrorMessage } from '../../services/api/errors.js';
import { AuthPortalLayout } from '../../components/auth/AuthPortalLayout.jsx';

const OTP_LENGTH = 6;
const RESEND_COOLDOWN = 60;

export function VerifyEmailPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t, addToast } = useApp();

  const email = location.state?.email ?? '';
  const justRegistered = Boolean(location.state?.justRegistered);
  const unverified = Boolean(location.state?.unverified);

  const [digits, setDigits] = useState(() => Array(OTP_LENGTH).fill(''));
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(() =>
    justRegistered ? RESEND_COOLDOWN : 0
  );
  const inputRefs = useRef([]);

  useEffect(() => {
    if (!email) navigate('/register', { replace: true });
  }, [email, navigate]);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const tmr = setInterval(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearInterval(tmr);
  }, [resendCooldown]);

  const handleDigitChange = (index, value) => {
    if (value.length > 1) {
      const pasted = value.replace(/\D/g, '').slice(0, OTP_LENGTH);
      const next = [...digits];
      for (let i = 0; i < OTP_LENGTH; i += 1) next[i] = pasted[i] ?? '';
      setDigits(next);
      const focusIdx = Math.min(pasted.length, OTP_LENGTH - 1);
      inputRefs.current[focusIdx]?.focus();
      setError('');
      return;
    }
    if (!/^\d?$/.test(value)) return;
    const next = [...digits];
    next[index] = value;
    setDigits(next);
    setError('');
    if (value && index < OTP_LENGTH - 1) inputRefs.current[index + 1]?.focus();
  };

  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleVerify = async () => {
    const otp = digits.join('');
    if (otp.length < OTP_LENGTH) {
      setError(t('auth.otpIncomplete', 'Please enter the complete 6-digit code.'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await verifyRegistrationOtp({ email, otp });
      if (res?.verified) {
        addToast(
          t(
            'toast.emailVerified',
            'Email verified successfully! You may now sign in.'
          ),
          'success'
        );
        navigate('/login', {
          replace: true,
          state: { email, verified: true },
        });
        return;
      }
      setError(res?.message || t('auth.otpInvalid', 'Invalid verification code.'));
    } catch (err) {
      setError(getApiErrorMessage(err, t('auth.otpInvalid', 'Invalid verification code.')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0) return;
    setResending(true);
    setError('');
    setSuccessMsg('');
    try {
      await resendRegistrationOtp(email);
      setDigits(Array(OTP_LENGTH).fill(''));
      setResendCooldown(RESEND_COOLDOWN);
      setSuccessMsg(
        t('auth.resendSuccess', 'A new verification code has been sent to your email.')
      );
      inputRefs.current[0]?.focus();
    } catch (err) {
      setError(getApiErrorMessage(err, t('auth.resendFailed', 'Failed to resend code.')));
    } finally {
      setResending(false);
    }
  };

  if (!email) return null;

  const otpBorderClass = (d) => {
    if (error) return 'border-error';
    if (d) return 'border-gold/60';
    return 'border-border';
  };

  return (
    <AuthPortalLayout>
      <div className="w-full max-w-md bg-surface/95 backdrop-blur-sm border border-border p-8 sm:p-10 rounded-[var(--radius-modal)] shadow-2xl text-center space-y-6">
        <div className="flex justify-center">
          <div className="w-12 h-12 rounded-xl bg-gold/15 border border-gold/40 flex items-center justify-center text-gold">
            <Mail className="w-6 h-6" />
          </div>
        </div>

        <div>
          <h2 className="text-2xl font-serif font-bold text-text tracking-tight">
            {t('auth.verifyEmailTitle', 'Verify Your Email')}
          </h2>
          <p className="text-xs text-muted mt-2 leading-relaxed">
            {t(
              'auth.verifyRegistrationLead',
              'We have sent a 6-digit activation code to'
            )}{' '}
            <span className="font-medium text-text">{email}</span>
            {'. '}
            {t(
              'auth.verifyRegistrationTail',
              'Please enter it below to activate your account.'
            )}
          </p>
        </div>

        {unverified && !error && (
          <div className="p-3 rounded-[var(--radius-button)] bg-gold/10 border border-gold/30 text-xs text-text text-left">
            {t(
              'auth.verifyBeforeSignIn',
              'Please verify your email before signing in.'
            )}
          </div>
        )}

        {error && (
          <div className="p-3 rounded-[var(--radius-button)] bg-error/10 border border-error/30 text-xs text-error text-left">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-[var(--radius-button)] bg-success/10 border border-success/30 text-xs text-success text-left">
            {successMsg}
          </div>
        )}

        <div className="flex justify-center gap-2">
          {digits.map((d, i) => (
            <input
              key={i}
              ref={(el) => {
                inputRefs.current[i] = el;
              }}
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={d}
              onChange={(e) => handleDigitChange(i, e.target.value)}
              onKeyDown={(e) => handleKeyDown(i, e)}
              onFocus={(e) => e.target.select()}
              aria-invalid={Boolean(error)}
              className={`w-10 h-12 sm:w-11 text-center text-lg font-bold border-2 rounded-[var(--radius-button)] bg-bg text-text focus:outline-none focus:border-gold transition-colors ${otpBorderClass(
                d
              )}`}
            />
          ))}
        </div>

        <Button
          type="button"
          variant="gold"
          size="md"
          className="w-full shadow-md"
          disabled={submitting}
          onClick={handleVerify}
        >
          {submitting
            ? t('auth.verifyingCode', 'Verifying…')
            : t('auth.verifyActivateButton', 'Verify & Activate Account')}
        </Button>

        <div className="text-xs">
          {resendCooldown > 0 ? (
            <span className="text-muted">
              {t('auth.resendIn', 'Resend available in')} {resendCooldown}s
            </span>
          ) : (
            <button
              type="button"
              disabled={resending}
              onClick={handleResend}
              className="text-gold font-medium hover:underline disabled:opacity-50 bg-transparent border-0 cursor-pointer"
            >
              {resending ? t('auth.resendingCode', 'Sending…') : t('auth.resendCode', 'Resend Code')}
            </button>
          )}
        </div>

        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-gold transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {t('auth.backToLogin', 'Back to Sign In')}
        </Link>
      </div>
    </AuthPortalLayout>
  );
}