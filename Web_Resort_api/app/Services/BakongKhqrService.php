<?php

namespace App\Services;

use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use KHQR\BakongKHQR;
use KHQR\Exceptions\KHQRException;
use KHQR\Helpers\EMV;
use KHQR\Helpers\KHQRData;
use KHQR\Models\IndividualInfo;

/**
 * Bakong KHQR generation and verification (ported from Payment_process/bakong-ecom).
 */
class BakongKhqrService
{
    /**
     * @return array{qr: string, md5: string}
     */
    public function generate(float $amount): array
    {
        $amount = round($amount, 2);
        if ($amount <= 0) {
            throw ValidationException::withMessages(['amount' => ['Payment amount must be greater than zero.']]);
        }

        // Fallback defaults so a missing/blank .env value never crashes QR generation.
        $accountId = trim((string) config('services.bakong.account_id')) ?: 'sokhey_van@bkrt';

        try {
            // Referencing EMV constants triggers class autoloading, so keep it inside the try block:
            // a broken/missing KHQR package must surface as a clean JSON error, not a raw 500.
            $merchantName = $this->truncateUtf8(
                trim((string) config('services.bakong.merchant_name')) ?: 'Solara Resort',
                EMV::INVALID_LENGTH_MERCHANT_NAME
            );
            $merchantCity = $this->truncateUtf8(
                trim((string) config('services.bakong.merchant_city')) ?: 'Phnom Penh',
                EMV::INVALID_LENGTH_MERCHANT_CITY
            );

            $response = BakongKHQR::generateIndividual(new IndividualInfo(
                bakongAccountID: $accountId,
                merchantName: $merchantName,
                merchantCity: $merchantCity,
                currency: $this->currencyCode(),
                amount: $amount,
            ));
        } catch (KHQRException|\Throwable $e) {
            Log::error('KHQR generation failed', ['error' => $e->getMessage()]);
            throw ValidationException::withMessages(['payment' => ['Could not generate the payment QR. Please try again.']]);
        }

        $qr = $response->data['qr'] ?? null;
        $md5 = $response->data['md5'] ?? null;

        if (($response->status['code'] ?? 1) !== 0 || ! is_string($qr) || $qr === '' || ! is_string($md5)) {
            Log::error('KHQR response invalid', ['status' => $response->status ?? null]);
            throw ValidationException::withMessages(['payment' => ['The payment QR returned by Bakong was invalid.']]);
        }

        try {
            $crc = BakongKHQR::verify($qr);
        } catch (\Throwable $e) {
            Log::error('KHQR CRC verification threw', ['error' => $e->getMessage()]);
            throw ValidationException::withMessages(['payment' => ['The payment QR failed format checks. Check Bakong merchant settings.']]);
        }
        if (! $crc->isValid) {
            Log::error('KHQR CRC validation failed', ['md5' => $md5]);
            throw ValidationException::withMessages(['payment' => ['The payment QR failed format checks. Check Bakong merchant settings.']]);
        }

        return ['qr' => $qr, 'md5' => strtolower($md5)];
    }

    /**
     * @return array{state: string, message: string, data?: array}
     */
    public function checkByMd5(string $md5): array
    {
        $md5 = strtolower($md5);

        try {
            $result = (new BakongKHQR((string) config('services.bakong.token')))
                ->checkTransactionByMD5($md5, (bool) config('services.bakong.use_sandbox'));
        } catch (KHQRException|\Throwable $e) {
            Log::warning('Bakong verification call failed', ['md5' => $md5, 'error' => $e->getMessage()]);

            return ['state' => 'api_error', 'message' => 'Could not reach Bakong. Please try again shortly.'];
        }

        $code = $result['responseCode'] ?? null;
        $data = $result['data'] ?? null;

        if ($code !== 0 || ! is_array($data)) {
            return ['state' => 'pending', 'message' => 'Waiting for payment.'];
        }

        return ['state' => 'paid', 'message' => 'Payment confirmed.', 'data' => $data];
    }

    public function transactionMatches(float $expectedAmount, string $expectedCurrency, array $data): bool
    {
        if (! isset($data['amount'], $data['currency']) || ! is_numeric($data['amount'])) {
            return false;
        }

        if (strtoupper((string) $data['currency']) !== strtoupper($expectedCurrency)) {
            return false;
        }

        $paid = (int) round(((float) $data['amount']) * 100);
        $expected = (int) round($expectedAmount * 100);

        return $paid === $expected;
    }

    protected function currencyName(): string
    {
        return strtoupper((string) config('services.bakong.currency', 'USD')) === 'KHR' ? 'KHR' : 'USD';
    }

    protected function currencyCode(): int
    {
        return $this->currencyName() === 'KHR'
            ? KHQRData::CURRENCY_KHR
            : KHQRData::CURRENCY_USD;
    }

    protected function truncateUtf8(string $value, int $maxChars): string
    {
        if ($value === '') {
            return $value;
        }

        return mb_strlen($value, 'UTF-8') > $maxChars
            ? mb_substr($value, 0, $maxChars, 'UTF-8')
            : $value;
    }
}
