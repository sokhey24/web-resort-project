# Vendored PHP packages

Packages here are referenced from the root `composer.json` via a **path** repository with
`symlink: false`, so `composer install` copies them into `vendor/` and production builds do
**not** depend on sibling folders such as `../Payment_process`.

| Path | Composer name |
|------|----------------|
| `bakong-khqr-php/` | `khqr-gateway/bakong-khqr-php` |

The app still overrides `KHQR\Models\Timestamp` via `app/KHQR/Models/Timestamp.php`
(see root `composer.json` `autoload.classmap` / `exclude-from-classmap`).
