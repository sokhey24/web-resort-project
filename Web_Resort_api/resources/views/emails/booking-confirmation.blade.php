<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Booking confirmation</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f6f3ee;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f6f3ee;">
    <tr>
        <td align="center" style="padding: 24px 12px;">
            <table role="presentation" width="600" cellpadding="0" cellspacing="0"
                   style="max-width: 600px; width: 100%; background-color: #ffffff; border-radius: 8px; font-family: Arial, Helvetica, sans-serif; line-height: 1.5; color: #222222;">
                <tr>
                    <td style="padding: 28px 32px 8px 32px;">
                        <p style="margin: 0 0 12px 0;">Hello {{ $booking->user?->name ?? 'Guest' }},</p>
                        <p style="margin: 0 0 16px 0;">Thank you for your reservation at {{ $booking->resort?->name ?? 'Solara Resort' }}.</p>
                        <p style="margin: 0 0 4px 0;"><strong>Reference:</strong> {{ $booking->booking_code }}</p>
                        <p style="margin: 0 0 4px 0;"><strong>Check-in:</strong> {{ $booking->check_in?->format('M j, Y') }}</p>
                        <p style="margin: 0 0 4px 0;"><strong>Check-out:</strong> {{ $booking->check_out?->format('M j, Y') }}</p>
                        <p style="margin: 0 0 16px 0;"><strong>Status:</strong> {{ ucfirst(str_replace('_', ' ', $booking->status)) }}</p>
                    </td>
                </tr>

                @if(!empty($promoData))
                    @php
                        $isFestival = !empty($promoData['is_festival']);
                        $accent = $isFestival ? '#c2410c' : '#b8923a';
                        $cardBg = $isFestival ? '#fff7ed' : '#faf6ec';
                        $headColor = $isFestival ? '#9a3412' : '#1f2a44';
                    @endphp
                    <tr>
                        <td style="padding: 8px 32px 20px 32px;">
                            <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
                                   style="background-color: {{ $cardBg }}; border: 1px solid {{ $accent }}; border-radius: 10px;">
                                <tr>
                                    <td align="center" style="padding: 24px 20px;">
                                        @if($isFestival)
                                            <p style="margin: 0 0 6px 0; font-size: 12px; letter-spacing: 2px; text-transform: uppercase; color: {{ $accent }};">
                                                🎉 {{ $promoData['campaign_name'] }}
                                            </p>
                                        @endif
                                        <p style="margin: 0 0 10px 0; font-size: 20px; font-weight: bold; color: {{ $headColor }};">
                                            🎁 Thank you for choosing Solara Resort!
                                        </p>
                                        <p style="margin: 0 0 14px 0; font-size: 14px; color: #444444;">
                                            Here is your exclusive code for your next stay or dining:
                                        </p>
                                        <p style="margin: 0 0 14px 0;">
                                            <span style="display: inline-block; padding: 10px 22px; border: 2px dashed {{ $accent }}; background-color: #ffffff; border-radius: 6px; font-family: 'Courier New', monospace; font-size: 22px; font-weight: bold; letter-spacing: 3px; color: {{ $headColor }};">{{ $promoData['code'] }}</span>
                                        </p>
                                        <p style="margin: 0 0 20px 0; font-size: 14px; color: #444444;">
                                            Enjoy {{ $promoData['discount_label'] }}.
                                            @if(!empty($promoData['expires_at']))
                                                Valid until {{ $promoData['expires_at'] }}.
                                            @endif
                                        </p>
                                        <a href="{{ $promoData['cta_url'] }}"
                                           style="display: inline-block; padding: 12px 28px; background-color: {{ $accent }}; color: #ffffff; text-decoration: none; border-radius: 6px; font-size: 15px; font-weight: bold;">
                                            Book Again
                                        </a>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>
                @endif

                <tr>
                    <td style="padding: 0 32px 28px 32px;">
                        <p style="margin: 0 0 12px 0;">We will contact you if we need any further details. Payment instructions are available in your account when you are ready to pay.</p>
                        <p style="margin: 0;">— Solara Resort</p>
                    </td>
                </tr>
            </table>
        </td>
    </tr>
</table>
</body>
</html>
