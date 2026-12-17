import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '../ui/Button.jsx';
import { fetchBranchRestaurantTables, submitGuestTableReservation } from '../../services/api/diningApi.js';
import { getApiErrorMessage, getValidationFieldErrors } from '../../services/api/errors.js';
import { useApp } from '../../context/AppContext.jsx';

function todayIsoDate() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function normalizeTimeValue(value) {
  if (!value) return '';
  const parts = String(value).split(':');
  if (parts.length >= 2) return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`;
  return value;
}

const API_FIELD_TO_FORM = {
  reservation_date: 'date',
  reservation_time: 'time',
  guest_count: 'guests',
  guest_name: 'name',
  guest_email: 'email',
  guest_phone: 'phone',
  note: 'note',
};

export function ReservationCTA({ t, addToast, activeBranchId, activeBranchName }) {
  const { user } = useApp();
  const [date, setDate] = useState(todayIsoDate);
  const [time, setTime] = useState('19:30');
  const [guests, setGuests] = useState(2);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [tables, setTables] = useState([]);
  const [tablesLoading, setTablesLoading] = useState(false);
  const [selectedTableId, setSelectedTableId] = useState('');

  useEffect(() => {
    if (!activeBranchId) {
      setTables([]);
      setSelectedTableId('');
      return;
    }
    let cancelled = false;
    setTablesLoading(true);
    fetchBranchRestaurantTables(activeBranchId)
      .then((rows) => {
        if (cancelled) return;
        setTables(rows);
        setSelectedTableId('');
      })
      .catch(() => {
        if (!cancelled) setTables([]);
      })
      .finally(() => {
        if (!cancelled) setTablesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeBranchId]);

  const maxTableCapacity = useMemo(() => {
    if (!tables.length) return 20;
    return Math.max(...tables.map((tbl) => Number(tbl.capacity ?? tbl.seats ?? 0)));
  }, [tables]);

  useEffect(() => {
    if (user?.name && !name) setName(user.name);
    if (user?.email && !email) setEmail(user.email);
    if (user?.phone && !phone) setPhone(user.phone);
  }, [user, name, email, phone]);

  const handleSubmit = useCallback(
    async (e) => {
      e.preventDefault();
      setSubmitError('');
      setFieldErrors({});
      if (!activeBranchId) {
        setSubmitError(
          t('dining.reservationBranchRequired', 'Please select a resort location above before booking a table.')
        );
        return;
      }

      setIsSubmitting(true);

      try {
        await submitGuestTableReservation({
          branch_id: Number(activeBranchId),
          reservation_date: date,
          reservation_time: normalizeTimeValue(time),
          guest_count: Number(guests),
          guest_name: name.trim(),
          guest_email: email.trim(),
          guest_phone: phone.trim(),
          note: note.trim() || undefined,
          restaurant_table_id: selectedTableId ? Number(selectedTableId) : undefined,
        });
        setSubmitted(true);
        addToast?.(
          t('dining.reservationSubmitSuccess', 'Your table request was submitted. Our team will confirm shortly.'),
          'success'
        );
      } catch (err) {
        const validation = getValidationFieldErrors(err);
        if (validation && Object.keys(validation).length > 0) {
          const mapped = {};
          Object.entries(validation).forEach(([apiKey, message]) => {
            const formKey = API_FIELD_TO_FORM[apiKey] || apiKey;
            mapped[formKey] = message;
          });
          setFieldErrors(mapped);
        }
        setSubmitError(
          getApiErrorMessage(
            err,
            t('dining.reservationSubmitFailed', 'We could not submit your request. Please check your details and try again.')
          )
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [activeBranchId, addToast, date, email, guests, name, note, phone, selectedTableId, t, time]
  );

  const fieldClass =
    'w-full bg-bg border text-text rounded-[var(--radius-input)] p-2 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/40 focus:border-gold';
  const fieldErrorClass = 'border-error';
  const fieldOkClass = 'border-border';

  return (
    <section id="table-reservation" className="py-16 sm:py-20 bg-primary text-white scroll-mt-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16 items-start">
          <div className="space-y-4">
            <h2 className="text-3xl sm:text-4xl font-serif font-bold leading-tight">
              {t('dining.reservationCtaTitle', 'Save a table for your evening')}
            </h2>
            <p className="text-sm text-white/85 font-light leading-relaxed max-w-md">
              {t(
                'dining.reservationCtaDesc',
                'Choose your date, time, and party size. Our team will confirm availability by email or phone—no payment required until confirmation.'
              )}
            </p>
            {activeBranchName && (
              <p className="text-xs text-white/70 font-medium">
                {t('dining.reservationAtBranch', 'Reserving at')}: {activeBranchName}
              </p>
            )}
          </div>

          <div className="bg-white text-text rounded-[var(--radius-card)] p-6 sm:p-8 shadow-xl">
            {submitted ? (
              <div className="text-center space-y-3 py-4">
                <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" aria-hidden />
                <h3 className="text-xl font-serif font-bold text-text">
                  {t('dining.reservationSuccessTitle', 'Request received')}
                </h3>
                <p className="text-sm text-muted font-light">
                  {t(
                    'dining.reservationSuccessDesc',
                    'Thank you. A member of our dining team will contact you to confirm your reservation.'
                  )}
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {submitError && (
                  <p className="text-xs text-error bg-error/10 border border-error/20 rounded-[var(--radius-input)] p-2.5" role="alert">
                    {submitError}
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs text-muted font-medium block">{t('common.date', 'Date')}</label>
                    <input
                      type="date"
                      value={date}
                      min={todayIsoDate()}
                      onChange={(e) => {
                        setDate(e.target.value);
                        setFieldErrors((prev) => ({ ...prev, date: undefined }));
                      }}
                      required
                      aria-invalid={fieldErrors.date ? 'true' : 'false'}
                      className={`${fieldClass} ${fieldErrors.date ? fieldErrorClass : fieldOkClass}`}
                    />
                    {fieldErrors.date && (
                      <p className="text-[11px] text-error" role="alert">
                        {fieldErrors.date}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-muted font-medium block">{t('common.time', 'Time')}</label>
                    <input
                      type="time"
                      value={time}
                      onChange={(e) => {
                        setTime(e.target.value);
                        setFieldErrors((prev) => ({ ...prev, time: undefined }));
                      }}
                      required
                      aria-invalid={fieldErrors.time ? 'true' : 'false'}
                      className={`${fieldClass} ${fieldErrors.time ? fieldErrorClass : fieldOkClass}`}
                    />
                    {fieldErrors.time && (
                      <p className="text-[11px] text-error" role="alert">
                        {fieldErrors.time}
                      </p>
                    )}
                  </div>
                </div>
                {tables.length > 0 && (
                  <div className="space-y-1">
                    <label className="text-xs text-muted font-medium block">
                      {t('dining.preferredTable', 'Preferred table (optional)')}
                    </label>
                    <select
                      value={selectedTableId}
                      onChange={(e) => setSelectedTableId(e.target.value)}
                      className={`${fieldClass} cursor-pointer ${fieldOkClass}`}
                      disabled={tablesLoading}
                    >
                      <option value="">{t('dining.anyAvailableTable', 'Any available table')}</option>
                      {tables.map((tbl) => (
                        <option key={tbl.id} value={tbl.id}>
                          {tbl.table_number || tbl.name || `Table ${tbl.id}`}
                          {tbl.capacity ? ` · ${tbl.capacity} ${t('search.guests', 'Guests')}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="space-y-1">
                  <label className="text-xs text-muted font-medium block">{t('search.guests', 'Guests')}</label>
                  <select
                    value={guests}
                    onChange={(e) => {
                      setGuests(Number(e.target.value));
                      setFieldErrors((prev) => ({ ...prev, guests: undefined }));
                    }}
                    className={`${fieldClass} cursor-pointer ${fieldErrors.guests ? fieldErrorClass : fieldOkClass}`}
                  >
                    {[1, 2, 3, 4, 5, 6, 8, 10, 12]
                      .filter((n) => n <= Math.max(maxTableCapacity, 10))
                      .map((n) => (
                      <option key={n} value={n}>
                        {n} {n === 1 ? t('search.guest', 'Guest') : t('search.guests', 'Guests')}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.guests && (
                    <p className="text-[11px] text-error" role="alert">
                      {fieldErrors.guests}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted font-medium block">{t('activities.guestName', 'Guest Name')}</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setFieldErrors((prev) => ({ ...prev, name: undefined }));
                    }}
                    required
                    autoComplete="name"
                    aria-invalid={fieldErrors.name ? 'true' : 'false'}
                    className={`${fieldClass} ${fieldErrors.name ? fieldErrorClass : fieldOkClass}`}
                  />
                  {fieldErrors.name && (
                    <p className="text-[11px] text-error" role="alert">
                      {fieldErrors.name}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted font-medium block">{t('activities.guestEmail', 'Guest Email')}</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setFieldErrors((prev) => ({ ...prev, email: undefined }));
                    }}
                    required
                    autoComplete="email"
                    aria-invalid={fieldErrors.email ? 'true' : 'false'}
                    className={`${fieldClass} ${fieldErrors.email ? fieldErrorClass : fieldOkClass}`}
                  />
                  {fieldErrors.email && (
                    <p className="text-[11px] text-error" role="alert">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted font-medium block">{t('activities.guestPhone', 'Guest Phone')}</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                    }}
                    required
                    autoComplete="tel"
                    aria-invalid={fieldErrors.phone ? 'true' : 'false'}
                    className={`${fieldClass} ${fieldErrors.phone ? fieldErrorClass : fieldOkClass}`}
                  />
                  {fieldErrors.phone && (
                    <p className="text-[11px] text-error" role="alert">
                      {fieldErrors.phone}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted font-medium block">{t('contact.message', 'Your Message or Special Inquiries')}</label>
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    rows={2}
                    className={`${fieldClass} resize-none`}
                    placeholder={t('dining.reservationNotePlaceholder', 'Window seat, dietary needs, celebration…')}
                  />
                </div>
                <Button type="submit" variant="primary" size="md" className="w-full" disabled={isSubmitting}>
                  {isSubmitting
                    ? t('dining.reservationSubmitting', 'Submitting…')
                    : t('dining.reservationSubmitButton', 'Request table')}
                </Button>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
