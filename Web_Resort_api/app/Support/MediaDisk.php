<?php

namespace App\Support;

use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\Storage;

final class MediaDisk
{
    public const DISK = 'r2';

    public static function disk(): Filesystem
    {
        return Storage::disk(self::DISK);
    }

    public static function url(?string $path): ?string
    {
        if ($path === null || $path === '') {
            return null;
        }

        if (preg_match('#^https?://#i', $path)) {
            return $path;
        }

        $key = ltrim($path, '/');
        $base = self::publicBaseUrl();
        if ($base !== '') {
            return "{$base}/{$key}";
        }

        return self::disk()->url($key);
    }

    public static function delete(?string $path): void
    {
        self::deleteByReference($path);
    }

    /**
     * Remove an object by R2 object key or by a public CDN URL served from this disk.
     */
    public static function deleteByReference(?string $pathOrUrl): void
    {
        if ($pathOrUrl === null || $pathOrUrl === '') {
            return;
        }

        if (preg_match('#^https?://#i', $pathOrUrl)) {
            if (! self::isManagedPublicUrl($pathOrUrl)) {
                return;
            }
            $key = self::objectKeyFromPublicUrl($pathOrUrl);
        } else {
            $key = ltrim($pathOrUrl, '/');
        }

        if ($key === null || $key === '') {
            return;
        }

        if (self::disk()->exists($key)) {
            self::disk()->delete($key);
        }
    }

    public static function publicBaseUrl(): string
    {
        return rtrim((string) config('filesystems.disks.'.self::DISK.'.url'), '/');
    }

    public static function isManagedPublicUrl(string $url): bool
    {
        $base = self::publicBaseUrl();
        if ($base !== '' && str_starts_with($url, $base.'/')) {
            return true;
        }

        return (bool) preg_match('#\.r2\.dev/#i', $url)
            || str_contains($url, 'cloudflarestorage.com');
    }

    public static function objectKeyFromPublicUrl(string $url): ?string
    {
        $base = self::publicBaseUrl();
        if ($base !== '' && str_starts_with($url, $base.'/')) {
            return substr($url, strlen($base) + 1);
        }

        $path = parse_url($url, PHP_URL_PATH);

        return is_string($path) && $path !== '' ? ltrim($path, '/') : null;
    }

    /**
     * Local filesystem path for PDF/image embedding (legacy public disk or temp download from R2).
     */
    public static function localPathOrTemp(?string $relativePath): ?string
    {
        if ($relativePath === null || $relativePath === '') {
            return null;
        }

        $publicPath = storage_path('app/public/'.ltrim($relativePath, '/'));
        if (is_file($publicPath)) {
            return $publicPath;
        }

        if (! self::disk()->exists($relativePath)) {
            return null;
        }

        $tmp = tempnam(sys_get_temp_dir(), 'media_');
        if ($tmp === false) {
            return null;
        }

        file_put_contents($tmp, self::disk()->get($relativePath));

        return $tmp;
    }
}
