import React from 'react';
import { LegalSection } from './LegalPageShell.jsx';
import { SITE_CONTACT } from '../../constants/siteContact.js';

export function PrivacyPolicyStaticBody({ km }) {
  return (
    <>
      <LegalSection title={km ? '១. ទិន្នន័យដែលយើងប្រមូល' : '1. Information we collect'}>
        <p>
          {km
            ? 'យើងអាចប្រមូលឈ្មោះ អ៊ីមែល លេខទូរស័ព្ទ ព័ត៌មានកក់ ការបង់ប្រាក់ (មិនរក្សាលេខកាតពេញ) និងសារស្នើសុំពិសេស។'
            : 'We may collect your name, email, phone number, reservation details, payment metadata (we do not store full card numbers), special requests, and messages you send through contact or concierge channels.'}
        </p>
      </LegalSection>
      <LegalSection title={km ? '២. របៀបប្រើប្រាស់' : '2. How we use information'}>
        <ul className="list-disc pl-5 space-y-2">
          <li>{km ? 'គ្រប់គ្រងការកក់ check-in និង folio' : 'To manage bookings, check-in, folios, and guest communications'}</li>
          <li>{km ? 'ផ្ទៀងផ្ទាត់ការបង់ប្រាក់ និងការពារការក្លែងបន្លំ' : 'To process payments and prevent fraud or abuse'}</li>
          <li>{km ? 'កែលម្អសេវាកម្ម និងបទពិសោធន៍គេហទំព័រ' : 'To improve our website, AI concierge answers, and hospitality services'}</li>
          <li>{km ? 'បំពេញកាតព្វកិច្ចច្បាប់' : 'To meet legal, accounting, and audit obligations'}</li>
        </ul>
      </LegalSection>
      <LegalSection title={km ? '៧. ទំនាក់ទំនង' : '7. Contact'}>
        <p>
          {km ? 'សំណួរភាពឯកជន៖ ' : 'Privacy questions: '}
          <a className="text-gold hover:underline" href={SITE_CONTACT.emailHref}>
            {SITE_CONTACT.email}
          </a>
        </p>
      </LegalSection>
    </>
  );
}

export function TermsStaticBody({ km }) {
  return (
    <>
      <LegalSection title={km ? '១. ការទទួលយក' : '1. Acceptance'}>
        <p>
          {km
            ? 'ដោយបង្កើតការកក់ ឬប្រើប្រាស់គេហទំព័រ Solara អ្នកទទួលយកលក្ខខណ្ឌទាំងនេះ។'
            : 'By creating a reservation or using the Solara guest website, you agree to these Terms & Conditions.'}
        </p>
      </LegalSection>
      <LegalSection title={km ? '៧. ទំនាក់ទំនង' : '7. Contact'}>
        <p>
          <a className="text-gold hover:underline" href={SITE_CONTACT.emailHref}>
            {SITE_CONTACT.email}
          </a>
        </p>
      </LegalSection>
    </>
  );
}

export function CancellationStaticBody({ km, tiers }) {
  return (
    <>
      <LegalSection title={km ? 'ទិដ្ឋភាពទូទៅ' : 'At a glance'}>
        <div className="space-y-4">
          {tiers.map((tier) => (
            <div key={tier.title} className="border-l-2 border-gold/50 pl-4 space-y-1">
              <h3 className="font-serif text-base text-text font-semibold">{tier.title}</h3>
              <p>{tier.detail}</p>
            </div>
          ))}
        </div>
      </LegalSection>
    </>
  );
}