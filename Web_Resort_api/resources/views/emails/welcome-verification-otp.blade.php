<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Welcome — Verify Your Email</title>
  <style>
    body { margin:0; padding:0; background:#f6f3ee; font-family: Georgia, 'Times New Roman', serif; }
    .outer { padding:40px 16px; }
    .wrapper { max-width:560px; margin:0 auto; background:#ffffff; border-radius:14px; overflow:hidden; box-shadow:0 4px 24px rgba(0,0,0,0.06); border:1px solid #e8e2d9; }
    .header { background:#f6f3ee; padding:36px 40px 28px; text-align:center; border-bottom:1px solid #e8e2d9; }
    .header img { display:block; margin:0 auto 16px; max-height:64px; width:auto; }
    .header h1 { margin:0; font-size:22px; font-weight:bold; color:#1c1917; letter-spacing:0.3px; }
    .body { padding:36px 40px; }
    .body p { color:#44403c; font-size:15px; line-height:1.7; margin:0 0 18px; }
    .otp-card { text-align:center; margin:32px 0 20px; padding:28px 24px; background:#faf8f5; border:1px solid #e8e2d9; border-radius:12px; }
    .otp-code { font-size:40px; font-weight:bold; letter-spacing:12px; color:#c5a880; font-family: 'Courier New', Courier, monospace; }
    .expiry { text-align:center; color:#78716c; font-size:13px; margin:0 0 8px; }
    .notice { background:#fffbeb; border-left:4px solid #d97706; padding:14px 16px; border-radius:6px; color:#92400e; font-size:13px; margin-top:24px; line-height:1.5; }
    .footer { background:#f6f3ee; padding:24px 40px; text-align:center; color:#a8a29e; font-size:12px; line-height:1.6; border-top:1px solid #e8e2d9; }
    .footer a { color:#78716c; text-decoration:none; }
  </style>
</head>
<body>
  <div class="outer">
    <div class="wrapper">
      <div class="header">
        @if(!empty($logoUrl))
          <img src="{{ $logoUrl }}" width="120" alt="{{ $resortName }}" />
        @endif
        <h1>{{ $resortName }}</h1>
      </div>
      <div class="body">
        <p>Dear <strong>{{ $userName }}</strong>, welcome to <strong>{{ $resortName }}</strong>.</p>
        <p>To activate your resident account, please enter the following 6-digit verification code:</p>

        <div class="otp-card">
          <div class="otp-code">{{ $otp }}</div>
        </div>
        <p class="expiry">This code will expire in {{ $expiresInMinutes }} minutes.</p>

        <div class="notice">
          For your security, never share this code with anyone. {{ $resortName }} staff will never ask for your verification code by phone or email.
        </div>
      </div>
      <div class="footer">
        @if(!empty($resortAddress))
          <div>{{ $resortAddress }}</div>
        @endif
        @if(!empty($resortPhone) || !empty($resortEmail))
          <div style="margin-top:6px;">
            @if(!empty($resortPhone))<span>{{ $resortPhone }}</span>@endif
            @if(!empty($resortPhone) && !empty($resortEmail)) &nbsp;·&nbsp; @endif
            @if(!empty($resortEmail))<a href="mailto:{{ $resortEmail }}">{{ $resortEmail }}</a>@endif
          </div>
        @endif
        <div style="margin-top:14px; color:#a8a29e;">
          &copy; {{ date('Y') }} {{ $resortName }}. This message is confidential and intended only for the recipient.
        </div>
      </div>
    </div>
  </div>
</body>
</html>