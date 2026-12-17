<?php

namespace Database\Seeders;

use App\Models\LegalDocument;
use Illuminate\Database\Seeder;

class LegalDocumentSeeder extends Seeder
{
    public function run(): void
    {
        $documents = [
            LegalDocument::SLUG_PRIVACY => [
                'title_en' => 'Privacy Charter & Data Protection',
                'title_km' => 'គោលការណ៍ឯកជនភាព និងការការពារទិន្នន័យ',
                'summary_en' => 'How Solara collects, uses, and protects guest information across our website, bookings, and stay experience.',
                'summary_km' => 'របៀបដែល Solara ប្រមូល ប្រើប្រាស់ និងការពារព័ត៌មានភ្ញៀវ។',
                'content_en' => $this->privacyEn(),
                'content_km' => $this->privacyKm(),
            ],
            LegalDocument::SLUG_TERMS => [
                'title_en' => 'Terms & Conditions',
                'title_km' => 'លក្ខខណ្ឌប្រើប្រាស់',
                'summary_en' => 'These terms govern your stay, bookings, and use of Solara Resort & Spa sanctuaries across Cambodia.',
                'summary_km' => 'លក្ខខណ្ឌគ្រប់គ្រងការស្នាក់នៅ ការកក់ និងការប្រើប្រាស់រមណីយដ្ឋាន Solara។',
                'content_en' => $this->termsEn(),
                'content_km' => $this->termsKm(),
            ],
            LegalDocument::SLUG_CANCELLATION => [
                'title_en' => 'Cancellation & Refund Policy',
                'title_km' => 'គោលការណ៍លុបចោល និងសងប្រាក់',
                'summary_en' => 'Transparent deadlines for changing or cancelling a Solara stay.',
                'summary_km' => 'ពេលវេលាច្បាស់លាស់សម្រាប់ការផ្លាស់ប្តូរ ឬលុបចោលការស្នាក់នៅ។',
                'content_en' => $this->cancellationEn(),
                'content_km' => $this->cancellationKm(),
            ],
        ];

        foreach ($documents as $slug => $fields) {
            LegalDocument::updateOrCreate(
                ['slug' => $slug],
                array_merge($fields, ['is_published' => true])
            );
        }
    }

    protected function privacyEn(): string
    {
        return <<<'MD'
## 1. Information we collect

We may collect your name, email, phone number, reservation details, payment metadata (we do not store full card numbers), special requests, and messages you send through contact or concierge channels.

## 2. How we use information

- To manage bookings, check-in, folios, and guest communications
- To process payments and prevent fraud or abuse
- To improve our website, AI concierge answers, and hospitality services
- To meet legal, accounting, and audit obligations

## 3. Cookies & identification

We use cookies and local storage for sign-in sessions, language preference, and booking flow state. You can control cookies in your browser; some features may not work if essential storage is blocked. **We do not sell personal data.**

Public booking lookup requires both your booking reference and a matching email or phone, to reduce unauthorized access to reservation status.

## 4. Sharing

We may share data with payment processors (for example Bakong / Stripe) and operational systems required to run the resort. Service providers are bound to process data only for contracted purposes.

## 5. Retention & security

We retain booking and financial records for the periods required by law and internal audit. We apply reasonable technical and organisational safeguards; no system is perfectly secure.

## 6. Your choices

You may request access to or correction of your contact details via your guest account or our concierge team. Marketing opt-outs are honoured where applicable.

## 7. Contact

Privacy questions: **concierge@solararesorts.com**
MD;
    }

    protected function privacyKm(): string
    {
        return <<<'MD'
## ១. ទិន្នន័យដែលយើងប្រមូល

យើងអាចប្រមូលឈ្មោះ អ៊ីមែល លេខទូរស័ព្ទ ព័ត៌មានកក់ ការបង់ប្រាក់ (មិនរក្សាលេខកាតពេញ) និងសារស្នើសុំពិសេស។

## ២. របៀបប្រើប្រាស់

- គ្រប់គ្រងការកក់ check-in និង folio
- ផ្ទៀងផ្ទាត់ការបង់ប្រាក់ និងការពារការក្លែងបន្លំ
- កែលម្អសេវាកម្ម និងបទពិសោធន៍គេហទំព័រ
- បំពេញកាតព្វកិច្ចច្បាប់

## ៣. Cookies និងការកំណត់អត្តសញ្ញាណ

យើងប្រើ cookies / local storage សម្រាប់ការចូលប្រព័ន្ធ ភាសា និងការរក្សាស្ថានភាពកក់។ យើងមិនលក់ទិន្នន័យផ្ទាល់ខ្លួនទេ។

## ៧. ទំនាក់ទំនង

សំណួរភាពឯកជន៖ **concierge@solararesorts.com**
MD;
    }

    protected function termsEn(): string
    {
        return <<<'MD'
## 1. Acceptance

By creating a reservation or using the Solara guest website, you agree to these Terms & Conditions. If you do not agree, please do not complete a booking.

## 2. Reservations & rates

Room rates are confirmed at the time of booking and may include applicable taxes and service charges. Quoted rates are not guaranteed until the reservation is confirmed or paid according to the selected payment channel.

## 3. Check-in & check-out

Standard check-in is from **14:00** and check-out by **12:00** (noon), unless otherwise stated for your branch.

## 4. Payment

Online settlement (KHQR / card) or pay-at-resort follows the channel selected at booking.

## 6. Cancellation & refunds

See our Cancellation & Refund Policy for deadlines and fees. Same-day cancellations and no-shows may be non-refundable.

## 7. Contact

**concierge@solararesorts.com** · **+855 (0) 23 999 123**
MD;
    }

    protected function termsKm(): string
    {
        return <<<'MD'
## ១. ការទទួលយក

ដោយបង្កើតការកក់ ឬប្រើប្រាស់គេហទំព័រ Solara អ្នកទទួលយកលក្ខខណ្ឌទាំងនេះ។

## ២. ការកក់ និងអត្រា

អត្រាបន្ទប់ត្រូវបានបញ្ជាក់នៅពេលកក់ និងអាចរួមបញ្ចូលពន្ធ និងថ្លៃសេវា។

## ៣. ពេលវេលាចូល–ចេញ

Check-in ស្តង់ដារ៖ **១៤:០០**។ Check-out៖ **១២:០០**។
MD;
    }

    protected function cancellationEn(): string
    {
        return <<<'MD'
## At a glance

### Free cancellation

Cancel at least **7 days** before your check-in date for a full refund of prepaid room charges (after finance processing), unless your rate was marked non-refundable at purchase.

### Within 48 hours of arrival

Cancellations inside 48 hours of check-in may incur a **one-night charge** (or the rate-plan equivalent).

### Same-day & no-show

Same-day cancellations and no-shows are typically non-refundable.

## Refunds

Card refunds follow your bank's timeline (often 5–14 business days). Bakong / KHQR refunds may require manual finance processing.

## Contact

**concierge@solararesorts.com** · **+855 (0) 23 999 123**
MD;
    }

    protected function cancellationKm(): string
    {
        return <<<'MD'
## ទិដ្ឋភាពទូទៅ

### លុបចោលដោយឥតគិតថ្លៃ

លុបចោលយ៉ាងហោចណាស់ **៧ ថ្ងៃ**មុនថ្ងៃ check-in → refund ពេញ (បើបានបង់)។

### ក្នុងរយៈពេល ៤៨ ម៉ោងមុន check-in

អាចត្រូវគិតថ្លៃ **១ យប់**។

### ថ្ងៃតែមួយ / No-show

ជាទូទៅមិនទទួលបាន refund។
MD;
    }
}